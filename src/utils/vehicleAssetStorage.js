import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";
import { auth, firebaseStorageBucket, storage } from "./firebase";

const MAX_MAP_BADGE_ICON_SIZE = 5 * 1024 * 1024;
const MAX_VEHICLE_MODEL_SIZE = 30 * 1024 * 1024;

function safePathSegment(value, label) {
  const text = String(value || "").trim();

  if (!text || text === "[object Object]") {
    throw new Error(`Missing ${label} for vehicle asset upload.`);
  }

  return text
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function safeFileName(value, fallbackName) {
  return String(value || fallbackName)
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function createUniquePrefix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isPngFile(file) {
  return (
    file?.type === "image/png" ||
    String(file?.name || "").toLowerCase().endsWith(".png")
  );
}

function isGlbFile(file) {
  return String(file?.name || "").toLowerCase().endsWith(".glb");
}

async function uploadVehicleAsset({
  vehicleId,
  file,
  folder,
  fallbackName,
  contentType,
}) {
  if (!storage) {
    throw new Error("Firebase Storage is not configured.");
  }

  const safeVehicleId = safePathSegment(vehicleId, "vehicle ID");
  const uniquePrefix = createUniquePrefix();
  const fileName = safeFileName(file.name, fallbackName);
  const path = `fleet/${safeVehicleId}/${folder}/${uniquePrefix}-${fileName}`;
  const assetRef = ref(storage, path);
  const uploadedAt = new Date().toISOString();

  try {
    await uploadBytes(assetRef, file, {
      contentType,
      customMetadata: {
        vehicleId: safeVehicleId,
        originalName: String(file.name || fileName).slice(0, 200),
      },
    });
  } catch (error) {
    error.message = `${
      error.message || "Vehicle asset upload failed"
    } Bucket: ${firebaseStorageBucket || "missing"} Path: ${path}`;
    throw error;
  }

  const currentUser = auth?.currentUser;

  return {
    name: file.name || fileName,
    path,
    size: file.size,
    type: contentType,
    uploadedAt,
    uploadedById: currentUser?.uid || "",
    uploadedByName:
      currentUser?.displayName || currentUser?.email || "Fleet admin",
    url: await getDownloadURL(assetRef),
  };
}

export async function uploadVehicleMapBadgeIcon({ vehicleId, file }) {
  if (!file) {
    throw new Error("Choose a PNG map badge icon to upload.");
  }

  if (!isPngFile(file)) {
    throw new Error("The map badge icon must be a PNG file.");
  }

  if (file.size > MAX_MAP_BADGE_ICON_SIZE) {
    throw new Error("The map badge icon must be smaller than 5 MB.");
  }

  return uploadVehicleAsset({
    vehicleId,
    file,
    folder: "map-badge",
    fallbackName: "map-badge.png",
    contentType: "image/png",
  });
}

export async function uploadVehicleGlbModel({ vehicleId, file }) {
  if (!file) {
    throw new Error("Choose a GLB vehicle model to upload.");
  }

  if (!isGlbFile(file)) {
    throw new Error("The 3D vehicle model must be a .glb file.");
  }

  if (file.size > MAX_VEHICLE_MODEL_SIZE) {
    throw new Error("The 3D vehicle model must be smaller than 30 MB.");
  }

  return uploadVehicleAsset({
    vehicleId,
    file,
    folder: "models",
    fallbackName: "vehicle.glb",
    contentType: "model/gltf-binary",
  });
}

export async function deleteVehicleAsset(path) {
  const normalizedPath = String(path || "").trim();

  if (!storage || !normalizedPath) {
    return;
  }

  try {
    await deleteObject(ref(storage, normalizedPath));
  } catch (error) {
    if (String(error?.code || "").includes("storage/object-not-found")) {
      return;
    }

    throw error;
  }
}
