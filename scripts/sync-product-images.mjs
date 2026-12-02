import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CATALOG_URL = "https://capitallumber.co/products";
const SITEMAP_URL = "https://capitallumber.co/sitemap.xml";
const CONCURRENCY = 8;
const MAX_ATTEMPTS = 3;

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const inventoryPath = path.join(
  projectDirectory,
  "src/data/inventoryItems.json",
);

function decodeEntities(value = "") {
  const namedEntities = {
    amp: "&",
    apos: "'",
    gt: ">",
    hellip: "…",
    ldquo: "“",
    lsquo: "‘",
    lt: "<",
    nbsp: " ",
    ndash: "–",
    quot: '"',
    rdquo: "”",
    rsquo: "’",
    times: "×",
  };

  return String(value).replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity, code) => {
      if (code.startsWith("#x")) {
        return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
      }
      if (code.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
      }
      return namedEntities[code.toLowerCase()] ?? entity;
    },
  );
}

function normalizeText(value = "") {
  return decodeEntities(value)
    .toUpperCase()
    .replace(/[’‘`]/g, "'")
    .replace(/×/g, "X")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function visiblePageText(html) {
  return normalizeText(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

function orderingInformationText(html) {
  const pageText = visiblePageText(html);
  const start = pageText.indexOf("ORDERING INFORMATION");

  if (start < 0) return "";

  const endMarkers = [
    "PRODUCT SPECIFICATIONS",
    "BEFORE YOU BUILD",
    "RELATED PRODUCTS",
  ];
  const possibleEnds = endMarkers
    .map((marker) => pageText.indexOf(marker, start + 1))
    .filter((index) => index > start);
  const end = possibleEnds.length ? Math.min(...possibleEnds) : pageText.length;

  return pageText.slice(start, end);
}

function parseMetaTags(html) {
  const result = new Map();
  const tags = html.match(/<meta\b[^>]*>/gi) || [];

  for (const tag of tags) {
    const attributes = new Map();
    for (const match of tag.matchAll(/([:\w-]+)\s*=\s*(["'])(.*?)\2/gi)) {
      attributes.set(match[1].toLowerCase(), decodeEntities(match[3]));
    }
    const key = attributes.get("property") || attributes.get("name");
    const content = attributes.get("content");
    if (key && content) result.set(key.toLowerCase(), content);
  }

  return result;
}

function thumbnailUrl(imageUrl) {
  try {
    const url = new URL(imageUrl);
    url.searchParams.set("width", "640");
    url.searchParams.set("height", "640");
    return url.toString();
  } catch {
    return imageUrl;
  }
}

async function fetchText(url, attempt = 1) {
  const response = await fetch(url, {
    headers: {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "user-agent":
        "CapitalLumberCatalogSync/1.0 (+https://capitallumber.co)",
    },
  });

  if (response.ok) return response.text();

  if (attempt < MAX_ATTEMPTS && response.status >= 500) {
    await new Promise((resolve) => setTimeout(resolve, attempt * 750));
    return fetchText(url, attempt + 1);
  }

  throw new Error(`${url} returned HTTP ${response.status}`);
}

function sitemapProductUrls(xml) {
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/gi)]
    .map((match) => decodeEntities(match[1].trim()))
    .filter((url) => /^https:\/\/capitallumber\.co\/products\/.+/.test(url))
    .sort((left, right) => left.localeCompare(right));
}

async function mapWithConcurrency(values, concurrency, mapper) {
  const results = new Array(values.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < values.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(values[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, worker),
  );
  return results;
}

const inventoryItems = JSON.parse(await readFile(inventoryPath, "utf8"));
const matchableItems = inventoryItems
  .map((item) => ({
    ...item,
    normalizedDescription: normalizeText(item.description),
  }))
  .filter(
    (item) =>
      item.normalizedDescription.length >= 8 &&
      item.normalizedDescription.includes(" "),
  );

console.log(`Loading product URLs from ${SITEMAP_URL}...`);
const productUrls = sitemapProductUrls(await fetchText(SITEMAP_URL));
console.log(`Found ${productUrls.length} product pages.`);

const pageMatches = await mapWithConcurrency(
  productUrls,
  CONCURRENCY,
  async (productUrl, index) => {
    const html = await fetchText(productUrl);
    const metadata = parseMetaTags(html);
    const imageUrl = metadata.get("og:image");
    const orderingText = orderingInformationText(html);

    if (!imageUrl || !orderingText) {
      console.warn(
        `[${index + 1}/${productUrls.length}] Skipped ${productUrl}: ${
          !imageUrl ? "missing image" : "missing ordering table"
        }`,
      );
      return null;
    }

    const matches = matchableItems.filter((item) =>
      orderingText.includes(item.normalizedDescription),
    );
    const productName = String(
      metadata.get("og:title") || metadata.get("twitter:title") || "Product",
    )
      .replace(/\s*[|·-]\s*Capital Lumber.*$/i, "")
      .trim();

    console.log(
      `[${index + 1}/${productUrls.length}] ${productName}: ${matches.length} inventory match${
        matches.length === 1 ? "" : "es"
      }`,
    );

    return {
      imageUrl: thumbnailUrl(imageUrl),
      productName,
      productUrl,
      matches,
    };
  },
);

const candidatesByItem = new Map();
for (const page of pageMatches.filter(Boolean)) {
  for (const item of page.matches) {
    const key = String(item.itemNumber);
    const candidates = candidatesByItem.get(key) || [];
    candidates.push({
      imageUrl: page.imageUrl,
      productName: page.productName,
      productUrl: page.productUrl,
    });
    candidatesByItem.set(key, candidates);
  }
}

const itemOrder = new Map(
  inventoryItems.map((item, index) => [String(item.itemNumber), index]),
);
const imageCatalog = {};
const ambiguousItems = [];
const matchedProductUrls = new Set();

for (const [itemNumber, rawCandidates] of candidatesByItem) {
  const uniqueCandidates = [
    ...new Map(
      rawCandidates.map((candidate) => [candidate.productUrl, candidate]),
    ).values(),
  ];

  if (uniqueCandidates.length !== 1) {
    ambiguousItems.push({ itemNumber, candidates: uniqueCandidates });
    continue;
  }

  const match = uniqueCandidates[0];
  imageCatalog[itemNumber] = {
    imageUrl: match.imageUrl,
    productName: match.productName,
  };
  matchedProductUrls.add(match.productUrl);
}

const sortedCatalog = Object.fromEntries(
  Object.entries(imageCatalog).sort(
    ([left], [right]) =>
      (itemOrder.get(left) ?? Number.MAX_SAFE_INTEGER) -
      (itemOrder.get(right) ?? Number.MAX_SAFE_INTEGER),
  ),
);

const updatedInventoryItems = inventoryItems.map((item) => {
  const productImage = sortedCatalog[String(item.itemNumber)];
  return productImage ? { ...item, ...productImage } : item;
});

await writeFile(
  inventoryPath,
  `${JSON.stringify(updatedInventoryItems, null, 2)}\n`,
);

console.log("");
console.log(
  `Saved images directly on ${Object.keys(sortedCatalog).length} inventory item records.`,
);
console.log(`Matched images from ${matchedProductUrls.size} product pages.`);
console.log(`Skipped ${ambiguousItems.length} ambiguous inventory items.`);
console.log(`Updated: ${path.relative(projectDirectory, inventoryPath)}`);
console.log(`Catalog source: ${CATALOG_URL}`);

if (ambiguousItems.length) {
  console.log("");
  console.log("Ambiguous items (left untouched):");
  for (const item of ambiguousItems) {
    console.log(
      `- ${item.itemNumber}: ${item.candidates
        .map((candidate) => candidate.productUrl)
        .join(", ")}`,
    );
  }
}
