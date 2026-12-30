import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db } from "./firebase";

const STORAGE_KEY = "dispatch-cl-inventory-valuations";
const VALUATIONS_COLLECTION = "inventoryValuations";

function cleanText(value) {
  return String(value || "").trim();
}

function toIsoString(value) {
  if (value?.toDate) return value.toDate().toISOString();
  const parsed = new Date(value || 0);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : "";
}

function normalizeValuationItem(item) {
  const itemNumber = cleanText(item?.itemNumber);
  const value = Number(item?.value ?? item?.inventoryValue);
  const onHand = Number(item?.onHand);

  if (!itemNumber || !Number.isFinite(value) || !Number.isFinite(onHand)) {
    return null;
  }

  return {
    itemNumber,
    description: cleanText(item?.description),
    productName: cleanText(item?.productName),
    onHand,
    unit: cleanText(item?.unit),
    value,
  };
}

function normalizeValuation(item) {
  const date = cleanText(item?.date);
  const totalValue = Number(item?.totalValue);
  const itemCount = Number(item?.itemCount);
  const pricedItemCount = Number(item?.pricedItemCount);
  const unpricedItemCount = Number(item?.unpricedItemCount);
  const items = Array.isArray(item?.items)
    ? item.items.map(normalizeValuationItem).filter(Boolean)
    : [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(totalValue)) {
    return null;
  }

  return {
    date,
    totalValue,
    itemCount: Number.isFinite(itemCount) ? itemCount : 0,
    pricedItemCount: Number.isFinite(pricedItemCount) ? pricedItemCount : 0,
    unpricedItemCount: Number.isFinite(unpricedItemCount) ? unpricedItemCount : 0,
    capturedAt: toIsoString(item?.capturedAt),
    capturedById: cleanText(item?.capturedById),
    capturedByName: cleanText(item?.capturedByName),
    capturedByEmail: cleanText(item?.capturedByEmail),
    items,
  };
}

function getLocalValuations() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    console.error("Unable to load inventory valuations:", error);
    return {};
  }
}

function saveLocalValuations(valuations) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(valuations));
  } catch (error) {
    console.error("Unable to save inventory valuations locally:", error);
  }
}

export function subscribeToInventoryValuations(onValuations, onError) {
  if (!db) {
    onValuations(getLocalValuations());
    return () => {};
  }

  return onSnapshot(
    collection(db, VALUATIONS_COLLECTION),
    (snapshot) => {
      const valuations = snapshot.docs.reduce((result, valuationDocument) => {
        const normalized = normalizeValuation({
          ...valuationDocument.data(),
          date: valuationDocument.id,
        });
        if (normalized) result[normalized.date] = normalized;
        return result;
      }, {});
      saveLocalValuations(valuations);
      onValuations(valuations);
    },
    onError,
  );
}

export async function saveInventoryValuation({
  date,
  totalValue,
  itemCount,
  pricedItemCount,
  unpricedItemCount,
  items = /** @type {Array<Record<string, any>>} */ ([]),
  currentUser,
}) {
  const cleanDate = cleanText(date);
  const capturedById = cleanText(currentUser?.id || currentUser?.uid);
  const capturedByName =
    cleanText(currentUser?.name || currentUser?.displayName) ||
    cleanText(currentUser?.email) ||
    "Team member";
  const capturedByEmail = cleanText(currentUser?.email);
  const parsedTotalValue = Number(totalValue);
  const cleanItems = Array.isArray(items)
    ? items.map(normalizeValuationItem).filter(Boolean)
    : [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error("Inventory valuation date is invalid.");
  }
  if (!Number.isFinite(parsedTotalValue) || parsedTotalValue < 0) {
    throw new Error("Inventory valuation total is invalid.");
  }
  if (!capturedById || !capturedByEmail) {
    throw new Error("Your employee account could not be identified.");
  }

  const cleanValuation = {
    date: cleanDate,
    totalValue: parsedTotalValue,
    itemCount: Number(itemCount) || 0,
    pricedItemCount: Number(pricedItemCount) || 0,
    unpricedItemCount: Number(unpricedItemCount) || 0,
    capturedById,
    capturedByName,
    capturedByEmail,
    items: cleanItems,
  };

  if (db) {
    await setDoc(
      doc(db, VALUATIONS_COLLECTION, cleanDate),
      { ...cleanValuation, capturedAt: serverTimestamp() },
      { merge: true },
    );
  }

  const localValuations = getLocalValuations();
  const localValuation = {
    ...cleanValuation,
    capturedAt: new Date().toISOString(),
  };
  saveLocalValuations({ ...localValuations, [cleanDate]: localValuation });
  return localValuation;
}
