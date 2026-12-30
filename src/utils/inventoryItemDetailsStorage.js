import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref } from "firebase/storage";
import { db, storage } from "./firebase";
import { uploadInventoryLocationPhoto } from "./inventoryImageStorage";

const STORAGE_KEY = "dispatch-cl-inventory-item-details";
const DETAILS_COLLECTION = "inventoryItemDetails";

function cleanText(value) {
  return String(value || "").trim();
}

export function normalizeInventoryItemDetailsKey(value) {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizePhoto(photo) {
  const url = cleanText(photo?.url || photo?.imageUrl);
  const path = cleanText(photo?.path || photo?.imagePath);
  return url || path ? { url, path } : null;
}

export async function resolveInventoryLocationPhotos(photos) {
  const normalizedPhotos = (Array.isArray(photos) ? photos : [])
    .map(normalizePhoto)
    .filter(Boolean)
    .slice(0, 2);

  if (!storage) return normalizedPhotos;

  return Promise.all(
    normalizedPhotos.map(async (photo) => {
      if (!photo.path) return photo;
      try {
        return {
          ...photo,
          url: await getDownloadURL(ref(storage, photo.path)),
        };
      } catch (error) {
        console.warn("Unable to refresh inventory location photo URL:", error);
        return photo;
      }
    }),
  );
}

function normalizeDetails(details) {
  const itemNumber = cleanText(details?.itemNumber);
  const itemKey = normalizeInventoryItemDetailsKey(
    details?.itemKey || itemNumber,
  );
  if (!itemKey || !itemNumber) return null;

  return {
    itemKey,
    itemNumber,
    // Older guide records used locationNote for the physical directions. Keep
    // those records visible as the new description until an admin edits them.
    locationDescription: cleanText(
      details?.locationDescription || details?.locationNote,
    ),
    locationNote: Object.prototype.hasOwnProperty.call(
      details || {},
      "locationDescription",
    )
      ? cleanText(details?.locationNote)
      : "",
    locationPhotos: (Array.isArray(details?.locationPhotos)
      ? details.locationPhotos
      : []
    )
      .map(normalizePhoto)
      .filter(Boolean)
      .slice(0, 2),
    updatedAt: details?.updatedAt?.toDate
      ? details.updatedAt.toDate().toISOString()
      : cleanText(details?.updatedAt),
    updatedById: cleanText(details?.updatedById),
    updatedByName: cleanText(details?.updatedByName),
    updatedByEmail: cleanText(details?.updatedByEmail),
  };
}

function getLocalDetails() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    console.error("Unable to load inventory item details:", error);
    return {};
  }
}

function saveLocalDetails(details) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(details));
  } catch (error) {
    console.error("Unable to save inventory item details:", error);
  }
}

function normalizeDetailsMap(detailsMap) {
  return Object.values(detailsMap || {}).reduce((result, details) => {
    const normalized = normalizeDetails(details);
    if (normalized) result[normalized.itemKey] = normalized;
    return result;
  }, {});
}

export function subscribeToInventoryItemDetails(onDetails, onError) {
  if (!db) {
    onDetails(normalizeDetailsMap(getLocalDetails()));
    return () => {};
  }

  return onSnapshot(
    collection(db, DETAILS_COLLECTION),
    (snapshot) => {
      const details = snapshot.docs.reduce((result, detailsDocument) => {
        const normalized = normalizeDetails({
          ...detailsDocument.data(),
          itemKey: detailsDocument.id,
        });
        if (normalized) result[normalized.itemKey] = normalized;
        return result;
      }, {});

      saveLocalDetails(details);
      onDetails(details);
    },
    onError,
  );
}

export async function saveInventoryItemDetails({
  itemNumber,
  locationDescription,
  locationNote,
  existingPhotos,
  photoFiles,
  currentUser,
}) {
  const cleanItemNumber = cleanText(itemNumber);
  const itemKey = normalizeInventoryItemDetailsKey(cleanItemNumber);
  const updatedById = cleanText(currentUser?.id || currentUser?.uid);
  const updatedByEmail = cleanText(currentUser?.email);
  const updatedByName =
    cleanText(currentUser?.name || currentUser?.displayName) ||
    updatedByEmail ||
    "Team member";

  if (!itemKey || !cleanItemNumber) {
    throw new Error("This inventory item is missing its item number.");
  }
  if (!updatedById || !updatedByEmail) {
    throw new Error("Your employee account could not be identified.");
  }

  const retainedPhotos = (Array.isArray(existingPhotos) ? existingPhotos : [])
    .map(normalizePhoto)
    .filter(Boolean)
    .slice(0, 2);
  const uploadedPhotos = [];

  for (const file of (Array.isArray(photoFiles) ? photoFiles : []).slice(0, 2)) {
    if (!file) continue;
    uploadedPhotos.push(
      await uploadInventoryLocationPhoto({ itemNumber: cleanItemNumber, file }),
    );
  }

  const nextPhotos = [...retainedPhotos, ...uploadedPhotos].slice(0, 2);
  const descriptionValue =
    locationDescription === undefined ? locationNote : locationDescription;
  const detailsToSave = {
    itemKey,
    itemNumber: cleanItemNumber,
    locationDescription: cleanText(descriptionValue).slice(0, 1000),
    locationNote: cleanText(locationNote).slice(0, 1000),
    locationPhotos: nextPhotos,
    updatedById,
    updatedByName,
    updatedByEmail,
  };
  const localDetails = {
    ...detailsToSave,
    updatedAt: new Date().toISOString(),
  };
  const localDetailsMap = {
    ...getLocalDetails(),
    [itemKey]: localDetails,
  };

  if (db) {
    await setDoc(
      doc(db, DETAILS_COLLECTION, itemKey),
      {
        ...detailsToSave,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }

  saveLocalDetails(localDetailsMap);
  return localDetails;
}

export async function deleteInventoryItemDetails(itemNumber) {
  const itemKey = normalizeInventoryItemDetailsKey(itemNumber);
  if (!itemKey) return;

  if (db) {
    await deleteDoc(doc(db, DETAILS_COLLECTION, itemKey));
  }

  const localDetails = getLocalDetails();
  delete localDetails[itemKey];
  saveLocalDetails(localDetails);
}

export async function deleteInventoryLocationPhoto(path) {
  const cleanPath = cleanText(path);
  if (!storage || !cleanPath) return;
  await deleteObject(ref(storage, cleanPath));
}
