import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";
import { db, storage } from "./firebase";

const LOCAL_LOCATIONS_KEY = "capital-yard-map-locations";
const LOCAL_SETTINGS_KEY = "capital-yard-map-settings";

export function normalizeYardLocationItems(items) {
  const uniqueItems = new Map();

  (Array.isArray(items) ? items : []).forEach((item) => {
    const itemNumber = String(item?.itemNumber || "").trim();
    if (!itemNumber) return;

    const key = itemNumber.toLowerCase();
    uniqueItems.set(key, {
      itemNumber,
      description: String(item?.description || "").trim(),
      groupSection: String(item?.groupSection || "").trim(),
    });
  });

  return [...uniqueItems.values()];
}

function readLocalValue(key, fallback) {
  try {
    const parsedValue = JSON.parse(localStorage.getItem(key) || "null");
    return parsedValue ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocalValue(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new CustomEvent(`yard-map:${key}`, { detail: value }));
}

function normalizeSnapshotDocument(snapshotDocument) {
  const data = snapshotDocument.data();
  return {
    id: snapshotDocument.id,
    ...data,
    items: normalizeYardLocationItems(data.items),
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() || data.createdAt || "",
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() || data.updatedAt || "",
  };
}

export function subscribeToYardLocations(onData, onError) {
  if (!db) {
    const emitLocalData = () => onData(readLocalValue(LOCAL_LOCATIONS_KEY, []));
    emitLocalData();
    window.addEventListener(`yard-map:${LOCAL_LOCATIONS_KEY}`, emitLocalData);
    return () =>
      window.removeEventListener(`yard-map:${LOCAL_LOCATIONS_KEY}`, emitLocalData);
  }

  return onSnapshot(
    collection(db, "yardLocations"),
    (snapshot) => {
      const locations = snapshot.docs
        .map(normalizeSnapshotDocument)
        .sort((firstLocation, secondLocation) =>
          String(firstLocation.name || "").localeCompare(
            String(secondLocation.name || ""),
          ),
        );
      onData(locations);
    },
    onError,
  );
}

export function subscribeToYardMapSettings(onData, onError) {
  const defaultSettings = {
    north: 43.63395,
    south: 43.63145,
    west: -116.2282,
    east: -116.2243,
    calibrationVersion: 2,
    calibrationPoints: [],
  };

  if (!db) {
    const emitLocalData = () =>
      onData({ ...defaultSettings, ...readLocalValue(LOCAL_SETTINGS_KEY, {}) });
    emitLocalData();
    window.addEventListener(`yard-map:${LOCAL_SETTINGS_KEY}`, emitLocalData);
    return () =>
      window.removeEventListener(`yard-map:${LOCAL_SETTINGS_KEY}`, emitLocalData);
  }

  return onSnapshot(
    doc(db, "appSettings", "yardMap"),
    (snapshot) => onData({ ...defaultSettings, ...(snapshot.data() || {}) }),
    onError,
  );
}

export async function createYardLocation(location) {
  const payload = {
    name: location.name || "New yard location",
    category: location.category || "Material",
    notes: location.notes || "",
    x: Number(location.x) || 0,
    y: Number(location.y) || 0,
    width: Math.max(0, Number(location.width) || 0),
    height: Math.max(0, Number(location.height) || 0),
    shape: location.shape || (location.width && location.height ? "rectangle" : "pin"),
    photoUrl: location.photoUrl || "",
    photoPath: location.photoPath || "",
    items: normalizeYardLocationItems(location.items),
  };

  if (!db) {
    const locations = readLocalValue(LOCAL_LOCATIONS_KEY, []);
    const localLocation = {
      id: `yard-${Date.now()}`,
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    writeLocalValue(LOCAL_LOCATIONS_KEY, [...locations, localLocation]);
    return localLocation;
  }

  const locationReference = await addDoc(collection(db, "yardLocations"), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { id: locationReference.id, ...payload };
}

export async function updateYardLocation(locationId, updates) {
  if (!db) {
    const locations = readLocalValue(LOCAL_LOCATIONS_KEY, []);
    writeLocalValue(
      LOCAL_LOCATIONS_KEY,
      locations.map((location) =>
        location.id === locationId
          ? { ...location, ...updates, updatedAt: new Date().toISOString() }
          : location,
      ),
    );
    return;
  }

  await updateDoc(doc(db, "yardLocations", locationId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function removeYardLocation(location) {
  if (!db) {
    const locations = readLocalValue(LOCAL_LOCATIONS_KEY, []);
    writeLocalValue(
      LOCAL_LOCATIONS_KEY,
      locations.filter((candidate) => candidate.id !== location.id),
    );
    return;
  }

  if (storage && location.photoPath) {
    await deleteObject(ref(storage, location.photoPath)).catch(() => {});
  }
  await deleteDoc(doc(db, "yardLocations", location.id));
}

export async function saveYardMapSettings(settings) {
  if (!db) {
    writeLocalValue(LOCAL_SETTINGS_KEY, settings);
    return;
  }

  await setDoc(
    doc(db, "appSettings", "yardMap"),
    { ...settings, updatedAt: serverTimestamp() },
    { merge: true },
  );
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function uploadYardLocationPhoto(locationId, file) {
  if (!storage) {
    return { url: await readFileAsDataUrl(file), path: "" };
  }

  const safeName = String(file.name || "yard-location.jpg")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const photoPath = `yardLocations/${locationId}/${Date.now()}-${safeName}`;
  const photoReference = ref(storage, photoPath);
  await uploadBytes(photoReference, file, {
    contentType: file.type || "image/jpeg",
  });

  return {
    url: await getDownloadURL(photoReference),
    path: photoPath,
  };
}
