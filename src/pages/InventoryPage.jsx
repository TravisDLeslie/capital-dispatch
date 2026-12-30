import { useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  DollarSign,
  Info,
  Image as ImageIcon,
  LoaderCircle,
  MoreHorizontal,
  PackageCheck,
  Plus,
  Save,
  Search,
  Upload,
  X,
} from "lucide-react";

import Breadcrumbs from "../components/Breadcrumbs";
import PageContainer from "../components/PageContainer";
import SearchableSelect from "../components/SearchableSelect";
import { inventoryCatalogItems } from "../data/inventoryCatalog";
import { uploadInventoryImage } from "../utils/inventoryImageStorage";
import { loadInventoryCountHistory } from "../utils/inventoryCountStorage";
import { resolveInventoryLocationPhotos } from "../utils/inventoryItemDetailsStorage";

const PAGE_SIZE = 50;

const normalize = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const numberFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

const groupFormatter = new Intl.Collator("en-US", {
  numeric: true,
  sensitivity: "base",
});

const DEFAULT_INVENTORY_LOCATION_NOTE =
  "Check all locations for stock — stocked location, street, Building C, and inner yard.";
const INVENTORY_UNITS = ["pcs", "each", "lbs", "ft"];
const PURCHASE_PRICE_UNITS = [
  { value: "each", label: "per each" },
  { value: "ft", label: "per ft" },
  { value: "lbs", label: "per lb" },
  { value: "MBFT", label: "per MBFT" },
  { value: "MSF", label: "per MSF" },
];

function parseSearchAliases(value) {
  const entries = Array.isArray(value)
    ? value
    : String(value || "").split(/[,\n]+/);
  const uniqueEntries = new Map();

  entries.forEach((entry) => {
    const trimmedEntry = String(entry || "").trim();
    const entryKey = trimmedEntry.toLowerCase();
    if (!trimmedEntry || uniqueEntries.has(entryKey)) return;
    uniqueEntries.set(entryKey, trimmedEntry);
  });

  return Array.from(uniqueEntries.values());
}

function formatNumber(value) {
  return Number.isFinite(value) ? numberFormatter.format(value) : "—";
}

function normalizeInventoryUnit(value) {
  const unit = String(value || "").trim().toLowerCase();
  return INVENTORY_UNITS.includes(unit) ? unit : "pcs";
}

function normalizePurchasePriceUnit(value) {
  const unit = String(value || "").trim();
  return PURCHASE_PRICE_UNITS.some((option) => option.value === unit)
    ? unit
    : "each";
}

function formatQuantity(value, unit = "pcs") {
  const formattedNumber = formatNumber(value);
  return formattedNumber === "—"
    ? formattedNumber
    : `${formattedNumber}\u00a0${normalizeInventoryUnit(unit)}`;
}

function formatCurrency(value) {
  return Number.isFinite(value)
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      }).format(value)
    : "—";
}

