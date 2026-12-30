import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";

const STORAGE_KEY = "dispatch-cl-inventory-counts";
const INVENTORY_COUNTS_COLLECTION = "inventoryCounts";

function cleanText(value) {
  return String(value || "").trim();
}

const INVENTORY_UNITS = new Set(["pcs", "each", "lbs", "ft"]);

function normalizeUnit(value) {
  const unit = cleanText(value).toLowerCase();
  return INVENTORY_UNITS.has(unit) ? unit : "pcs";
}

export function normalizeInventoryItemKey(value) {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function toIsoString(value) {
  if (value?.toDate) {
    return value.toDate().toISOString();
  }

  const parsed = new Date(value || 0);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : "";
}

function normalizeCount(item) {
  const itemNumber = cleanText(item?.itemNumber);
  const itemKey = normalizeInventoryItemKey(item?.itemKey || itemNumber);
  const parsedOnHand = Number(item?.onHand);

  if (!itemKey || !itemNumber || !Number.isFinite(parsedOnHand)) {
    return null;
  }

  return {
    itemKey,
    itemNumber,
    description: cleanText(item?.description),
    unit: normalizeUnit(item?.unit),
    onHand: parsedOnHand,
    countedAt: toIsoString(item?.countedAt),
    countedById: cleanText(item?.countedById),
    countedByName: cleanText(item?.countedByName),
    countedByEmail: cleanText(item?.countedByEmail),
  };
}

function getLocalCounts() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    console.error("Unable to load inventory counts:", error);
    return {};
  }
}

function saveLocalCounts(counts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(counts));
  } catch (error) {
    console.error("Unable to save inventory counts:", error);
  }
}

function normalizeCountMap(counts) {
  return Object.values(counts || {}).reduce((result, item) => {
    const normalized = normalizeCount(item);
    if (normalized) {
      result[normalized.itemKey] = normalized;
    }
    return result;
  }, {});
}

export function subscribeToInventoryCounts(onCounts, onError) {
  if (!db) {
    onCounts(normalizeCountMap(getLocalCounts()));
    return () => {};
  }

  return onSnapshot(
    collection(db, INVENTORY_COUNTS_COLLECTION),
    (snapshot) => {
      const counts = snapshot.docs.reduce((result, countDocument) => {
        const normalized = normalizeCount({
          ...countDocument.data(),
          itemKey: countDocument.id,
        });
        if (normalized) {
          result[normalized.itemKey] = normalized;
        }
        return result;
      }, {});

      saveLocalCounts(counts);
      onCounts(counts);
    },
    onError,
  );
}

export async function loadInventoryCountHistory(itemNumber) {
  const itemKey = normalizeInventoryItemKey(itemNumber);
  if (!itemKey) return [];

  if (!db) {
    const localCount = getLocalCounts()[itemKey];
    return localCount ? [normalizeCount(localCount)].filter(Boolean) : [];
  }

  const historySnapshot = await getDocs(
    query(
      collection(db, INVENTORY_COUNTS_COLLECTION, itemKey, "history"),
      orderBy("countedAt", "desc"),
      limit(25),
    ),
  );

  return historySnapshot.docs
    .map((historyDocument) =>
      normalizeCount({
        ...historyDocument.data(),
        itemKey,
      }),
    )
    .filter(Boolean);
}

export async function saveInventoryCount({
  itemNumber,
  description,
  onHand,
  unit = "pcs",
  currentUser,
}) {
  const cleanItemNumber = cleanText(itemNumber);
  const itemKey = normalizeInventoryItemKey(cleanItemNumber);
  const parsedOnHand = Number(onHand);
  const countedById = cleanText(currentUser?.id || currentUser?.uid);
  const countedByName =
    cleanText(currentUser?.name || currentUser?.displayName) ||
    cleanText(currentUser?.email) ||
    "Team member";
  const countedByEmail = cleanText(currentUser?.email);

  if (!itemKey || !cleanItemNumber) {
    throw new Error("Choose an inventory item first.");
  }
  if (!Number.isFinite(parsedOnHand) || parsedOnHand < 0 || parsedOnHand > 1000000000) {
    throw new Error("Enter an on-hand count between 0 and 1,000,000,000.");
  }
  if (!countedById || !countedByEmail) {
    throw new Error("Your employee account could not be identified.");
  }

  const cleanCount = {
    itemKey,
    itemNumber: cleanItemNumber,
    description: cleanText(description),
    unit: normalizeUnit(unit),
    onHand: parsedOnHand,
    countedById,
    countedByName,
    countedByEmail,
  };
  const localCount = {
    ...cleanCount,
    countedAt: new Date().toISOString(),
  };
  const currentCounts = getLocalCounts();
  const nextCounts = {
    ...currentCounts,
    [itemKey]: localCount,
  };

  if (db) {
    const batch = writeBatch(db);
    const countReference = doc(db, INVENTORY_COUNTS_COLLECTION, itemKey);
    const historyReference = doc(
      collection(db, INVENTORY_COUNTS_COLLECTION, itemKey, "history"),
    );

    batch.set(countReference, {
      ...cleanCount,
      countedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(historyReference, {
      ...cleanCount,
      countedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  }

  saveLocalCounts(nextCounts);
  return localCount;
}
