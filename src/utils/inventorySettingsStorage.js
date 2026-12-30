import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";

const STORAGE_KEY = "dispatch-cl-inventory-settings";
const SETTINGS_COLLECTION = "appSettings";
const INVENTORY_SETTINGS_DOC = "inventorySettings";
const INVENTORY_UNITS = new Set(["pcs", "each", "lbs", "ft"]);
const PURCHASE_PRICE_UNITS = new Set(["each", "ft", "lbs", "MBFT", "MSF"]);

function normalizeUnit(value) {
  const unit = String(value || "").trim().toLowerCase();
  return INVENTORY_UNITS.has(unit) ? unit : "pcs";
}

function normalizePurchasePriceUnit(value) {
  const unit = String(value || "").trim();
  return PURCHASE_PRICE_UNITS.has(unit) ? unit : "each";
}

export const defaultInventorySettings = {
  id: INVENTORY_SETTINGS_DOC,
  removedItemNumbers: [],
  customItems: [],
};

function normalizeStringList(value) {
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

function normalizeCustomInventoryItem(item) {
  const itemNumber = String(item?.itemNumber || "").trim();

  if (!itemNumber) return null;

  const parsedOnHand = Number(item?.onHand);
  const parsedLastPurchasePrice = Number(item?.lastPurchasePrice);

  return {
    id: String(item?.id || `custom-${itemNumber}`).trim(),
    itemNumber,
    description: String(item?.description || "").trim(),
    unit: normalizeUnit(item?.unit),
    productName: String(item?.productName || "").trim(),
    brand: String(item?.brand || "").trim(),
    tags: normalizeStringList(item?.tags),
    alternateSkus: normalizeStringList(item?.alternateSkus),
    groupSection: String(item?.groupSection || "Uncategorized").trim(),
    defaultVendor: String(item?.defaultVendor || "").trim(),
    onHand:
      item?.onHand === "" || item?.onHand === null || item?.onHand === undefined
        ? null
        : Number.isFinite(parsedOnHand)
          ? parsedOnHand
          : null,
    lastPurchasePrice:
      item?.lastPurchasePrice === "" ||
      item?.lastPurchasePrice === null ||
      item?.lastPurchasePrice === undefined
        ? null
        : Number.isFinite(parsedLastPurchasePrice) && parsedLastPurchasePrice >= 0
          ? parsedLastPurchasePrice
          : null,
    lastPurchasePriceUnit: normalizePurchasePriceUnit(
      item?.lastPurchasePriceUnit,
    ),
    nonStocked: Boolean(item?.nonStocked),
    imageUrl: String(item?.imageUrl || "").trim(),
    imagePath: String(item?.imagePath || "").trim(),
    sourcePage: "Custom",
    custom: true,
    createdAt: String(item?.createdAt || "").trim(),
    updatedAt: String(item?.updatedAt || "").trim(),
  };
}

export function normalizeInventorySettings(settings) {
  const removedItemNumbers = Array.from(
    new Set(
      (Array.isArray(settings?.removedItemNumbers)
        ? settings.removedItemNumbers
        : []
      )
        .map((itemNumber) => String(itemNumber || "").trim())
        .filter(Boolean),
    ),
  );
  const customItemMap = new Map();

  (Array.isArray(settings?.customItems) ? settings.customItems : []).forEach(
    (item) => {
      const normalizedItem = normalizeCustomInventoryItem(item);
      if (!normalizedItem) return;
      customItemMap.set(normalizedItem.itemNumber.toLowerCase(), normalizedItem);
    },
  );

  return {
    ...defaultInventorySettings,
    ...(settings || {}),
    id: INVENTORY_SETTINGS_DOC,
    removedItemNumbers,
    customItems: Array.from(customItemMap.values()),
  };
}

function getLocalInventorySettings() {
  try {
    const savedSettings = localStorage.getItem(STORAGE_KEY);
    return savedSettings
      ? normalizeInventorySettings(JSON.parse(savedSettings))
      : defaultInventorySettings;
  } catch (error) {
    console.error("Unable to load inventory settings:", error);
    return defaultInventorySettings;
  }
}

function saveLocalInventorySettings(settings) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(normalizeInventorySettings(settings)),
    );
  } catch (error) {
    console.error("Unable to save inventory settings locally:", error);
  }
}

export function subscribeToInventorySettings(onSettings, onError) {
  if (!db) {
    onSettings(getLocalInventorySettings());
    return () => {};
  }

  return onSnapshot(
    doc(db, SETTINGS_COLLECTION, INVENTORY_SETTINGS_DOC),
    (settingsSnapshot) => {
      const settings = normalizeInventorySettings(
        settingsSnapshot.exists() ? settingsSnapshot.data() : {},
      );

      saveLocalInventorySettings(settings);
      onSettings(settings);
    },
    (error) => {
      onSettings(getLocalInventorySettings());
      onError?.(error);
    },
  );
}

export async function saveInventorySettings(settings) {
  const cleanSettings = normalizeInventorySettings({
    ...settings,
    updatedAt: new Date().toISOString(),
  });

  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, INVENTORY_SETTINGS_DOC),
      cleanSettings,
      { merge: true },
    );
  }

  saveLocalInventorySettings(cleanSettings);
  return cleanSettings;
}