function parseDimension(value) {
  const normalized = String(value || "").trim();
  if (!normalized) return NaN;
  if (/^\d+\/\d+$/.test(normalized)) {
    const [numerator, denominator] = normalized.split("/").map(Number);
    return denominator ? numerator / denominator : NaN;
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function isSheetGoods(item) {
  return /plywood|ply|osb|sheet|panel|sheathing|mdo|mdf|particle|hardboard/i.test(
    String(item?.description || ""),
  );
}

function getDimensionParts(item) {
  const description = String(item?.description || "");
  const match = description.match(
    /(\d+(?:\.\d+)?|\d+\/\d+)\s*[x×]\s*(\d+(?:\.\d+)?|\d+\/\d+)(?:\s*[-/]\s*(\d+(?:\.\d+)?|\d+\/\d+)\s*['′]?)?/i,
  );
  if (!match) return null;

  const first = parseDimension(match[1]);
  const second = parseDimension(match[2]);
  const third = parseDimension(match[3]);
  if (![first, second].every((value) => Number.isFinite(value) && value > 0)) {
    return null;
  }

  return { first, second, third };
}

function getBoardFeetPerPiece(item) {
  if (!isSheetGoods(item)) {
    const dimensions = getDimensionParts(item);
    if (dimensions?.third) {
      return (dimensions.first * dimensions.second * dimensions.third) / 12;
    }
  }
  return null;
}

function getSquareFeetPerPiece(item) {
  if (!isSheetGoods(item)) return null;
  const dimensions = getDimensionParts(item);
  if (!dimensions) return null;
  return dimensions.first * dimensions.second;
}

function getInventoryValue(item) {
  const quantity = Number(item?.onHand);
  const price = Number(item?.lastPurchasePrice);
  if (
    item?.nonStocked ||
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    return null;
  }

  const inventoryUnit = normalizeInventoryUnit(item?.unit);
  const priceUnit = normalizePurchasePriceUnit(item?.lastPurchasePriceUnit);
  let pricedQuantity;

  if (priceUnit === "each") {
    if (!["pcs", "each"].includes(inventoryUnit)) return null;
    pricedQuantity = quantity;
  } else if (priceUnit === inventoryUnit) {
    pricedQuantity = quantity;
  } else if (priceUnit === "MBFT" && inventoryUnit === "ft") {
    pricedQuantity = quantity / 1000;
  } else if (priceUnit === "MBFT" && ["pcs", "each"].includes(inventoryUnit)) {
    const boardFeetPerPiece = getBoardFeetPerPiece(item);
    if (!boardFeetPerPiece) return null;
    pricedQuantity = (quantity * boardFeetPerPiece) / 1000;
  } else if (priceUnit === "MSF" && ["pcs", "each"].includes(inventoryUnit)) {
    const squareFeetPerPiece = getSquareFeetPerPiece(item);
    if (!squareFeetPerPiece) return null;
    pricedQuantity = (quantity * squareFeetPerPiece) / 1000;
  } else {
    return null;
  }

  return pricedQuantity * price;
}

function getPerPiecePurchasePrice(item) {
  const price = Number(item?.lastPurchasePrice);
  if (
    item?.nonStocked ||
    !Number.isFinite(price) ||
    price < 0 ||
    !["pcs", "each"].includes(normalizeInventoryUnit(item?.unit))
  ) {
    return null;
  }

  const priceUnit = normalizePurchasePriceUnit(item?.lastPurchasePriceUnit);
  if (priceUnit === "each") return price;

  if (priceUnit === "MSF") {
    const squareFeetPerPiece = getSquareFeetPerPiece(item);
    return squareFeetPerPiece ? (squareFeetPerPiece * price) / 1000 : null;
  }

  if (priceUnit === "MBFT") {
    const boardFeetPerPiece = getBoardFeetPerPiece(item);
    return boardFeetPerPiece ? (boardFeetPerPiece * price) / 1000 : null;
  }

  return null;
}

function formatPurchasePrice(item) {
  const price = Number(item?.lastPurchasePrice);
  if (!Number.isFinite(price) || price < 0) return "—";
  const priceUnit = normalizePurchasePriceUnit(item?.lastPurchasePriceUnit);
  const priceUnitLabel =
    PURCHASE_PRICE_UNITS.find((option) => option.value === priceUnit)?.label ||
    "per each";
  return `${formatCurrency(price)} ${priceUnitLabel}`;
}

function formatPurchasePriceCompact(item) {
  const price = Number(item?.lastPurchasePrice);
  if (!Number.isFinite(price) || price < 0) return "—";
  return `${formatCurrency(price)} / ${normalizePurchasePriceUnit(
    item?.lastPurchasePriceUnit,
  )}`;
}

function formatPerPiecePurchasePrice(item) {
  const perPiecePrice = getPerPiecePurchasePrice(item);
  if (!Number.isFinite(perPiecePrice)) return "—";
  return `${formatCurrency(perPiecePrice)} per ${isSheetGoods(item) ? "sheet" : "piece"}`;
}

function formatInventoryUpdate(value) {
  const date = new Date(value || 0);
  if (!Number.isFinite(date.getTime())) return "";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function getLocalDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatValuationDate(dateKey) {
  const [year, month, day] = String(dateKey || "").split("-").map(Number);
  if (!year || !month || !day) return dateKey || "Unknown date";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function isDeliveryComplete(delivery) {
  const status = String(delivery?.status || "").trim().toLowerCase();

  return (
    status === "complete" ||
    Boolean(delivery?.deliveredAt) ||
    Boolean(delivery?.delivered)
  );
}

function isReturnDelivery(delivery) {
  const deliveryType = String(delivery?.deliveryType || "").toLowerCase();
  const deliveryScope = String(delivery?.deliveryScope || "").toLowerCase();
  const routeStopType = String(delivery?.routeStopType || "").toLowerCase();

  return (
    delivery?.isReturn === true ||
    delivery?.vendorReturn === true ||
    deliveryType === "return" ||
    deliveryType === "vendorreturn" ||
    deliveryScope === "return" ||
    deliveryScope === "vendorreturn" ||
    routeStopType === "returnpickup" ||
    routeStopType === "vendorreturn"
  );
}

function parseDeliveryQuantity(value) {
  const normalized = String(value ?? "").replace(/,/g, "").trim();
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  const quantity = match ? Number(match[0]) : NaN;

  return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
}

function getDeliveryItemAliases(item) {
  return [
    item?.itemNumber,
    item?.description,
    item?.productName,
    ...(Array.isArray(item?.alternateSkus) ? item.alternateSkus : []),
  ]
    .map(normalize)
    .filter(Boolean);
}

function compareItemNumbers(leftItem, rightItem) {
  const left = String(leftItem || "").trim();
  const right = String(rightItem || "").trim();
  const leftNumber = Number.parseInt(left.match(/^0*(\d+)/)?.[1] || "", 10);
  const rightNumber = Number.parseInt(right.match(/^0*(\d+)/)?.[1] || "", 10);
  const leftIsNumeric = Number.isFinite(leftNumber);
  const rightIsNumeric = Number.isFinite(rightNumber);

  if (leftIsNumeric && rightIsNumeric && leftNumber !== rightNumber) {
    return leftNumber - rightNumber;
  }
  if (leftIsNumeric !== rightIsNumeric) {
    return leftIsNumeric ? -1 : 1;
  }

  return groupFormatter.compare(left, right);
}

function stockTone(onHand, nonStocked = false) {
  if (nonStocked) {
    return "border-violet-200 bg-violet-50 text-violet-700";
  }
  if (!Number.isFinite(onHand) || onHand === 0) {
    return "border-slate-200 bg-slate-100 text-slate-600";
  }
  if (onHand < 0) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  return "border-emerald-200 bg-emerald-50 text-emerald-700";
}

function ProductImage({ item, compact = false }) {
  if (!item.imageUrl) return null;

  return (
    <div
      className={`${compact ? "h-16 w-16" : "h-24 w-24"} shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50`}
    >
      <img
        src={item.imageUrl}
        alt={`${item.productName || item.description || `Item ${item.itemNumber}`} product`}
        className={`h-full w-full object-cover ${
          compact ? "rounded-xl" : "rounded-2xl"
        }`}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}

function InventoryActionMenu({
  item,
  isRemoved,
  onEditItem,
  onToggleRemoved,
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        aria-expanded={isOpen}
        aria-label={`Actions for item ${item.itemNumber}`}
        title="Item actions"
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
      {isOpen ? (
        <div className="absolute right-0 top-12 z-30 w-36 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-xl">
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onEditItem(item);
            }}
            className="flex w-full items-center rounded-lg px-3 py-2 text-sm font-black text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
          >
            Edit item
          </button>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onToggleRemoved(item);
            }}
            className={`flex w-full items-center rounded-lg px-3 py-2 text-sm font-black transition hover:bg-red-50 ${
              isRemoved ? "text-emerald-700 hover:text-emerald-800" : "text-red-600 hover:text-red-700"
            }`}
          >
            {isRemoved ? "Restore item" : "Remove item"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function InventoryRow({
  item,
  rank,
  canManage,
  isRemoved,
  isSelected,
  onEditItem,
  onToggleRemoved,
  onToggleSelected,
}) {
  const itemSource = item.nonStocked
    ? `${item.brand || "Catalog"} · Non-stocked`
    : item.custom
      ? [item.brand, item.defaultVendor].filter(Boolean).join(" · ") ||
        "Custom item"
      : `Page ${item.sourcePage}`;

  return (
    <tr
      className={`border-t align-top transition hover:bg-blue-50/40 ${
        isSelected
          ? "border-blue-300 bg-blue-50/70"
          : "border-slate-100"
      }`}
    >
      <td className="w-20 px-4 py-3">
        <ProductImage item={item} compact />
      </td>
      <td className="px-4 py-4">
        <div className="flex items-start gap-3">
          {canManage ? (
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => onToggleSelected(item)}
              aria-label={`Select item ${item.itemNumber}`}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
          ) : null}
          <span className="mt-0.5 hidden min-w-8 text-xs font-black text-slate-300 xl:inline">
            {rank}
          </span>
          <div>
            <p className="font-black text-slate-950">{item.itemNumber}</p>
            <p className="mt-1 text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">
              {itemSource}
            </p>
          </div>
        </div>
      </td>
      <td className="max-w-xl px-4 py-4">
        <p className="font-bold leading-5 text-slate-900">
          {item.description || "No description provided"}
        </p>
        {item.productName ? (
          <p className="mt-1 text-xs font-bold text-blue-700">
            {item.productName}
          </p>
        ) : null}
        {item.alternateSkus?.length ? (
          <p className="mt-1 text-xs font-bold text-slate-500">
            Alternate SKUs: {item.alternateSkus.join(" · ")}
          </p>
        ) : null}
        {item.tags?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {item.tags.slice(0, 5).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700"
              >
                {tag}
              </span>
            ))}
            {item.tags.length > 5 ? (
              <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">
                +{item.tags.length - 5}
              </span>
            ) : null}
          </div>
        ) : null}
      </td>
      <td className="px-4 py-4">
        <span
          className={`inline-flex min-w-24 whitespace-nowrap justify-center rounded-full border px-3 py-1.5 text-sm font-black ${stockTone(
            item.onHand,
            item.nonStocked,
          )}`}
        >
          {item.nonStocked ? "Non-stocked" : formatQuantity(item.onHand, item.unit)}
        </span>
        {item.inventoryCount?.countedAt ? (
          <p className="mt-2 max-w-40 text-[10px] font-bold leading-4 text-slate-500">
            Counted {formatInventoryUpdate(item.inventoryCount.countedAt)}
            {item.inventoryCount.countedByName
              ? ` · ${item.inventoryCount.countedByName}`
              : ""}
          </p>
        ) : null}
      </td>
      <td className="px-4 py-4">
        <span
          title="Quantity on scheduled or TBD customer deliveries. It drops off when the delivery is completed."
          className="inline-flex min-w-24 whitespace-nowrap items-center justify-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-black text-amber-800"
        >
          {formatQuantity(item.pending, item.unit)}
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </td>
      <td className="min-w-[170px] px-4 py-4">
        <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">
          Last purchase
        </p>
        <p className="mt-1 whitespace-nowrap text-sm font-black text-slate-900">
          {formatPurchasePriceCompact(item)}
        </p>
        {getPerPiecePurchasePrice(item) !== null ? (
          <p className="mt-1 whitespace-nowrap text-xs font-black text-indigo-700">
            {formatPerPiecePurchasePrice(item)}
          </p>
        ) : null}
      </td>
      <td className="min-w-[145px] px-4 py-4">
        <span className="inline-flex min-w-24 whitespace-nowrap justify-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-black text-indigo-800">
          {formatCurrency(getInventoryValue(item))}
        </span>
        <p className="mt-2 text-[10px] font-bold leading-4 text-slate-500">
          Current value
        </p>
      </td>
      {canManage ? (
        <td className="px-4 py-4 text-right">
          <InventoryActionMenu
            item={item}
            isRemoved={isRemoved}
            onEditItem={onEditItem}
            onToggleRemoved={onToggleRemoved}
          />
        </td>
      ) : null}
    </tr>
  );
}

function InventoryCard({
  item,
  rank,
  canManage,
  isRemoved,
  isSelected,
  onEditItem,
  onToggleRemoved,
  onToggleSelected,
}) {
  return (
    <article
      className={`rounded-2xl border p-4 shadow-sm transition ${
        isSelected
          ? "border-blue-300 bg-blue-50/70"
          : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex items-start gap-3">
        <ProductImage item={item} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => onToggleSelected(item)}
                aria-label={`Select item ${item.itemNumber}`}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            ) : null}
            <span className="text-xs font-black uppercase tracking-[0.12em] text-blue-600">
              Item {item.itemNumber}
            </span>
            <span className="text-xs font-bold text-slate-400">#{rank}</span>
          </div>
          <h2 className="mt-2 font-black leading-5 text-slate-950">
            {item.description || "No description provided"}
          </h2>
          {item.nonStocked ? (
            <p className="mt-1 text-[10px] font-black uppercase tracking-[0.12em] text-violet-600">
              {item.brand || "Catalog"} · Non-stocked
            </p>
          ) : null}
          {item.custom && !item.nonStocked ? (
            <p className="mt-1 text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">
              {[item.brand, item.defaultVendor].filter(Boolean).join(" · ") ||
                "Custom item"}
            </p>
          ) : null}
          {item.productName ? (
            <p className="mt-1 text-xs font-bold text-blue-700">
              {item.productName}
            </p>
          ) : null}
          {item.alternateSkus?.length ? (
            <p className="mt-1 text-xs font-bold text-slate-500">
              Alt: {item.alternateSkus.join(" · ")}
            </p>
          ) : null}
          {item.tags?.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {item.tags.slice(0, 4).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700"
                >
                  {tag}
                </span>
              ))}
          {item.tags.length > 4 ? (
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">
                  +{item.tags.length - 4}
                </span>
          ) : null}
          </div>
        ) : null}
      </div>
      </div>
      <div className="mt-4 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <div
            className={`rounded-xl border p-3 ${stockTone(
              item.onHand,
              item.nonStocked,
            )}`}
          >
            <p className="text-[10px] font-black uppercase tracking-[0.12em] opacity-70">
              On hand
            </p>
            <p className="mt-1 font-black">
              {item.nonStocked ? "Non-stocked" : formatQuantity(item.onHand, item.unit)}
            </p>
            {item.inventoryCount?.countedAt ? (
              <p className="mt-2 text-[10px] font-bold leading-4 opacity-75">
                Counted {formatInventoryUpdate(item.inventoryCount.countedAt)}
                {item.inventoryCount.countedByName
                  ? ` · ${item.inventoryCount.countedByName}`
                  : ""}
              </p>
            ) : null}
          </div>
          <div
            title="Quantity on scheduled or TBD customer deliveries. It drops off when the delivery is completed."
            className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900"
          >
            <p className="flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.12em] text-amber-700">
              Pending
              <Info className="h-3 w-3" aria-hidden="true" />
            </p>
            <p className="mt-1 font-black">
              {formatQuantity(item.pending, item.unit)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">
              Last purchase
            </p>
            <p className="mt-1 whitespace-nowrap font-black text-slate-900">
              {formatPurchasePriceCompact(item)}
            </p>
            {getPerPiecePurchasePrice(item) !== null ? (
              <p className="mt-1 whitespace-nowrap text-xs font-black text-indigo-700">
                {formatPerPiecePurchasePrice(item)}
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-indigo-900">
            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-indigo-700">
              Current value
            </p>
            <p className="mt-1 font-black">{formatCurrency(getInventoryValue(item))}</p>
          </div>
        </div>
      </div>
      {canManage ? (
        <div className="mt-3 flex justify-end">
          <InventoryActionMenu
            item={item}
            isRemoved={isRemoved}
            onEditItem={onEditItem}
            onToggleRemoved={onToggleRemoved}
          />
        </div>
      ) : null}
    </article>
  );
}

function UpdateInventoryModal({
  items,
  inventoryCounts,
  inventoryItemDetails,
  onClose,
  onSave,
}) {
  const countableItems = useMemo(
    () =>
      items
        .filter((item) => !item.nonStocked)
        .sort((firstItem, secondItem) =>
          compareItemNumbers(firstItem.itemNumber, secondItem.itemNumber),
        ),
    [items],
  );
  const [selectedOption, setSelectedOption] = useState("");
  const [count, setCount] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const itemOptions = useMemo(
    () =>
      countableItems.map(
        (item) => `${item.itemNumber} · ${item.description || "Unnamed item"}`,
      ),
    [countableItems],
  );
  const selectedItem = countableItems.find(
    (item) =>
      `${item.itemNumber} · ${item.description || "Unnamed item"}` ===
      selectedOption,
  );
  const selectedCount = selectedItem
    ? inventoryCounts?.[normalize(selectedItem.itemNumber)]
    : null;
  const selectedGuide = selectedItem
    ? inventoryItemDetails?.[normalize(selectedItem.itemNumber)]
    : null;
  const [selectedGuidePhotos, setSelectedGuidePhotos] = useState([]);
  const currentOnHand = selectedCount?.onHand ?? selectedItem?.onHand;

  useEffect(() => {
    let cancelled = false;
    const guidePhotos = Array.isArray(selectedGuide?.locationPhotos)
      ? selectedGuide.locationPhotos.slice(0, 2)
      : [];

    setSelectedGuidePhotos(guidePhotos);
    if (!guidePhotos.length) {
      return () => {
        cancelled = true;
      };
    }

    resolveInventoryLocationPhotos(guidePhotos).then((resolvedPhotos) => {
      if (!cancelled) {
        setSelectedGuidePhotos(
          resolvedPhotos.filter((photo) => photo?.url).slice(0, 2),
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [selectedGuide]);

  function selectItem(nextOption) {
    setSelectedOption(nextOption);
    setErrorMessage("");
    const nextItem = countableItems.find(
      (item) =>
        `${item.itemNumber} · ${item.description || "Unnamed item"}` ===
        nextOption,
    );
    const nextCount = nextItem
      ? inventoryCounts?.[normalize(nextItem.itemNumber)]?.onHand ??
        nextItem.onHand
      : "";
    setCount(Number.isFinite(Number(nextCount)) ? String(nextCount) : "");
    setUnit(
      normalizeInventoryUnit(
        nextItem
          ? inventoryCounts?.[normalize(nextItem.itemNumber)]?.unit || nextItem.unit
          : "pcs",
      ),
    );
  }

  async function submitCount(event) {
    event.preventDefault();
    setErrorMessage("");

    if (!selectedItem) {
      setErrorMessage("Select an inventory item first.");
      return;
    }

    const parsedCount = Number(count);
    if (!Number.isFinite(parsedCount) || parsedCount < 0) {
      setErrorMessage("Enter the current on-hand count.");
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        itemNumber: selectedItem.itemNumber,
        description: selectedItem.description,
        onHand: parsedCount,
        unit,
      });
      onClose();
    } catch (error) {
      setErrorMessage(error?.message || "Unable to save this inventory count.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-0 backdrop-blur-sm sm:p-6">
      <form
        onSubmit={submitCount}
        className="h-[100dvh] max-h-[100dvh] w-full overflow-y-auto rounded-none border border-slate-200 bg-white shadow-2xl sm:h-auto sm:max-h-[94vh] sm:max-w-2xl sm:rounded-3xl"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-4 sm:px-7">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-600">
              Inventory · Live count
            </p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">
              Update inventory
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-950"
            aria-label="Close update inventory"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="space-y-5 p-4 sm:p-7">
          <div className="rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-semibold leading-6 text-blue-900">
            Select the item, enter what is physically on the ground, and save.
            The app records the exact time and employee automatically.
          </div>

          <label className="block text-xs font-black uppercase tracking-[0.12em] text-slate-600">
            Item
            <SearchableSelect
              id="inventory-count-item"
              value={selectedOption}
              options={itemOptions}
              onChange={selectItem}
              placeholder="Search item number or description…"
              allowCustomValue
              accent="blue"
              className="mt-1.5"
              inputBackgroundClassName="bg-white"
              renderOption={(option) => {
                const [itemNumber, ...descriptionParts] = option.split(" · ");
                return (
                  <span className="flex items-center gap-2">
                    <span className="rounded-lg bg-blue-100 px-2 py-1 text-sm font-black tracking-wide text-blue-800">
                      {itemNumber}
                    </span>
                    <span className="font-bold text-slate-800">
                      {descriptionParts.join(" · ")}
                    </span>
                  </span>
                );
              }}
            />
          </label>

          {selectedItem ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <span className="inline-flex rounded-lg bg-blue-100 px-2.5 py-1 text-sm font-black tracking-wide text-blue-800">
                Item {selectedItem.itemNumber}
              </span>
              <p className="mt-1 font-black text-slate-950">
                {selectedItem.description || "No description provided"}
              </p>
              <p className="mt-2 text-sm font-semibold text-slate-500">
                Current recorded on hand: {formatQuantity(
                  Number(currentOnHand),
                  selectedCount?.unit || selectedItem.unit,
                )}
              </p>
              {selectedCount?.countedAt ? (
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  Last counted {formatInventoryUpdate(selectedCount.countedAt)}
                  {selectedCount.countedByName
                    ? ` by ${selectedCount.countedByName}`
                    : ""}
                </p>
              ) : null}
              {selectedGuide &&
              (selectedGuide.locationDescription ||
                selectedGuide.locationNote ||
                selectedGuidePhotos.length) ? (
                <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-slate-900">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-blue-700">
                    Location details
                  </p>
                  {selectedGuide.locationDescription ? (
                    <p className="mt-1 whitespace-pre-wrap text-sm font-bold leading-5 text-slate-900">
                      {selectedGuide.locationDescription}
                    </p>
                  ) : null}
                  {selectedGuide.locationNote ? (
                    <p className="mt-2 whitespace-pre-wrap border-t border-blue-200 pt-2 text-xs font-semibold leading-5 text-slate-700">
                      <span className="font-black uppercase tracking-[0.08em] text-[10px] text-blue-700">
                        Notes: {" "}
                      </span>
                      {selectedGuide.locationNote}
                    </p>
                  ) : null}
                  {selectedGuidePhotos.length ? (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {selectedGuidePhotos.map((photo, index) => (
                        <a
                          key={`${photo.path || photo.url}-${index}`}
                          href={photo.url}
                          target="_blank"
                          rel="noreferrer"
                          className="overflow-hidden rounded-lg border border-blue-200 bg-white"
                        >
                          <img
                            src={photo.url}
                            alt={`${selectedItem.itemNumber} location ${index + 1}`}
                            className="h-28 w-full object-cover"
                          />
                        </a>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <label className="block text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Count on the ground
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={count}
                onChange={(event) => setCount(event.target.value)}
                placeholder="0"
                disabled={!selectedItem}
                className="mt-1.5 h-14 w-full rounded-xl border border-slate-300 px-4 text-2xl font-black normal-case tracking-normal text-slate-950 outline-none disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <label className="block text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Unit
              <select
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
                disabled={!selectedItem}
                className="mt-1.5 h-14 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black normal-case tracking-normal text-slate-950 outline-none disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              >
                {INVENTORY_UNITS.map((inventoryUnit) => (
                  <option key={inventoryUnit} value={inventoryUnit}>
                    {inventoryUnit}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {errorMessage ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
              {errorMessage}
            </div>
          ) : null}
        </div>

        <footer className="sticky bottom-0 z-10 flex flex-col-reverse gap-2 border-t border-slate-200 bg-white px-4 py-4 sm:flex-row sm:justify-end sm:gap-3 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            className="h-12 w-full rounded-xl border border-slate-300 px-5 text-sm font-black text-slate-700 transition hover:bg-slate-50 sm:h-11 sm:w-auto"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || !selectedItem}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-black text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:h-11 sm:w-auto"
          >
            {isSaving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            )}
            Save count
          </button>
        </footer>
      </form>
    </div>
  );
}

function InventoryLocationGuideModal({
  item,
  existingGuide,
  onClose,
  onSave,
}) {
  const [locationNote, setLocationNote] = useState(
    String(existingGuide?.locationNote || ""),
  );
  const [existingPhotos, setExistingPhotos] = useState(
    Array.isArray(existingGuide?.locationPhotos)
      ? existingGuide.locationPhotos.filter((photo) => photo?.url).slice(0, 2)
      : [],
  );
  const [photoFiles, setPhotoFiles] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  function selectPhotos(event) {
    const files = Array.from(event.target.files || [])
      .filter((file) => file.type?.startsWith("image/"))
      .slice(0, 2);
    setPhotoFiles(files);
    setPhotoPreviews(files.map((file) => URL.createObjectURL(file)));
    setErrorMessage("");
  }

  function removeExistingPhoto(index) {
    setExistingPhotos((currentPhotos) =>
      currentPhotos.filter((_, photoIndex) => photoIndex !== index),
    );
  }

  async function submitGuide(event) {
    event.preventDefault();
    setErrorMessage("");

    if (existingPhotos.length + photoFiles.length > 2) {
      setErrorMessage("Keep the location guide to two photos or fewer.");
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        itemNumber: item.itemNumber,
        locationNote,
        existingPhotos,
        photoFiles,
      });
      onClose();
    } catch (error) {
      setErrorMessage(error?.message || "Unable to save this location guide.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-6">
      <form
        onSubmit={submitGuide}
        className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 sm:px-7">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-amber-600">
              Internal inventory guide
            </p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">
              Where to find {item.itemNumber}
            </h2>
            <p className="mt-1 text-sm font-semibold text-slate-500">
              {item.description || "No description provided"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-950"
            aria-label="Close location guide"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="space-y-5 p-5 sm:p-7">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold leading-6 text-amber-950">
            This guide is visible only to approved Capital Lumber employees in
            the internal inventory view.
          </div>

          <label className="block text-xs font-black uppercase tracking-[0.12em] text-slate-600">
            Location description
            <textarea
              value={locationNote}
              onChange={(event) => setLocationNote(event.target.value)}
              rows={4}
              maxLength={1000}
              placeholder={'Example: Very back of the yard, East Unit. Has 2x4 sign for bunk.'}
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-base font-semibold normal-case tracking-normal text-slate-950 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-100"
            />
            <span className="mt-1 block text-[11px] font-semibold normal-case tracking-normal text-slate-500">
              Add the bay, rack, bundle marker, board stamp, or any other clue
              that helps someone find the item quickly.
            </span>
          </label>

          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
                Location photos <span className="text-slate-400">(up to 2)</span>
              </p>
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-black text-amber-800 transition hover:bg-amber-100">
                <Upload className="h-4 w-4" aria-hidden="true" />
                Choose photos
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={selectPhotos}
                  className="sr-only"
                />
              </label>
            </div>

            {existingPhotos.length || photoPreviews.length ? (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {existingPhotos.map((photo, index) => (
                  <div
                    key={`${photo.path || photo.url}-${index}`}
                    className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"
                  >
                    <img
                      src={photo.url}
                      alt={`${item.itemNumber} existing location guide ${index + 1}`}
                      className="h-40 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeExistingPhoto(index)}
                      className="absolute right-2 top-2 inline-flex h-8 items-center gap-1 rounded-lg bg-slate-950/80 px-2 text-[10px] font-black text-white"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                ))}
                {photoPreviews.map((preview, index) => (
                  <div
                    key={`${preview}-${index}`}
                    className="overflow-hidden rounded-2xl border border-blue-200 bg-blue-50"
                  >
                    <img
                      src={preview}
                      alt={`${item.itemNumber} new location guide ${index + 1}`}
                      className="h-40 w-full object-cover"
                    />
                    <p className="px-3 py-2 text-[10px] font-black uppercase tracking-[0.1em] text-blue-700">
                      New photo
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm font-bold text-slate-500">
                Add one or two photos showing the bay, rack, or bundle location.
              </div>
            )}
          </div>

          {errorMessage ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
              {errorMessage}
            </div>
          ) : null}
        </div>

        <footer className="flex justify-end gap-3 border-t border-slate-200 px-5 py-4 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl border border-slate-300 px-5 text-sm font-black text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-black text-white shadow-sm transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isSaving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            Save location guide
          </button>
        </footer>
      </form>
    </div>
  );
}

const EMPTY_INVENTORY_ITEM = {
  itemNumber: "",
  description: "",
  productName: "",
  brand: "",
  tags: "",
  alternateSkus: "",
  defaultVendor: "",
  groupSection: "",
  onHand: "",
  unit: "pcs",
  lastPurchasePrice: "",
  lastPurchasePriceUnit: "each",
  nonStocked: false,
  imageUrl: "",
};

function AddInventoryItemModal({
  groups,
  existingItem = null,
  existingGuide = null,
  onLoadInventoryCountHistory,
  onClose,
  onCreate,
  onUpdate,
  onSaveLocationGuide,
}) {
  const isEditing = Boolean(existingItem);
  const [form, setForm] = useState(() =>
    existingItem
      ? {
          itemNumber: String(existingItem.itemNumber || ""),
          description: String(existingItem.description || ""),
          productName: String(existingItem.productName || ""),
          brand: String(existingItem.brand || ""),
          tags: parseSearchAliases(existingItem.tags).join(", "),
          alternateSkus: parseSearchAliases(existingItem.alternateSkus).join(", "),
          defaultVendor: String(existingItem.defaultVendor || ""),
          groupSection: String(existingItem.groupSection || ""),
          unit: normalizeInventoryUnit(existingItem.unit),
          lastPurchasePrice:
            existingItem.lastPurchasePrice === null ||
            existingItem.lastPurchasePrice === undefined ||
            !Number.isFinite(Number(existingItem.lastPurchasePrice))
              ? ""
              : String(existingItem.lastPurchasePrice),
          lastPurchasePriceUnit: normalizePurchasePriceUnit(
            existingItem.lastPurchasePriceUnit,
          ),
          onHand:
            existingItem.onHand === null ||
            existingItem.onHand === undefined ||
            !Number.isFinite(Number(existingItem.onHand))
              ? ""
              : String(existingItem.onHand),
          nonStocked: Boolean(existingItem.nonStocked),
          imageUrl: String(existingItem.imageUrl || ""),
        }
      : { ...EMPTY_INVENTORY_ITEM },
  );
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [locationDescription, setLocationDescription] = useState(() =>
    existingGuide?.locationDescription ||
    existingGuide?.locationNote ||
    DEFAULT_INVENTORY_LOCATION_NOTE,
  );
  const [locationNote, setLocationNote] = useState(() =>
    existingGuide?.locationDescription ? existingGuide.locationNote || "" : "",
  );
  const [existingLocationPhotos, setExistingLocationPhotos] = useState(() =>
    Array.isArray(existingGuide?.locationPhotos)
      ? existingGuide.locationPhotos.slice(0, 2)
      : [],
  );
  const [locationPhotoFiles, setLocationPhotoFiles] = useState([]);
  const [locationPhotoPreviews, setLocationPhotoPreviews] = useState([]);
  const [hasGuideChanges, setHasGuideChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [countHistory, setCountHistory] = useState([]);
  const [isLoadingCountHistory, setIsLoadingCountHistory] = useState(false);
  const [isPricingOpen, setIsPricingOpen] = useState(() =>
    Boolean(
      existingItem?.lastPurchasePrice !== null &&
        existingItem?.lastPurchasePrice !== undefined &&
        existingItem?.lastPurchasePrice !== "",
    ),
  );

  useEffect(() => {
    if (!isEditing || typeof onLoadInventoryCountHistory !== "function") {
      setCountHistory([]);
      return undefined;
    }

    let cancelled = false;
    setIsLoadingCountHistory(true);
    onLoadInventoryCountHistory(existingItem.itemNumber)
      .then((history) => {
        if (!cancelled) {
          setCountHistory(Array.isArray(history) ? history : []);
        }
      })
      .catch(() => {
        if (!cancelled) setCountHistory([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCountHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [existingItem, isEditing, onLoadInventoryCountHistory]);

  useEffect(() => {
    let cancelled = false;
    const guidePhotos = Array.isArray(existingGuide?.locationPhotos)
      ? existingGuide.locationPhotos.slice(0, 2)
      : [];

    setExistingLocationPhotos(guidePhotos);
    if (!guidePhotos.length) {
      return () => {
        cancelled = true;
      };
    }

    resolveInventoryLocationPhotos(guidePhotos).then((resolvedPhotos) => {
      if (!cancelled) {
        setExistingLocationPhotos(
          resolvedPhotos.filter((photo) => photo?.url).slice(0, 2),
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [existingGuide]);

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function selectImage(event) {
    const nextFile = event.target.files?.[0] || null;
    setImageFile(nextFile);
    setErrorMessage("");

    if (!nextFile) {
      setImagePreview("");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setImagePreview(String(reader.result || ""));
    reader.onerror = () => setErrorMessage("Unable to preview that image.");
    reader.readAsDataURL(nextFile);
  }

  function selectLocationPhotos(event) {
    const remainingSlots = Math.max(0, 2 - existingLocationPhotos.length);
    const files = Array.from(event.target.files || [])
      .filter((file) => file.type?.startsWith("image/"))
      .slice(0, remainingSlots);
    setLocationPhotoFiles(files);
    setLocationPhotoPreviews(files.map((file) => URL.createObjectURL(file)));
    setHasGuideChanges(true);
    setErrorMessage("");
  }

  function removeExistingLocationPhoto(index) {
    setExistingLocationPhotos((currentPhotos) =>
      currentPhotos.filter((_, photoIndex) => photoIndex !== index),
    );
    setHasGuideChanges(true);
  }

  async function submitItem(event) {
    event.preventDefault();
    setErrorMessage("");

    if (!form.itemNumber.trim() || !form.description.trim()) {
      setErrorMessage("Item number and description are required.");
      return;
    }

    const parsedLastPurchasePrice =
      form.lastPurchasePrice === "" ? null : Number(form.lastPurchasePrice);
    if (
      parsedLastPurchasePrice !== null &&
      (!Number.isFinite(parsedLastPurchasePrice) || parsedLastPurchasePrice < 0)
    ) {
      setErrorMessage("Enter a valid last purchase price or leave it blank.");
      return;
    }

    setIsSaving(true);
    try {
      const saveItem = isEditing ? onUpdate : onCreate;
      await saveItem({
        ...form,
        itemNumber: form.itemNumber.trim(),
        description: form.description.trim(),
        tags: parseSearchAliases(form.tags),
        alternateSkus: parseSearchAliases(form.alternateSkus),
        groupSection: form.groupSection.trim() || "Uncategorized",
        onHand: form.nonStocked || form.onHand === "" ? null : Number(form.onHand),
        unit: normalizeInventoryUnit(form.unit),
        lastPurchasePrice: form.nonStocked ? null : parsedLastPurchasePrice,
        lastPurchasePriceUnit: normalizePurchasePriceUnit(
          form.lastPurchasePriceUnit,
        ),
        imageFile,
      });
      if (isEditing && hasGuideChanges && onSaveLocationGuide) {
        await onSaveLocationGuide({
          itemNumber: form.itemNumber.trim(),
          locationDescription,
          locationNote,
          existingPhotos: existingLocationPhotos,
          photoFiles: locationPhotoFiles,
        });
      }
      onClose();
    } catch (error) {
      setErrorMessage(
        error?.message ||
          `Unable to ${isEditing ? "update" : "add"} this inventory item.`,
      );
    } finally {
      setIsSaving(false);
    }
  }

  const previewUrl = imagePreview || form.imageUrl.trim();

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-0 backdrop-blur-sm sm:p-6">
      <form
        onSubmit={submitItem}
        className="h-[100dvh] max-h-[100dvh] w-full overflow-y-auto rounded-none border border-slate-200 bg-white shadow-2xl sm:h-auto sm:max-h-[94vh] sm:max-w-5xl sm:rounded-3xl"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-4 sm:px-7">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-red-500">
              Inventory · {isEditing ? "Edit item" : "New item"}
            </p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">
              {isEditing ? `Edit item ${existingItem.itemNumber}` : "Add inventory item"}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPricingOpen((current) => !current)}
              aria-expanded={isPricingOpen}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-black transition sm:text-sm ${
                isPricingOpen
                  ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                  : "border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-800"
              }`}
            >
              <DollarSign className="h-4 w-4" aria-hidden="true" />
              Pricing
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-950"
              aria-label={`Close ${isEditing ? "edit" : "add"} inventory item`}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="grid gap-5 p-4 sm:gap-6 sm:p-7 lg:grid-cols-[1fr_280px]">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Item number <span className="text-red-500">*</span>
              <input
                autoFocus={!isEditing}
                disabled={isEditing}
                value={form.itemNumber}
                onChange={(event) => updateField("itemNumber", event.target.value)}
                placeholder="Example: 12345"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              {isEditing ? (
                <span className="mt-1.5 block text-[11px] font-semibold normal-case tracking-normal text-slate-500">
                  Item numbers stay fixed so existing orders keep the same lookup code.
                </span>
              ) : null}
            </label>
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Group / section
              <input
                list="inventory-group-options"
                value={form.groupSection}
                onChange={(event) => updateField("groupSection", event.target.value)}
                placeholder="Lumber, Hardware, Decking…"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              <datalist id="inventory-group-options">
                {groups.map((group) => (
                  <option key={group} value={group} />
                ))}
              </datalist>
            </label>
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600 sm:col-span-2">
              Item description <span className="text-red-500">*</span>
              <input
                value={form.description}
                onChange={(event) => updateField("description", event.target.value)}
                placeholder="The searchable inventory description"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Alternate SKUs
              <input
                value={form.alternateSkus}
                onChange={(event) =>
                  updateField("alternateSkus", event.target.value)
                }
                placeholder="Legacy or supplier SKUs, comma-separated"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              <span className="mt-1.5 block text-[11px] font-semibold normal-case tracking-normal text-slate-500">
                Typing any alternate SKU in New Order selects this item.
              </span>
            </label>
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Search tags
              <input
                value={form.tags}
                onChange={(event) => updateField("tags", event.target.value)}
                placeholder="Nickname, material, use, comma-separated"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              <span className="mt-1.5 block text-[11px] font-semibold normal-case tracking-normal text-slate-500">
                Tags are searchable aliases and are not shown on orders.
              </span>
            </label>
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Product name
              <input
                value={form.productName}
                onChange={(event) => updateField("productName", event.target.value)}
                placeholder="Customer-friendly name"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Brand
              <input
                value={form.brand}
                onChange={(event) => updateField("brand", event.target.value)}
                placeholder="Brand or manufacturer"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Default vendor
              <input
                value={form.defaultVendor}
                onChange={(event) => updateField("defaultVendor", event.target.value)}
                placeholder="Preferred supplier"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem] sm:col-span-2">
              <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
                On-hand quantity
                <input
                  type="number"
                  step="any"
                  disabled={form.nonStocked}
                  value={form.onHand}
                  onChange={(event) => updateField("onHand", event.target.value)}
                  placeholder={form.nonStocked ? "Not tracked" : "0"}
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-4 text-base font-bold normal-case tracking-normal text-slate-950 outline-none disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </label>
              <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
                Unit
                <select
                  value={form.unit}
                  onChange={(event) => updateField("unit", event.target.value)}
                  disabled={form.nonStocked}
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-black normal-case tracking-normal text-slate-950 outline-none disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                >
                  {INVENTORY_UNITS.map((inventoryUnit) => (
                    <option key={inventoryUnit} value={inventoryUnit}>
                      {inventoryUnit}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {isPricingOpen ? (
              <section className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 sm:col-span-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.12em] text-indigo-800">
                      Last purchase price
                    </p>
                    <p className="mt-1 text-xs font-semibold leading-5 text-indigo-700">
                      Enter the latest cost and what that price is based on. The
                      total value uses the current on-hand quantity.
                    </p>
                  </div>
                  <div className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-right">
                    <p className="text-[10px] font-black uppercase tracking-[0.12em] text-indigo-500">
                      Current item value
                    </p>
                    <p className="mt-1 text-lg font-black text-indigo-900">
                      {formatCurrency(
                        getInventoryValue({
                          ...form,
                          onHand:
                            form.nonStocked || form.onHand === ""
                              ? null
                              : Number(form.onHand),
                        }),
                      )}
                    </p>
                    {getPerPiecePurchasePrice({
                      ...form,
                      onHand:
                        form.nonStocked || form.onHand === ""
                          ? null
                          : Number(form.onHand),
                    }) !== null ? (
                      <p className="mt-1 text-xs font-black text-indigo-700">
                        {formatPerPiecePurchasePrice({
                          ...form,
                          onHand:
                            form.nonStocked || form.onHand === ""
                              ? null
                              : Number(form.onHand),
                        })}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_12rem]">
                  <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
                    Price in dollars
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      disabled={form.nonStocked}
                      value={form.lastPurchasePrice}
                      onChange={(event) =>
                        updateField("lastPurchasePrice", event.target.value)
                      }
                      placeholder={form.nonStocked ? "Not tracked" : "0.00"}
                      className="mt-1.5 h-12 w-full rounded-xl border border-indigo-200 bg-white px-4 text-base font-black normal-case tracking-normal text-slate-950 outline-none disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                    />
                  </label>
                  <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
                    Price basis
                    <select
                      value={form.lastPurchasePriceUnit}
                      onChange={(event) =>
                        updateField("lastPurchasePriceUnit", event.target.value)
                      }
                      disabled={form.nonStocked}
                      className="mt-1.5 h-12 w-full rounded-xl border border-indigo-200 bg-white px-3 text-sm font-black normal-case tracking-normal text-slate-950 outline-none disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                    >
                      {PURCHASE_PRICE_UNITS.map((priceUnit) => (
                        <option key={priceUnit.value} value={priceUnit.value}>
                          {priceUnit.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="mt-2 text-[11px] font-semibold leading-4 text-indigo-700">
                  MBFT is thousand board feet and MSF is thousand square feet.
                  For common lumber and sheet-good descriptions, the app uses
                  the listed dimensions to convert pieces into the right basis.
                  If dimensions are missing, the total stays blank instead of
                  guessing.
                </p>
              </section>
            ) : null}
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
              <span>
                <span className="block text-sm font-black text-slate-950">
                  Non-stocked item
                </span>
                <span className="mt-1 block text-xs font-semibold text-slate-500">
                  Keep it searchable without tracking an on-hand quantity.
                </span>
              </span>
              <input
                type="checkbox"
                checked={form.nonStocked}
                onChange={(event) => updateField("nonStocked", event.target.checked)}
                className="h-5 w-5 rounded border-slate-300 text-blue-600"
              />
            </label>
            {isEditing ? (
              <section className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:col-span-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.12em] text-blue-800">
                      Inventory count history
                    </p>
                    <p className="mt-1 text-xs font-semibold text-blue-700">
                      Recent on-hand updates for this item.
                    </p>
                  </div>
                  {isLoadingCountHistory ? (
                    <LoaderCircle className="h-4 w-4 animate-spin text-blue-700" aria-label="Loading count history" />
                  ) : null}
                </div>
                {countHistory.length ? (
                  <div className="mt-3 divide-y divide-blue-100 overflow-hidden rounded-xl border border-blue-100 bg-white">
                    {countHistory.map((historyEntry, index) => (
                      <div
                        key={`${historyEntry.countedAt || "count"}-${historyEntry.countedById || index}`}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2.5"
                      >
                        <div>
                          <p className="text-sm font-black text-slate-950">
                            {formatQuantity(historyEntry.onHand, historyEntry.unit)}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500">
                            {formatInventoryUpdate(historyEntry.countedAt) || "Date unavailable"}
                          </p>
                        </div>
                        <p className="text-xs font-bold text-slate-600">
                          {historyEntry.countedByName || historyEntry.countedByEmail || "Team member"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : isLoadingCountHistory ? null : (
                  <p className="mt-3 rounded-xl border border-dashed border-blue-200 bg-white px-3 py-3 text-xs font-bold text-slate-500">
                    No saved count history for this item yet.
                  </p>
                )}
              </section>
            ) : null}
          </div>

          <aside className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-white">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={`${isEditing ? "Inventory item" : "New inventory item"} preview`}
                  className="h-full w-full object-contain p-2"
                />
              ) : (
                <div className="text-center text-slate-400">
                  <ImageIcon className="mx-auto h-10 w-10" aria-hidden="true" />
                  <p className="mt-2 text-sm font-bold">Product image</p>
                </div>
              )}
            </div>
            <label className="mt-4 flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 text-sm font-black text-blue-700 transition hover:bg-blue-100">
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload image
              <input
                type="file"
                accept="image/*"
                onChange={selectImage}
                className="sr-only"
              />
            </label>
            <p className="my-3 text-center text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
              or use an image URL
            </p>
            <input
              type="url"
              value={form.imageUrl}
              onChange={(event) => updateField("imageUrl", event.target.value)}
              placeholder="https://…"
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-950 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
            {imageFile ? (
              <p className="mt-2 truncate text-xs font-bold text-slate-500">
                {imageFile.name}
              </p>
            ) : null}
          </aside>
        </div>

        {isEditing ? (
          <section className="mx-4 mb-5 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:mx-7 sm:mb-7 sm:p-5">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-700">
                Internal location guide
              </p>
              <h3 className="mt-1 text-lg font-black text-slate-950">
                Help the team find this item
              </h3>
              <p className="mt-1 text-sm font-semibold leading-6 text-amber-950">
                This description, notes, and up to two photos are visible only to approved
                Capital Lumber employees in the inventory view.
              </p>
            </div>

            <label className="mt-4 block text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Location description
              <textarea
                value={locationDescription}
                onChange={(event) => {
                  setLocationDescription(event.target.value);
                  setHasGuideChanges(true);
                }}
                rows={3}
                maxLength={1000}
                placeholder={'Example: Very back of the yard, East Unit. Has 2x4 sign for bunk.'}
                className="mt-1.5 w-full resize-y rounded-xl border border-amber-200 bg-white px-4 py-3 text-base font-semibold normal-case tracking-normal text-slate-950 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-100"
              />
              <span className="mt-1.5 block text-[11px] font-semibold normal-case tracking-normal text-slate-500">
                Include the stocked location, street, building, inner yard, bay,
                rack, or board stamp clue.
              </span>
            </label>

            <label className="mt-4 block text-xs font-black uppercase tracking-[0.12em] text-slate-600">
              Notes
              <textarea
                value={locationNote}
                onChange={(event) => {
                  setLocationNote(event.target.value);
                  setHasGuideChanges(true);
                }}
                rows={3}
                maxLength={1000}
                placeholder={'Example: Check board stamp for #1\'s.'}
                className="mt-1.5 w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold normal-case tracking-normal text-slate-950 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-100"
              />
              <span className="mt-1.5 block text-[11px] font-semibold normal-case tracking-normal text-slate-500">
                Add any extra stocking or identification detail the team should know.
              </span>
            </label>

            <div className="mt-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-600">
                  Location photos <span className="text-slate-400">(up to 2)</span>
                </p>
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 text-xs font-black text-amber-800 transition hover:bg-amber-100">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Choose photos
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={selectLocationPhotos}
                    className="sr-only"
                  />
                </label>
              </div>

              {existingLocationPhotos.length || locationPhotoPreviews.length ? (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {existingLocationPhotos.map((photo, index) => (
                    <div
                      key={`${photo.path || photo.url}-${index}`}
                      className="relative overflow-hidden rounded-2xl border border-amber-200 bg-white"
                    >
                      <img
                        src={photo.url}
                        alt={`${existingItem.itemNumber} existing location ${index + 1}`}
                        className="h-32 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeExistingLocationPhoto(index)}
                        className="absolute right-2 top-2 inline-flex h-8 items-center gap-1 rounded-lg bg-slate-950/80 px-2 text-[10px] font-black text-white"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  ))}
                  {locationPhotoPreviews.map((preview, index) => (
                    <div
                      key={`${preview}-${index}`}
                      className="overflow-hidden rounded-2xl border border-blue-200 bg-blue-50"
                    >
                      <img
                        src={preview}
                        alt={`${existingItem.itemNumber} new location ${index + 1}`}
                        className="h-32 w-full object-cover"
                      />
                      <p className="px-3 py-2 text-[10px] font-black uppercase tracking-[0.1em] text-blue-700">
                        New photo
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-3 rounded-2xl border border-dashed border-amber-300 bg-white px-4 py-6 text-center text-sm font-bold text-slate-500">
                  Add one or two photos showing the stocked location.
                </div>
              )}
            </div>
          </section>
        ) : null}

        {errorMessage ? (
          <p className="mx-4 mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700 sm:mx-7">
            {errorMessage}
          </p>
        ) : null}

        <footer className="sticky bottom-0 z-10 flex flex-col-reverse gap-2 border-t border-slate-200 bg-white px-4 py-4 sm:flex-row sm:justify-end sm:gap-3 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="h-12 w-full rounded-xl border border-slate-300 px-5 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:h-11 sm:w-auto"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-500 px-5 text-sm font-black text-white shadow-sm transition hover:bg-red-600 disabled:cursor-wait disabled:opacity-60 sm:h-11 sm:w-auto"
          >
            {isSaving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {isSaving
              ? "Saving item…"
              : isEditing
                ? "Save item changes"
                : "Add inventory item"}
          </button>
        </footer>
      </form>
    </div>
  );
}

function InventoryValueSummary({
  selectedValuation,
  selectedValuationDate,
  todayDateKey,
  valuationDateOptions,
  onChangeDate,
  isTopValueOpen = false,
  onToggleTopItems,
}) {
  return (
    <section
      className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 shadow-sm"
      title="Daily totals are saved from on-hand counts and last purchase prices."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-100 bg-white text-indigo-600">
            <DollarSign className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">
                Inventory value
              </p>
                {typeof onToggleTopItems === "function" ? (
                  <button
                    type="button"
                    onClick={onToggleTopItems}
                    aria-expanded={isTopValueOpen}
                    className="inline-flex items-center gap-1 rounded-lg px-1 text-lg font-black text-slate-950 transition hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                    title="Show the top 20 inventory items by current value"
                  >
                    {selectedValuation
                      ? formatCurrency(selectedValuation.totalValue)
                      : "—"}
                    <ChevronDown
                      className={`h-4 w-4 text-indigo-500 transition-transform ${
                        isTopValueOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <p className="text-lg font-black text-slate-950">
                    {selectedValuation
                      ? formatCurrency(selectedValuation.totalValue)
                      : "—"}
                  </p>
                )}
            </div>
            <p className="text-xs font-semibold text-slate-500">
              {selectedValuation
                ? `${numberFormatter.format(selectedValuation.pricedItemCount)} priced · ${numberFormatter.format(selectedValuation.unpricedItemCount)} awaiting price`
                : "No saved valuation for this date yet."}
            </p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">
          <span className="hidden sm:inline">View date</span>
          <select
            value={selectedValuationDate}
            onChange={(event) => onChangeDate(event.target.value)}
            className="h-9 min-w-40 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-black normal-case tracking-normal text-slate-950 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100"
          >
            {valuationDateOptions.map((dateKey) => (
              <option key={dateKey} value={dateKey}>
                {dateKey === todayDateKey
                  ? `Today · ${formatValuationDate(dateKey)}`
                  : formatValuationDate(dateKey)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

function InventoryValueHistory({
  valuationDateOptions,
  todayDateKey,
  currentInventoryValuation,
  inventoryValuations,
  selectedValuationDate,
  onSelectDate,
}) {
  const history = valuationDateOptions
    .map((dateKey) => ({
      dateKey,
      valuation:
        dateKey === todayDateKey
          ? currentInventoryValuation
          : inventoryValuations?.[dateKey],
    }))
    .filter(({ valuation }) => valuation);

  return (
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-black text-slate-950">Daily value history</h2>
          <p className="mt-1 text-sm font-semibold text-slate-500">
            Each day’s on-hand value is saved as a snapshot for accounting.
          </p>
        </div>
        <span className="text-xs font-black uppercase tracking-[0.12em] text-slate-400">
          {history.length} {history.length === 1 ? "day" : "days"}
        </span>
      </div>

      <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-100">
        {history.map(({ dateKey, valuation }) => {
          const isSelected = dateKey === selectedValuationDate;
          const isToday = dateKey === todayDateKey;
          return (
            <button
              key={dateKey}
              type="button"
              onClick={() => onSelectDate(dateKey)}
              className={`flex w-full flex-wrap items-center justify-between gap-3 px-3 py-3 text-left transition first:rounded-t-xl last:rounded-b-xl sm:px-4 ${
                isSelected
                  ? "bg-indigo-50/70"
                  : "bg-white hover:bg-slate-50"
              }`}
            >
              <div className="min-w-0">
                <p className="font-black text-slate-950">
                  {isToday ? "Today" : formatValuationDate(dateKey)}
                  {isToday ? (
                    <span className="ml-2 text-xs font-bold text-slate-400">
                      {formatValuationDate(dateKey)}
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  {numberFormatter.format(valuation.pricedItemCount)} priced · {numberFormatter.format(valuation.unpricedItemCount)} awaiting price
                  {isToday ? " · Live today" : valuation.capturedByName ? ` · ${valuation.capturedByName}` : ""}
                </p>
              </div>
              <p className="text-lg font-black text-indigo-700">
                {formatCurrency(valuation.totalValue)}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * @param {{
 *   removedItemNumbers?: string[];
 *   customItems?: Array<Record<string, any>>;
 *   deliveries?: Array<Record<string, any>>;
 *   inventoryCounts?: Record<string, Record<string, any>>;
 *   inventoryItemDetails?: Record<string, Record<string, any>>;
 *   inventoryValuations?: Record<string, Record<string, any>>;
 *   selectedValuationDate?: string;
 *   onSelectedValuationDateChange?: (date: string) => void;
 *   valueOnly?: boolean;
 *   valueItemsOnly?: boolean;
 *   currentUser?: Record<string, any> | null;
 *   canManage?: boolean;
 *   canUpdateInventory?: boolean;
 *   onSaveRemovedItemNumbers?: (itemNumbers: string[]) => Promise<unknown>;
 *   onSaveCustomItems?: (items: Array<Record<string, any>>) => Promise<unknown>;
 *   onSaveInventoryCount?: (count: { itemNumber: string; description: string; onHand: number }) => Promise<unknown>;
 *   onSaveInventoryValuation?: (valuation: { date: string; totalValue: number; itemCount: number; pricedItemCount: number; unpricedItemCount: number; items?: Array<Record<string, any>> }) => Promise<unknown>;
 *   onLoadInventoryCountHistory?: (itemNumber: string) => Promise<Array<Record<string, any>>>;
 *   onSaveInventoryItemDetails?: (details: { itemNumber: string; locationDescription: string; locationNote: string; existingPhotos: Array<Record<string, any>>; photoFiles: File[] }) => Promise<unknown>;
 *   onPageChange?: (pageId: string) => void;
 * }} props
 */
export default function InventoryPage({
  removedItemNumbers = [],
  customItems = [],
  deliveries = [],
  inventoryCounts = {},
  inventoryItemDetails = {},
  inventoryValuations = {},
  selectedValuationDate: selectedValuationDateProp = "",
  onSelectedValuationDateChange,
  valueOnly = false,
  valueItemsOnly = false,
  currentUser = null,
  canManage = false,
  canUpdateInventory = false,
  onSaveRemovedItemNumbers,
  onSaveCustomItems,
  onSaveInventoryCount,
  onLoadInventoryCountHistory = loadInventoryCountHistory,
  onSaveInventoryItemDetails,
  onSaveInventoryValuation,
  onPageChange,
}) {
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [groupSection, setGroupSection] = useState("all");
  const [sortBy, setSortBy] = useState("item");
  const [inventoryView, setInventoryView] = useState("active");
  const [actionMessage, setActionMessage] = useState("");
  const [isSavingRemoval, setIsSavingRemoval] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isUpdatingInventory, setIsUpdatingInventory] = useState(false);
  const [selectedItemKeys, setSelectedItemKeys] = useState(() => new Set());
  const [bulkItemNumbers, setBulkItemNumbers] = useState("");
  const [isBulkItemDropdownOpen, setIsBulkItemDropdownOpen] = useState(false);
  const [bulkKeywords, setBulkKeywords] = useState("");
  const [isSavingBulkKeywords, setIsSavingBulkKeywords] = useState(false);
  const [isBulkTagPanelOpen, setIsBulkTagPanelOpen] = useState(false);
  const todayDateKey = getLocalDateKey();
  const [localSelectedValuationDate, setLocalSelectedValuationDate] =
    useState(todayDateKey);
  const selectedValuationDate = selectedValuationDateProp || localSelectedValuationDate;
  const setSelectedValuationDate = (date) => {
    setLocalSelectedValuationDate(date);
    onSelectedValuationDateChange?.(date);
  };
  const [isTopValueOpen, setIsTopValueOpen] = useState(false);
  const [inventoryValueItemQuery, setInventoryValueItemQuery] = useState("");
  const savedValuationSignatureRef = useRef("");
  const [page, setPage] = useState(1);
  const baseInventoryItems = useMemo(() => {
    const itemMap = new Map(
      inventoryCatalogItems.map((item) => [normalize(item.itemNumber), item]),
    );

    customItems.forEach((item) => {
      const itemNumber = String(item?.itemNumber || "").trim();
      const itemKey = normalize(itemNumber);
      if (!itemKey) return;

      itemMap.set(itemKey, {
        ...item,
        id: String(item?.id || `custom-${itemNumber}`),
        itemNumber,
        description: String(item?.description || "").trim(),
        productName: String(item?.productName || "").trim(),
        brand: String(item?.brand || "").trim(),
        tags: parseSearchAliases(item?.tags),
        alternateSkus: parseSearchAliases(item?.alternateSkus),
        defaultVendor: String(item?.defaultVendor || "").trim(),
        unit: normalizeInventoryUnit(item?.unit),
        lastPurchasePrice:
          item?.lastPurchasePrice === null ||
          item?.lastPurchasePrice === undefined ||
          item?.lastPurchasePrice === ""
            ? null
            : Number(item.lastPurchasePrice),
        lastPurchasePriceUnit: normalizePurchasePriceUnit(
          item?.lastPurchasePriceUnit,
        ),
        groupSection:
          String(item?.groupSection || "Uncategorized").trim() ||
          "Uncategorized",
        imageUrl: String(item?.imageUrl || "").trim(),
        onHand:
          item?.onHand === null || item?.onHand === undefined
            ? null
            : Number(item.onHand),
        nonStocked: Boolean(item?.nonStocked),
        sourcePage: "Custom",
        custom: true,
      });
    });

    return Array.from(itemMap.values());
  }, [customItems]);
  const pendingQuantityByItem = useMemo(() => {
    const aliasesToItemKey = new Map();

    baseInventoryItems.forEach((item) => {
      const itemKey = normalize(item.itemNumber);
      if (!itemKey) return;

      getDeliveryItemAliases(item).forEach((alias) => {
        if (!aliasesToItemKey.has(alias)) {
          aliasesToItemKey.set(alias, itemKey);
        }
      });
    });

    const pendingCounts = {};
    (Array.isArray(deliveries) ? deliveries : [])
      .filter(
        (delivery) =>
          delivery &&
          !isDeliveryComplete(delivery) &&
          !isReturnDelivery(delivery),
      )
      .forEach((delivery) => {
        (Array.isArray(delivery.items) ? delivery.items : []).forEach(
          (deliveryItem) => {
            if (deliveryItem?.delivered) return;

            const itemKey = getDeliveryItemAliases(deliveryItem)
              .map((alias) => aliasesToItemKey.get(alias))
              .find(Boolean);
            if (!itemKey) return;

            pendingCounts[itemKey] =
              (pendingCounts[itemKey] || 0) +
              parseDeliveryQuantity(deliveryItem.quantity);
          },
        );
      });

    return pendingCounts;
  }, [baseInventoryItems, deliveries]);
  const allInventoryItems = useMemo(() => {
    return baseInventoryItems.map((item) => {
      const count = inventoryCounts?.[normalize(item.itemNumber)];
      const inventoryGuide = inventoryItemDetails?.[normalize(item.itemNumber)];
      return count
        ? {
            ...item,
            onHand: Number(count.onHand),
            unit: normalizeInventoryUnit(count.unit || item.unit),
            pending: pendingQuantityByItem[normalize(item.itemNumber)] || 0,
            inventoryCount: count,
            inventoryGuide,
          }
        : {
            ...item,
            pending: pendingQuantityByItem[normalize(item.itemNumber)] || 0,
            unit: normalizeInventoryUnit(item.unit),
            ...(inventoryGuide ? { inventoryGuide } : {}),
          };
    });
  }, [baseInventoryItems, inventoryCounts, inventoryItemDetails, pendingQuantityByItem]);
  const currentInventoryValuation = useMemo(() => {
    const countableItems = allInventoryItems.filter((item) => !item.nonStocked);
    const pricedItems = countableItems.filter((item) =>
      Number.isFinite(getInventoryValue(item)),
    );
    return {
      totalValue: pricedItems.reduce(
        (total, item) => total + getInventoryValue(item),
        0,
      ),
      itemCount: countableItems.length,
      pricedItemCount: pricedItems.length,
      unpricedItemCount: countableItems.length - pricedItems.length,
    };
  }, [allInventoryItems]);
  const valueRankedItems = useMemo(
    () =>
      allInventoryItems
        .filter((item) => !item.nonStocked)
        .map((item) => ({ ...item, inventoryValue: getInventoryValue(item) }))
        .filter(
          (item) => Number.isFinite(item.inventoryValue),
        )
        .sort(
          (firstItem, secondItem) =>
            secondItem.inventoryValue - firstItem.inventoryValue,
        ),
    [allInventoryItems],
  );
  const inventoryValueSnapshotItems = useMemo(
    () =>
      valueRankedItems.map((item) => ({
        itemNumber: String(item.itemNumber || "").trim(),
        description: String(item.description || "").trim(),
        productName: String(item.productName || "").trim(),
        onHand: Number(item.onHand) || 0,
        unit: normalizeInventoryUnit(item.unit),
        value: Number(item.inventoryValue) || 0,
      })),
    [valueRankedItems],
  );
  const selectedValueItems = useMemo(() => {
    if (selectedValuationDate === todayDateKey) return valueRankedItems;

    return (inventoryValuations?.[selectedValuationDate]?.items || [])
      .map((item) => ({
        ...item,
        onHand: Number(item.onHand) || 0,
        unit: normalizeInventoryUnit(item.unit),
        inventoryValue: Number(item.value ?? item.inventoryValue),
      }))
      .filter((item) => Number.isFinite(item.inventoryValue))
      .sort(
        (firstItem, secondItem) =>
          secondItem.inventoryValue - firstItem.inventoryValue,
      );
  }, [inventoryValuations, selectedValuationDate, todayDateKey, valueRankedItems]);
  const topValueItems = useMemo(
    () => selectedValueItems.filter((item) => item.inventoryValue > 0).slice(0, 20),
    [selectedValueItems],
  );
  const filteredValueItems = useMemo(() => {
    const normalizedQuery = normalize(inventoryValueItemQuery);
    if (!normalizedQuery) return selectedValueItems;

    return selectedValueItems.filter((item) =>
      [
        item.itemNumber,
        item.description,
        item.productName,
        ...(Array.isArray(item.tags) ? item.tags : [item.tags]),
      ]
        .map(normalize)
        .some((value) => value.includes(normalizedQuery)),
    );
  }, [inventoryValueItemQuery, selectedValueItems]);
  const valuationDateOptions = useMemo(() => {
    const dates = new Set([todayDateKey, ...Object.keys(inventoryValuations || {})]);
    return Array.from(dates).sort((firstDate, secondDate) =>
      secondDate.localeCompare(firstDate),
    );
  }, [inventoryValuations, todayDateKey]);
  const selectedValuation =
    selectedValuationDate === todayDateKey
      ? currentInventoryValuation
      : inventoryValuations?.[selectedValuationDate] || null;

  useEffect(() => {
    if (
      typeof onSaveInventoryValuation !== "function" ||
      !allInventoryItems.length
    ) {
      return undefined;
    }

    const signature = [
      todayDateKey,
      currentInventoryValuation.totalValue,
      currentInventoryValuation.itemCount,
      currentInventoryValuation.pricedItemCount,
      currentInventoryValuation.unpricedItemCount,
      inventoryValueSnapshotItems
        .map((item) => `${item.itemNumber}:${item.onHand}:${item.value}`)
        .join(","),
    ].join("|");
    if (savedValuationSignatureRef.current === signature) return undefined;
    savedValuationSignatureRef.current = signature;

    onSaveInventoryValuation({
      date: todayDateKey,
      ...currentInventoryValuation,
      items: inventoryValueSnapshotItems,
      currentUser,
    }).catch(() => {
      if (savedValuationSignatureRef.current === signature) {
        savedValuationSignatureRef.current = "";
      }
    });
    return undefined;
  }, [
    allInventoryItems.length,
    currentInventoryValuation,
    currentUser,
    inventoryValueSnapshotItems,
    onSaveInventoryValuation,
    todayDateKey,
  ]);
  const removedItemNumberSet = useMemo(
    () => new Set(removedItemNumbers.map((itemNumber) => String(itemNumber))),
    [removedItemNumbers],
  );
  const activeInventoryItems = useMemo(
    () =>
      allInventoryItems.filter(
        (item) => !removedItemNumberSet.has(String(item.itemNumber)),
      ),
    [allInventoryItems, removedItemNumberSet],
  );
  const removedInventoryItems = useMemo(
    () =>
      allInventoryItems.filter((item) =>
        removedItemNumberSet.has(String(item.itemNumber)),
      ),
    [allInventoryItems, removedItemNumberSet],
  );

  const groups = useMemo(
    () =>
      [...new Set(allInventoryItems.map((item) => item.groupSection).filter(Boolean))].sort(
        groupFormatter.compare,
      ),
    [allInventoryItems],
  );

  const inventoryStats = useMemo(
    () => ({
      total: activeInventoryItems.length,
      inStock: activeInventoryItems.filter((item) => item.onHand > 0).length,
      nonStocked: activeInventoryItems.filter((item) => item.nonStocked).length,
      groups: groups.length,
    }),
    [activeInventoryItems, groups.length],
  );

  const filteredItems = useMemo(() => {
    const search = normalize(query);
    const sourceItems =
      inventoryView === "removed" ? removedInventoryItems : activeInventoryItems;
    const results = sourceItems.filter((item) => {
      if (groupSection !== "all" && item.groupSection !== groupSection) return false;
      if (stockFilter === "positive" && !(item.onHand > 0)) return false;
      if (stockFilter === "zero" && item.onHand !== 0) return false;
      if (stockFilter === "negative" && !(item.onHand < 0)) return false;
      if (stockFilter === "nonStocked" && !item.nonStocked) return false;
      if (!search) return true;

      return normalize(
        [
          item.itemNumber,
          item.description,
          item.productName,
          item.brand,
          ...(item.tags || []),
          ...(item.alternateSkus || []),
          item.defaultVendor,
          item.groupSection,
        ].join(" "),
      ).includes(search);
    });

    if (sortBy === "item") {
      return [...results].sort((a, b) =>
        compareItemNumbers(a.itemNumber, b.itemNumber),
      );
    }
    if (sortBy === "description") {
      return [...results].sort((a, b) =>
        groupFormatter.compare(a.description, b.description),
      );
    }
    if (sortBy === "onHand") {
      return [...results].sort((a, b) => (b.onHand ?? -Infinity) - (a.onHand ?? -Infinity));
    }
    if (sortBy === "pending") {
      return [...results].sort(
        (a, b) => (b.pending ?? 0) - (a.pending ?? 0),
      );
    }
    return results;
  }, [
    activeInventoryItems,
    groupSection,
    inventoryView,
    query,
    removedInventoryItems,
    sortBy,
    stockFilter,
  ]);

  useEffect(() => {
    setPage(1);
  }, [groupSection, inventoryView, query, sortBy, stockFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const visibleItems = filteredItems.slice(startIndex, startIndex + PAGE_SIZE);
  const bulkItemSearchTerm = bulkItemNumbers.split(",").pop().trim();
  const bulkItemSuggestions = useMemo(() => {
    const searchTerm = normalize(bulkItemSearchTerm);
    if (!searchTerm) return [];

    return allInventoryItems
      .filter((item) =>
        normalize(
          [item.itemNumber, item.description, item.productName].join(" "),
        ).includes(searchTerm),
      )
      .slice(0, 12);
  }, [allInventoryItems, bulkItemSearchTerm]);
  const selectedInventoryItems = useMemo(
    () =>
      allInventoryItems.filter((item) =>
        selectedItemKeys.has(normalize(item.itemNumber)),
      ),
    [allInventoryItems, selectedItemKeys],
  );
  const visibleItemKeys = visibleItems.map((item) => normalize(item.itemNumber));
  const selectedVisibleCount = visibleItemKeys.filter((itemKey) =>
    selectedItemKeys.has(itemKey),
  ).length;
  const hasFilters =
    query ||
    stockFilter !== "all" ||
    groupSection !== "all" ||
    sortBy !== "item";

  const clearFilters = () => {
    setQuery("");
    setStockFilter("all");
    setGroupSection("all");
    setSortBy("item");
  };

  function toggleSelectedItem(item) {
    const itemKey = normalize(item.itemNumber);
    setIsBulkTagPanelOpen(true);
    setSelectedItemKeys((currentKeys) => {
      const nextKeys = new Set(currentKeys);
      if (nextKeys.has(itemKey)) {
        nextKeys.delete(itemKey);
      } else {
        nextKeys.add(itemKey);
      }
      return nextKeys;
    });
  }

  function toggleSelectVisibleItems() {
    setIsBulkTagPanelOpen(true);
    setSelectedItemKeys((currentKeys) => {
      const nextKeys = new Set(currentKeys);
      const shouldSelect = selectedVisibleCount !== visibleItemKeys.length;
      visibleItemKeys.forEach((itemKey) => {
        if (shouldSelect) {
          nextKeys.add(itemKey);
        } else {
          nextKeys.delete(itemKey);
        }
      });
      return nextKeys;
    });
  }

  function selectItemsByNumber() {
    const requestedNumbers = parseSearchAliases(bulkItemNumbers);
    if (!requestedNumbers.length) return;

    const requestedKeys = requestedNumbers.map(normalize);
    const matchedItems = allInventoryItems.filter((item) =>
      requestedKeys.includes(normalize(item.itemNumber)),
    );
    const matchedKeys = matchedItems.map((item) => normalize(item.itemNumber));
    const missingNumbers = requestedNumbers.filter(
      (itemNumber) => !matchedKeys.includes(normalize(itemNumber)),
    );

    setSelectedItemKeys((currentKeys) =>
      new Set([...currentKeys, ...matchedKeys]),
    );
    setIsBulkTagPanelOpen(true);
    setBulkItemNumbers("");
    setActionMessage(
      matchedItems.length
        ? `Selected ${matchedItems.length} item${matchedItems.length === 1 ? "" : "s"}${
            missingNumbers.length
              ? `. Not found: ${missingNumbers.join(", ")}`
              : "."
          }`
        : `No inventory items found for ${requestedNumbers.join(", ")}.`,
    );
  }

  function chooseBulkItemSuggestion(item) {
    setBulkItemNumbers("");
    setSelectedItemKeys((currentKeys) =>
      new Set([...currentKeys, normalize(item.itemNumber)]),
    );
    setIsBulkItemDropdownOpen(false);
  }

  function removeSelectedItem(item) {
    const itemKey = normalize(item.itemNumber);
    setSelectedItemKeys((currentKeys) => {
      const nextKeys = new Set(currentKeys);
      nextKeys.delete(itemKey);
      return nextKeys;
    });
  }

  async function applyBulkKeywords() {
    if (
      !canManage ||
      !selectedItemKeys.size ||
      !bulkKeywords.trim() ||
      typeof onSaveCustomItems !== "function"
    ) {
      return;
    }

    const keywords = parseSearchAliases(bulkKeywords);
    if (!keywords.length) return;

    setIsSavingBulkKeywords(true);
    try {
      const now = new Date().toISOString();
      const customItemsByKey = new Map(
        customItems.map((item) => [normalize(item?.itemNumber), item]),
      );
      const nextCustomItemsByKey = new Map(customItemsByKey);

      allInventoryItems
        .filter((item) => selectedItemKeys.has(normalize(item.itemNumber)))
        .forEach((item) => {
          const itemKey = normalize(item.itemNumber);
          const currentCustomItem = customItemsByKey.get(itemKey);
          const existingKeywords = parseSearchAliases(
            currentCustomItem?.tags || item.tags,
          );
          const mergedKeywords = parseSearchAliases([
            ...existingKeywords,
            ...keywords,
          ]);

          nextCustomItemsByKey.set(itemKey, {
            ...item,
            ...currentCustomItem,
            id: String(
              currentCustomItem?.id || item.id || `custom-${item.itemNumber}`,
            ),
            itemNumber: String(item.itemNumber),
            description: String(item.description || "").trim(),
            tags: mergedKeywords,
            alternateSkus: parseSearchAliases(
              currentCustomItem?.alternateSkus || item.alternateSkus,
            ),
            unit: normalizeInventoryUnit(currentCustomItem?.unit || item.unit),
            sourcePage: "Custom",
            custom: true,
            createdAt: String(currentCustomItem?.createdAt || now),
            updatedAt: now,
          });
        });

      await onSaveCustomItems(Array.from(nextCustomItemsByKey.values()));
      setSelectedItemKeys(new Set());
      setBulkKeywords("");
      setActionMessage(
        `Added ${keywords.join(", ")} to ${selectedItemKeys.size} item${
          selectedItemKeys.size === 1 ? "" : "s"
        }.`,
      );
    } catch (error) {
      setActionMessage(error?.message || "Unable to add keywords to items.");
    } finally {
      setIsSavingBulkKeywords(false);
    }
  }

  async function toggleRemovedItem(item) {
    if (
      isSavingRemoval ||
      !canManage ||
      typeof onSaveRemovedItemNumbers !== "function"
    ) {
      return;
    }

    const isRemoved = removedItemNumberSet.has(String(item.itemNumber));
    if (
      !isRemoved &&
      !window.confirm(
        `Remove item ${item.itemNumber} from active inventory and order lookup? You can restore it later.`,
      )
    ) {
      return;
    }

    const nextRemovedItemNumbers = isRemoved
      ? removedItemNumbers.filter(
          (itemNumber) => String(itemNumber) !== String(item.itemNumber),
        )
      : [...removedItemNumbers, String(item.itemNumber)];

    setIsSavingRemoval(true);
    setActionMessage("");
    try {
      await onSaveRemovedItemNumbers(nextRemovedItemNumbers);
      setActionMessage(
        isRemoved
          ? `Item ${item.itemNumber} restored.`
          : `Item ${item.itemNumber} removed from active inventory.`,
      );
    } catch (error) {
      setActionMessage(
        error?.message || "Unable to update this inventory item.",
      );
    } finally {
      setIsSavingRemoval(false);
    }
  }

  async function createInventoryItem(newItem) {
    if (!canManage || typeof onSaveCustomItems !== "function") {
      throw new Error("You do not have permission to add inventory items.");
    }

    const itemNumber = String(newItem.itemNumber || "").trim();
    const itemKey = normalize(itemNumber);
    if (!itemKey) {
      throw new Error("Enter a valid item number.");
    }
    if (allInventoryItems.some((item) => normalize(item.itemNumber) === itemKey)) {
      throw new Error(`Item ${itemNumber} already exists in inventory.`);
    }

    const alternateSkus = parseSearchAliases(newItem.alternateSkus).filter(
      (alternateSku) => normalize(alternateSku) !== itemKey,
    );
    const existingLookupCodes = new Map();
    allInventoryItems.forEach((item) => {
      existingLookupCodes.set(normalize(item.itemNumber), item.itemNumber);
      parseSearchAliases(item.alternateSkus).forEach((alternateSku) => {
        existingLookupCodes.set(normalize(alternateSku), item.itemNumber);
      });
    });
    const duplicateAlternateSku = alternateSkus.find((alternateSku) =>
      existingLookupCodes.has(normalize(alternateSku)),
    );
    if (duplicateAlternateSku) {
      throw new Error(
        `Alternate SKU ${duplicateAlternateSku} is already used by item ${existingLookupCodes.get(
          normalize(duplicateAlternateSku),
        )}.`,
      );
    }

    let imageUrl = String(newItem.imageUrl || "").trim();
    let imagePath = "";
    if (newItem.imageFile) {
      const uploadedImage = await uploadInventoryImage({
        itemNumber,
        file: newItem.imageFile,
      });
      imageUrl = uploadedImage.imageUrl;
      imagePath = uploadedImage.imagePath;
    }

    const now = new Date().toISOString();
    const itemToSave = {
      id: `custom-${itemNumber}-${Date.now()}`,
      itemNumber,
      description: String(newItem.description || "").trim(),
      productName: String(newItem.productName || "").trim(),
      brand: String(newItem.brand || "").trim(),
      tags: parseSearchAliases(newItem.tags),
      alternateSkus,
      defaultVendor: String(newItem.defaultVendor || "").trim(),
      groupSection:
        String(newItem.groupSection || "Uncategorized").trim() ||
        "Uncategorized",
      onHand: newItem.nonStocked ? null : newItem.onHand,
      unit: normalizeInventoryUnit(newItem.unit),
      lastPurchasePrice:
        newItem.nonStocked || newItem.lastPurchasePrice === ""
          ? null
          : Number(newItem.lastPurchasePrice),
      lastPurchasePriceUnit: normalizePurchasePriceUnit(
        newItem.lastPurchasePriceUnit,
      ),
      nonStocked: Boolean(newItem.nonStocked),
      imageUrl,
      imagePath,
      sourcePage: "Custom",
      custom: true,
      createdAt: now,
      updatedAt: now,
    };

    await onSaveCustomItems([...customItems, itemToSave]);
    setInventoryView("active");
    setQuery(itemNumber);
    setActionMessage(`Item ${itemNumber} added to inventory and New Order.`);
  }

  async function updateInventoryItem(updatedItem) {
    if (!canManage || typeof onSaveCustomItems !== "function") {
      throw new Error("You do not have permission to edit inventory items.");
    }

    const itemNumber = String(updatedItem.itemNumber || "").trim();
    const itemKey = normalize(itemNumber);
    if (!itemKey) {
      throw new Error("This inventory item is missing its item number.");
    }

    const alternateSkus = parseSearchAliases(updatedItem.alternateSkus).filter(
      (alternateSku) => normalize(alternateSku) !== itemKey,
    );
    const existingLookupCodes = new Map();
    allInventoryItems.forEach((item) => {
      if (normalize(item.itemNumber) === itemKey) return;
      existingLookupCodes.set(normalize(item.itemNumber), item.itemNumber);
      parseSearchAliases(item.alternateSkus).forEach((alternateSku) => {
        existingLookupCodes.set(normalize(alternateSku), item.itemNumber);
      });
    });
    const duplicateAlternateSku = alternateSkus.find((alternateSku) =>
      existingLookupCodes.has(normalize(alternateSku)),
    );
    if (duplicateAlternateSku) {
      throw new Error(
        `Alternate SKU ${duplicateAlternateSku} is already used by item ${existingLookupCodes.get(
          normalize(duplicateAlternateSku),
        )}.`,
      );
    }

    const currentItem =
      allInventoryItems.find(
        (item) => normalize(item.itemNumber) === itemKey,
      ) || {};
    const currentCustomItem = customItems.find(
      (item) => normalize(item?.itemNumber) === itemKey,
    );
    let imageUrl = String(updatedItem.imageUrl || "").trim();
    let imagePath =
      imageUrl && imageUrl === String(currentItem.imageUrl || "").trim()
        ? String(currentItem.imagePath || "")
        : "";
    if (updatedItem.imageFile) {
      const uploadedImage = await uploadInventoryImage({
        itemNumber,
        file: updatedItem.imageFile,
      });
      imageUrl = uploadedImage.imageUrl;
      imagePath = uploadedImage.imagePath;
    }

    const now = new Date().toISOString();
    const itemToSave = {
      ...currentItem,
      ...currentCustomItem,
      id: String(
        currentCustomItem?.id ||
          currentItem?.id ||
          `custom-${itemNumber}-${Date.now()}`,
      ),
      itemNumber,
      description: String(updatedItem.description || "").trim(),
      productName: String(updatedItem.productName || "").trim(),
      brand: String(updatedItem.brand || "").trim(),
      tags: parseSearchAliases(updatedItem.tags),
      alternateSkus,
      defaultVendor: String(updatedItem.defaultVendor || "").trim(),
      groupSection:
        String(updatedItem.groupSection || "Uncategorized").trim() ||
        "Uncategorized",
      onHand: updatedItem.nonStocked ? null : updatedItem.onHand,
      unit: normalizeInventoryUnit(updatedItem.unit),
      lastPurchasePrice:
        updatedItem.nonStocked || updatedItem.lastPurchasePrice === ""
          ? null
          : Number(updatedItem.lastPurchasePrice),
      lastPurchasePriceUnit: normalizePurchasePriceUnit(
        updatedItem.lastPurchasePriceUnit,
      ),
      nonStocked: Boolean(updatedItem.nonStocked),
      imageUrl,
      imagePath,
      sourcePage: "Custom",
      custom: true,
      createdAt: String(
        currentCustomItem?.createdAt || currentItem?.createdAt || now,
      ),
      updatedAt: now,
    };

    const nextCustomItems = currentCustomItem
      ? customItems.map((item) =>
          normalize(item?.itemNumber) === itemKey ? itemToSave : item,
        )
      : [...customItems, itemToSave];

    await onSaveCustomItems(nextCustomItems);
    setQuery(itemNumber);
    setActionMessage(
      `Item ${itemNumber} updated in inventory and New Order search.`,
    );
  }

  if (valueItemsOnly) {
    return (
      <PageContainer>
        <Breadcrumbs
          items={[
            { label: "Accounting", onClick: () => onPageChange?.("accounting") },
            {
              label: "Inventory value",
              onClick: () => onPageChange?.("accounting-inventory-value"),
            },
            { label: "All items" },
          ]}
        />

        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                Accounting · Inventory value
              </p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
                All item values
              </h1>
              <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-slate-500 sm:text-base">
                {selectedValuationDate === todayDateKey
                  ? "Current on-hand values"
                  : `Saved values for ${formatValuationDate(selectedValuationDate)}`} sorted from highest to lowest. Search by item number, description, product name, or tag.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">
                <span className="hidden sm:inline">View date</span>
                <select
                  value={selectedValuationDate}
                  onChange={(event) => setSelectedValuationDate(event.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-black normal-case tracking-normal text-slate-950 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100"
                >
                  {valuationDateOptions.map((dateKey) => (
                    <option key={dateKey} value={dateKey}>
                      {dateKey === todayDateKey
                        ? `Today · ${formatValuationDate(dateKey)}`
                        : formatValuationDate(dateKey)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => onPageChange?.("accounting-inventory-value")}
                className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-black text-slate-700 transition hover:bg-slate-50"
              >
                Back to summary
              </button>
            </div>
          </div>

          <label className="relative mt-5 block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              value={inventoryValueItemQuery}
              onChange={(event) => setInventoryValueItemQuery(event.target.value)}
              placeholder="Search item number, description, or tag…"
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm font-semibold text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-100"
            />
          </label>
        </section>

        <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
            <p className="text-sm font-black text-slate-950">
              {numberFormatter.format(filteredValueItems.length)} items
            </p>
            <p className="text-xs font-semibold text-slate-500">
              {formatCurrency(
                filteredValueItems.reduce(
                  (total, item) => total + item.inventoryValue,
                  0,
                ),
              )} total shown
            </p>
          </div>
          <div className="hidden grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-4 border-b border-slate-100 px-4 py-2 text-[10px] font-black uppercase tracking-[0.12em] text-slate-400 sm:grid sm:px-5">
            <span>#</span>
            <span>Item</span>
            <span>On hand</span>
            <span className="text-right">Current value</span>
          </div>
          {filteredValueItems.map((item, index) => (
            <div
              key={`${item.itemNumber}-${index}`}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-4 sm:px-5"
            >
              <span className="w-5 text-xs font-black text-slate-400">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-slate-950">
                  {item.itemNumber} · {item.description || "No description"}
                </p>
                {item.productName ? (
                  <p className="mt-0.5 truncate text-xs font-semibold text-slate-500">
                    {item.productName}
                  </p>
                ) : null}
                <p className="mt-0.5 text-xs font-semibold text-slate-500 sm:hidden">
                  {formatQuantity(item.onHand, item.unit)}
                </p>
              </div>
              <span className="hidden whitespace-nowrap text-xs font-black text-slate-600 sm:inline">
                {formatQuantity(item.onHand, item.unit)}
              </span>
              <span className="whitespace-nowrap text-sm font-black text-indigo-700">
                {formatCurrency(item.inventoryValue)}
              </span>
            </div>
          ))}
          {!filteredValueItems.length ? (
            <p className="px-5 py-8 text-center text-sm font-semibold text-slate-500">
              {selectedValuationDate !== todayDateKey &&
              !selectedValueItems.length
                ? "No item-level breakdown was saved for this date. New daily snapshots will include it."
                : "No priced inventory items match that search."}
            </p>
          ) : null}
        </section>
      </PageContainer>
    );
  }

  if (valueOnly) {
    return (
      <PageContainer>
        <Breadcrumbs
          items={[
            { label: "Accounting", onClick: () => onPageChange?.("accounting") },
            { label: "Inventory value" },
          ]}
        />

        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                Accounting · Inventory
              </p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
                Inventory value
              </h1>
              <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-slate-500 sm:text-base">
                Review the dollar value of on-hand inventory by day. Items without a
                compatible purchase price are listed separately and excluded from the
                total.
              </p>
            </div>
            <div className="shrink-0 rounded-2xl border border-indigo-100 bg-indigo-50/60 px-5 py-4 md:min-w-56 md:text-right">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-indigo-500">
                Today&apos;s total
              </p>
              <p className="mt-1 text-3xl font-black tracking-tight text-indigo-950 sm:text-4xl">
                {formatCurrency(currentInventoryValuation.totalValue)}
              </p>
              <p className="mt-1 text-xs font-semibold text-indigo-700/70">
                {numberFormatter.format(currentInventoryValuation.pricedItemCount)} priced items
              </p>
            </div>
          </div>
        </section>

        <InventoryValueSummary
          selectedValuation={selectedValuation}
          selectedValuationDate={selectedValuationDate}
          todayDateKey={todayDateKey}
          valuationDateOptions={valuationDateOptions}
          onChangeDate={setSelectedValuationDate}
          isTopValueOpen={isTopValueOpen}
          onToggleTopItems={() => setIsTopValueOpen((isOpen) => !isOpen)}
        />
        {isTopValueOpen ? (
          <section className="mt-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-slate-950">
                  Top 20 items by {selectedValuationDate === todayDateKey
                    ? "today's value"
                    : formatValuationDate(selectedValuationDate)}
                </h2>
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  Sorted from the highest dollar value on hand for the selected day.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-black uppercase tracking-[0.12em] text-indigo-500">
                  {topValueItems.length} shown
                </span>
                <button
                  type="button"
                  onClick={() => onPageChange?.("accounting-inventory-value-items")}
                  className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-black text-indigo-700 transition hover:bg-indigo-50"
                >
                  View all
                </button>
              </div>
            </div>
            <div className="mt-4 overflow-hidden rounded-xl border border-indigo-100 bg-white">
              <div className="hidden grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-3 border-b border-slate-100 px-3 py-2 text-[10px] font-black uppercase tracking-[0.12em] text-slate-400 sm:grid sm:px-4">
                <span>#</span>
                <span>Item</span>
                <span>On hand</span>
                <span className="text-right">Value</span>
              </div>
              {topValueItems.map((item, index) => (
                <div
                  key={`${item.itemNumber}-${index}`}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 px-3 py-3 last:border-b-0 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:px-4"
                >
                  <span className="w-5 text-xs font-black text-slate-400">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-950">
                      {item.itemNumber} · {item.description || "No description"}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-500 sm:hidden">
                      {formatQuantity(item.onHand, item.unit)}
                    </p>
                  </div>
                  <span className="hidden whitespace-nowrap text-xs font-black text-slate-600 sm:inline">
                    {formatQuantity(item.onHand, item.unit)}
                  </span>
                  <span className="whitespace-nowrap text-sm font-black text-indigo-700">
                    {formatCurrency(item.inventoryValue)}
                  </span>
                </div>
              ))}
              {!topValueItems.length ? (
                <p className="px-4 py-5 text-sm font-semibold text-slate-500">
                  {selectedValuationDate !== todayDateKey &&
                  !selectedValueItems.length
                    ? "No item-level breakdown was saved for this date. New daily snapshots will include it."
                    : "No priced inventory items are available yet."}
                </p>
              ) : null}
            </div>
          </section>
        ) : null}
        <InventoryValueHistory
          valuationDateOptions={valuationDateOptions}
          todayDateKey={todayDateKey}
          currentInventoryValuation={currentInventoryValuation}
          inventoryValuations={inventoryValuations}
          selectedValuationDate={selectedValuationDate}
          onSelectDate={setSelectedValuationDate}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Documents", onClick: () => onPageChange?.("documents") },
          { label: "Inventory" },
        ]}
      />

      <section className="overflow-hidden rounded-3xl border border-blue-200 bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-col justify-between gap-6 xl:flex-row xl:items-end">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-blue-200">
              <Database className="h-4 w-4" aria-hidden="true" />
              Capital Lumber · Inventory database
            </div>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
              Inventory
            </h1>
            <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-blue-100 sm:text-base">
              Search item numbers and descriptions, review current on-hand quantities, and see YTD usage from the November 1, 2026 inventory report.
            </p>
          </div>
          <div className="hidden grid-cols-2 gap-2 sm:grid sm:grid-cols-4">
            {[
              { icon: Boxes, value: inventoryStats.total, label: "Items" },
              { icon: PackageCheck, value: inventoryStats.inStock, label: "In stock" },
              { icon: Boxes, value: inventoryStats.nonStocked, label: "Non-stocked" },
              { icon: Database, value: inventoryStats.groups, label: "Groups" },
            ].map(({ icon: Icon, value, label }) => (
              <div
                key={label}
                className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur"
              >
                <Icon className="h-4 w-4 text-blue-200" aria-hidden="true" />
                <span className="mt-2 block text-2xl font-black">
                  {numberFormatter.format(value)}
                </span>
                <span className="text-[10px] font-black uppercase tracking-[0.12em] text-blue-200">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setInventoryView("active")}
              className={`rounded-xl px-4 py-2 text-sm font-black transition ${
                inventoryView === "active"
                  ? "bg-white text-slate-950 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Active ({numberFormatter.format(activeInventoryItems.length)})
            </button>
            <button
              type="button"
              onClick={() => setInventoryView("removed")}
              className={`rounded-xl px-4 py-2 text-sm font-black transition ${
                inventoryView === "removed"
                  ? "bg-white text-slate-950 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Removed ({numberFormatter.format(removedInventoryItems.length)})
            </button>
          </div>
          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end sm:gap-3">
            {actionMessage ? (
              <p className="text-sm font-bold text-slate-600 sm:mr-1">{actionMessage}</p>
            ) : null}
            <div className="flex w-full gap-2 sm:w-auto">
              {canManage ? (
                <button
                  type="button"
                  onClick={() => setIsAddingItem(true)}
                  className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500 px-2 text-xs font-black text-white shadow-sm transition hover:bg-red-600 sm:flex-none sm:gap-2 sm:px-4 sm:text-sm"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Add inventory</span>
                </button>
              ) : null}
              {canUpdateInventory ? (
                <button
                  type="button"
                  onClick={() => setIsUpdatingInventory(true)}
                  className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-2 text-xs font-black text-white shadow-sm transition hover:bg-blue-700 sm:flex-none sm:gap-2 sm:px-4 sm:text-sm"
                >
                  <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Update inventory</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search item number, alternate SKU, tag, name, or description…"
            className="h-14 w-full rounded-2xl border border-slate-300 bg-slate-50 pl-12 pr-12 text-base font-bold text-slate-950 outline-none transition placeholder:font-semibold placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200 hover:text-slate-700"
              aria-label="Clear inventory search"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {canManage ? (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setIsBulkTagPanelOpen((current) => !current)}
              aria-expanded={isBulkTagPanelOpen}
              className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-black transition ${
                isBulkTagPanelOpen || selectedItemKeys.size
                  ? "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                  : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-800"
              }`}
            >
              <span>Add tags</span>
              {selectedItemKeys.size ? (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800">
                  {selectedItemKeys.size} selected
                </span>
              ) : null}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  isBulkTagPanelOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
            {isBulkTagPanelOpen ? (
          <div className="mt-2 rounded-2xl border border-blue-100 bg-blue-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={toggleSelectVisibleItems}
                disabled={!visibleItems.length}
                className="inline-flex h-10 items-center rounded-xl border border-blue-200 bg-white px-3 text-xs font-black text-blue-800 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {selectedVisibleCount === visibleItems.length && visibleItems.length
                  ? "Clear visible selection"
                  : "Select visible items"}
              </button>
              <span className="text-xs font-bold text-blue-800">
                {selectedItemKeys.size} item{selectedItemKeys.size === 1 ? "" : "s"} selected
              </span>
            </div>
            <div className="relative mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                value={bulkItemNumbers}
                onChange={(event) => {
                  setBulkItemNumbers(event.target.value);
                  setIsBulkItemDropdownOpen(true);
                }}
                onFocus={() => setIsBulkItemDropdownOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    selectItemsByNumber();
                  }
                }}
                aria-label="Select inventory items by item number"
                placeholder="Type item number(s), comma-separated"
                className="h-11 min-w-0 flex-1 rounded-xl border border-blue-200 bg-white px-3 text-sm font-bold text-slate-900 outline-none placeholder:font-semibold placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              {isBulkItemDropdownOpen && bulkItemSearchTerm ? (
                <div className="absolute left-0 right-0 top-12 z-40 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:right-[12rem]">
                  <div className="max-h-72 overflow-y-auto p-2">
                    {bulkItemSuggestions.length ? (
                      bulkItemSuggestions.map((item) => (
                        <button
                          key={item.itemNumber}
                          type="button"
                          onPointerDown={(event) => {
                            event.preventDefault();
                            chooseBulkItemSuggestion(item);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              chooseBulkItemSuggestion(item);
                            }
                          }}
                          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-blue-50"
                        >
                          <span className="rounded-lg bg-blue-100 px-2 py-1 text-xs font-black tracking-wide text-blue-800">
                            {item.itemNumber}
                          </span>
                          <span className="min-w-0 truncate text-sm font-bold text-slate-800">
                            {item.description || "No description"}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="px-3 py-3 text-sm font-bold text-slate-500">
                        No matching item numbers.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
              <button
                type="button"
                onClick={selectItemsByNumber}
                disabled={!bulkItemNumbers.trim()}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-blue-200 bg-white px-4 text-sm font-black text-blue-800 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Select by item number
              </button>
            </div>
            {selectedInventoryItems.length ? (
              <div className="mt-3 flex flex-wrap gap-2" aria-label="Selected inventory items">
                {selectedInventoryItems.map((item) => (
                  <span
                    key={item.itemNumber}
                    className="inline-flex max-w-full items-center gap-2 rounded-xl border border-blue-200 bg-blue-100 px-2.5 py-1.5 text-xs font-black text-blue-900"
                  >
                    <span className="rounded-md bg-white/80 px-1.5 py-0.5 tracking-wide text-blue-800">
                      {item.itemNumber}
                    </span>
                    <span className="max-w-48 truncate font-bold text-blue-900">
                      {item.description || item.productName || "Selected item"}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSelectedItem(item)}
                      className="rounded-full p-0.5 text-blue-700 transition hover:bg-blue-200 hover:text-blue-950"
                      aria-label={`Remove ${item.itemNumber} from selected items`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            {selectedItemKeys.size ? (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  value={bulkKeywords}
                  onChange={(event) => setBulkKeywords(event.target.value)}
                  aria-label="Add keywords or tags to selected items"
                  placeholder="Add keywords or tags (comma-separated)"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-blue-200 bg-white px-3 text-sm font-bold text-slate-900 outline-none placeholder:font-semibold placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
                <button
                  type="button"
                  onClick={applyBulkKeywords}
                  disabled={isSavingBulkKeywords || !bulkKeywords.trim()}
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-black text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {isSavingBulkKeywords ? "Saving…" : "Apply keywords / tags"}
                </button>
              </div>
            ) : null}
          </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
            Stock status
            <select
              value={stockFilter}
              onChange={(event) => setStockFilter(event.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold normal-case tracking-normal text-slate-800"
            >
              <option value="all">All quantities</option>
              <option value="positive">In stock</option>
              <option value="zero">Zero on hand</option>
              <option value="negative">Negative on hand</option>
              <option value="nonStocked">Non-stocked catalog</option>
            </select>
          </label>
          <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-500 sm:col-span-2">
            Group / section
            <select
              value={groupSection}
              onChange={(event) => setGroupSection(event.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold normal-case tracking-normal text-slate-800"
            >
              <option value="all">All {groups.length} groups</option>
              {groups.map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
            Sort by
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold normal-case tracking-normal text-slate-800"
            >
              <option value="item">Item number</option>
              <option value="rank">Report order</option>
              <option value="description">Description</option>
              <option value="onHand">On hand</option>
              <option value="pending">Pending (highest first)</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-sm font-bold text-slate-600">
            Showing {filteredItems.length ? startIndex + 1 : 0}–
            {Math.min(startIndex + PAGE_SIZE, filteredItems.length)} of{" "}
            <span className="font-black text-slate-950">
              {numberFormatter.format(filteredItems.length)}
            </span>{" "}
            items
          </p>
          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-black text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {visibleItems.length ? (
        <>
          <section className="mt-5 hidden overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse">
                <thead className="bg-slate-50 text-left text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">
                  <tr>
                    <th className="w-20 px-4 py-4">Photo</th>
                    <th className="px-4 py-4">Item #</th>
                    <th className="px-4 py-4">Name / description</th>
                    <th className="px-4 py-4">On hand</th>
                    <th className="px-4 py-4">
                      <span
                        title="Quantity on scheduled or TBD customer deliveries. It drops off when the delivery is completed."
                        className="inline-flex items-center gap-1"
                      >
                        Pending
                        <Info className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </th>
                    <th className="px-4 py-4">Last purchase</th>
                    <th className="px-4 py-4">Total value</th>
                    {canManage ? (
                      <th className="px-4 py-4 text-right">Action</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item, index) => (
                    <InventoryRow
                      key={`${item.itemNumber}-${item.sourcePage}-${index}`}
                      item={item}
                      rank={startIndex + index + 1}
                      canManage={canManage}
                      isRemoved={inventoryView === "removed"}
                      isSelected={selectedItemKeys.has(normalize(item.itemNumber))}
                      onEditItem={setEditingItem}
                      onToggleRemoved={toggleRemovedItem}
                      onToggleSelected={toggleSelectedItem}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-5 grid gap-3 md:hidden">
            {visibleItems.map((item, index) => (
              <InventoryCard
                key={`${item.itemNumber}-${item.sourcePage}-${index}`}
                item={item}
                rank={startIndex + index + 1}
                canManage={canManage}
                isRemoved={inventoryView === "removed"}
                isSelected={selectedItemKeys.has(normalize(item.itemNumber))}
                onEditItem={setEditingItem}
                onToggleRemoved={toggleRemovedItem}
                onToggleSelected={toggleSelectedItem}
              />
            ))}
          </section>

          <nav
            className="mt-5 flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
            aria-label="Inventory pages"
          >
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={safePage === 1}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </button>
            <p className="text-sm font-black text-slate-700">
              Page {safePage} of {pageCount}
            </p>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              disabled={safePage === pageCount}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-black text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </nav>
        </>
      ) : (
        <section className="mt-5 rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-16 text-center">
          <Search className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-black text-slate-950">
            {inventoryView === "removed"
              ? "No removed inventory items"
              : "No inventory items found"}
          </h2>
          <p className="mt-2 text-sm font-semibold text-slate-500">
            {inventoryView === "removed"
              ? "Items removed from active inventory will appear here and can be restored."
              : "Try a different item number, description, or filter."}
          </p>
        </section>
      )}

      <p className="mt-5 text-center text-xs font-semibold text-slate-400">
        Source: Capital Lumber Company inventory report plus Woodgrain, Trex, and TimberTech price books. Non-stocked catalog items do not represent yard quantities.
      </p>

      {isAddingItem ? (
        <AddInventoryItemModal
          groups={groups}
          onClose={() => setIsAddingItem(false)}
          onCreate={createInventoryItem}
        />
      ) : null}

      {editingItem ? (
        <AddInventoryItemModal
          groups={groups}
          existingItem={editingItem}
          existingGuide={editingItem.inventoryGuide}
          onLoadInventoryCountHistory={onLoadInventoryCountHistory}
          onClose={() => setEditingItem(null)}
          onCreate={createInventoryItem}
          onUpdate={updateInventoryItem}
          onSaveLocationGuide={onSaveInventoryItemDetails}
        />
      ) : null}

      {isUpdatingInventory ? (
        <UpdateInventoryModal
          items={activeInventoryItems}
          inventoryCounts={inventoryCounts}
          inventoryItemDetails={inventoryItemDetails}
          onClose={() => setIsUpdatingInventory(false)}
          onSave={onSaveInventoryCount}
        />
      ) : null}

    </PageContainer>
  );
}
