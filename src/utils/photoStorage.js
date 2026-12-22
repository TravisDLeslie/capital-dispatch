import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";
import { firebaseStorageBucket, storage } from "./firebase";

export function getDeliveryPhotoUploadError(error) {
  const code = String(error?.code || "").toLowerCase();

  if (code.includes("storage/unauthorized")) {
    return "Firebase Storage denied this photo. Confirm the delivery is assigned to the driver, or ask an administrator to deploy the latest delivery-photo Storage rules.";
  }

  if (code.includes("storage/unauthenticated")) {
    return "Your login expired. Refresh the app, sign in again, and retry the photo.";
  }

  if (code.includes("storage/quota-exceeded")) {
    return "Delivery-photo storage is full. An administrator needs to check Firebase Storage billing or quota.";
  }

  if (code.includes("storage/retry-limit-exceeded")) {
    return "The photo upload timed out. Check the connection and retry the photo.";
  }

  if (code === "permission-denied" || code.includes("firestore/permission-denied")) {
    return "The photo uploaded, but Firebase would not attach it to this completed delivery. Ask an administrator to check the delivery record permissions.";
  }

  if (code.includes("storage/canceled")) {
    return "The photo upload was canceled. Choose the photo again when you are ready.";
  }

  return `Unable to save that delivery photo${code ? ` (${code})` : ""}. Check the connection and try again.`;
}

export function getReceivingPhotoUploadError(error) {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();

  if (code.includes("storage/unauthorized")) {
    return "Firebase Storage denied this receiving photo. Refresh the app and try again; if it continues, an administrator needs to publish the latest receiving-photo Storage rules.";
  }

  if (code.includes("storage/unauthenticated")) {
    return "Your login expired. Refresh the app, sign in again, and retry the photo.";
  }

  if (code.includes("storage/quota-exceeded")) {
    return "Receiving-photo storage is full. An administrator needs to check Firebase Storage billing or quota.";
  }

  if (code.includes("storage/retry-limit-exceeded")) {
    return "The photo upload timed out. Check the connection and retry the photo.";
  }

  if (code.includes("storage/canceled")) {
    return "The photo upload was canceled. Choose the photo again when you are ready.";
  }

  if (
    code.includes("photo/decode-failed") ||
    message.includes("decode") ||
    message.includes("image format")
  ) {
    return "This phone photo format could not be prepared. Take a new photo in the app or choose a JPG, PNG, or WebP image.";
  }

  if (message.includes("firebase storage is not configured")) {
    return "Firebase Storage is unavailable in this app build. Refresh the app and try again.";
  }

  return `Unable to save that receiving photo${code ? ` (${code})` : ""}. Check the connection and try again.`;
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => resolve(image);
    image.onerror = () => {
      const error = new Error(
        "The browser could not decode this image format.",
      );
      error.code = "photo/decode-failed";
      reject(error);
    };
    image.src = dataUrl;
  });
}

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }

        reject(new Error("Unable to prepare photo for upload."));
      },
      "image/jpeg",
      quality,
    );
  });
}

function safeFileName(value) {
  return String(value || "pickup-photo")
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function safePathSegment(value, label) {
  const text = String(value || "").trim();

  if (!text || text === "[object Object]") {
    throw new Error(`Missing ${label} for photo upload.`);
  }

  return text
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function isHeicPhoto(file) {
  const type = String(file?.type || "").toLowerCase();
  const name = String(file?.name || "").toLowerCase();

  return (
    type.includes("heic") ||
    type.includes("heif") ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

async function prepareBrowserImage(file) {
  if (!isHeicPhoto(file)) {
    return file;
  }

  try {
    const heicModule = await import("heic2any");
    const convertHeic = heicModule.default || heicModule;
    const converted = await convertHeic({
      blob: file,
      toType: "image/jpeg",
      quality: 0.9,
    });
    const imageBlob = Array.isArray(converted) ? converted[0] : converted;

    if (!(imageBlob instanceof Blob) || imageBlob.size <= 0) {
      throw new Error("The HEIC converter returned an empty image.");
    }

    return imageBlob;
  } catch (cause) {
    const error = new Error(
      "The browser could not convert this HEIC photo.",
      { cause },
    );
    error.code = "photo/decode-failed";
    throw error;
  }
}

export async function compressImageFile(file, options = {}) {
  if (!(file instanceof Blob) || file.size <= 0) {
    const error = new Error("The selected photo is empty or unavailable.");
    error.code = "photo/invalid-file";
    throw error;
  }

  const preparedFile = await prepareBrowserImage(file);
  const objectUrl = URL.createObjectURL(preparedFile);
  let image;

  try {
    image = await loadImage(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  const maxWidth = options.maxWidth || 1200;
  const scale = Math.min(maxWidth / image.width, 1);
  const width = Math.round(image.width * scale);
  const height = Math.round(image.height * scale);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  canvas.width = width;
  canvas.height = height;
  context.drawImage(image, 0, 0, width, height);

  const blob = await canvasToBlob(canvas, options.quality || 0.72);

  return {
    blob,
    width,
    height,
  };
}

export async function uploadReceivingPhoto({
  materialId,
  category = "location",
  file,
}) {
  if (!storage) {
    throw new Error("Firebase Storage is not configured.");
  }

  const capturedAt = new Date().toISOString();
  const safeMaterialId = safePathSegment(materialId, "receiving material ID");
  const safeCategory = safePathSegment(category, "receiving photo category");
  const { blob, width, height } = await compressImageFile(file, {
    maxWidth: 1920,
    quality: 0.8,
  });
  const fileName = `${Date.now()}-${safeFileName(file.name || category)}.jpg`;
  const path = `receiving/${safeMaterialId}/${safeCategory}/${fileName}`;
  const photoRef = ref(storage, path);

  await uploadBytes(photoRef, blob, {
    contentType: "image/jpeg",
  });

  const url = await getDownloadURL(photoRef);

  return {
    url,
    path,
    // Keep dataUrl for compatibility with existing receiving-photo views, but
    // point it at Storage instead of embedding a large Base64 copy in the
    // Firestore check-in document.
    dataUrl: url,
    previewUrl: url,
    name: file.name || fileName,
    type: "image/jpeg",
    size: blob.size,
    width,
    height,
    capturedAt,
  };
}

export function compactReceivingPhoto(photo) {
  if (!photo) {
    return null;
  }

  if (typeof photo === "string") {
    const url = photo.trim();

    return url
      ? {
          url,
          dataUrl: url,
          previewUrl: url,
        }
      : null;
  }

  const storageUrl = String(photo.url || "").trim();
  const existingDataUrl = String(photo.dataUrl || "").trim();
  const remoteUrl =
    storageUrl || (/^https?:\/\//i.test(existingDataUrl) ? existingDataUrl : "");

  if (!remoteUrl) {
    return photo;
  }

  return {
    ...photo,
    url: remoteUrl,
    dataUrl: remoteUrl,
    previewUrl: remoteUrl,
  };
}

export function compactDeliveryPhoto(photo) {
  if (!photo) {
    return null;
  }

  if (typeof photo === "string") {
    const url = photo.trim();

    return url
      ? {
          url,
          dataUrl: url,
          previewUrl: url,
        }
      : null;
  }

  const storageUrl = String(photo.url || "").trim();
  const existingDataUrl = String(photo.dataUrl || "").trim();
  const existingPreviewUrl = String(photo.previewUrl || "").trim();
  const remoteUrl =
    storageUrl ||
    (/^https?:\/\//i.test(existingDataUrl) ? existingDataUrl : "") ||
    (/^https?:\/\//i.test(existingPreviewUrl) ? existingPreviewUrl : "");

  if (!remoteUrl) {
    return photo;
  }

  return {
    ...photo,
    url: remoteUrl,
    dataUrl: remoteUrl,
    previewUrl: remoteUrl,
  };
}

export function compactDeliveryProofPhotoFields(delivery) {
  const updates = {};
  const fieldPairs = [
    ["deliveryPhoto", "deliveryPhotos"],
    ["hardwarePhoto", "hardwarePhotos"],
    ["tarpPhoto", "tarpPhotos"],
  ];

  fieldPairs.forEach(([photoField, photosField]) => {
    const photos = Array.isArray(delivery?.[photosField])
      ? delivery[photosField].map(compactDeliveryPhoto).filter(Boolean)
      : [];
    const primaryPhoto = compactDeliveryPhoto(delivery?.[photoField]);
    const primaryPhotoUrl = primaryPhoto?.url || primaryPhoto?.dataUrl || "";
    const hasPrimaryPhoto =
      primaryPhotoUrl &&
      photos.some(
        (photo) => (photo?.url || photo?.dataUrl || "") === primaryPhotoUrl,
      );
    const compactedPhotos =
      primaryPhoto && !hasPrimaryPhoto ? [primaryPhoto, ...photos] : photos;

    updates[photoField] = primaryPhoto || compactedPhotos.at(-1) || null;
    updates[photosField] = compactedPhotos;
  });

  return updates;
}

export async function uploadDeliveryProofPhoto({
  deliveryId,
  category = "material",
  file,
}) {
  if (!storage) {
    throw new Error("Firebase Storage is not configured.");
  }

  const capturedAt = new Date().toISOString();
  const safeDeliveryId = safePathSegment(deliveryId, "delivery ID");
  const safeCategory = safePathSegment(category, "delivery photo category");
  const { blob, width, height } = await compressImageFile(file, {
    maxWidth: 1600,
    quality: 0.8,
  });
  const fileName = `${Date.now()}-${safeFileName(file.name || category)}.jpg`;
  const path = `deliveries/${safeDeliveryId}/proof-photos/${safeCategory}/${fileName}`;
  const photoRef = ref(storage, path);

  await uploadBytes(photoRef, blob, {
    contentType: "image/jpeg",
  });

  const url = await getDownloadURL(photoRef);

  return {
    url,
    path,
    dataUrl: url,
    // Keep the Firestore record small. The uploaded Storage URL is sufficient
    // for both the thumbnail and full-size view; embedding a Base64 preview for
    // every proof photo can push a delivery document over Firestore's limit.
    previewUrl: url,
    name: file.name || fileName,
    type: "image/jpeg",
    size: blob.size,
    width,
    height,
    capturedAt,
  };
}

export async function uploadTwilioDeliveryPhoto({ file }) {
  if (!storage) {
    throw new Error("Firebase Storage is not configured.");
  }
  if (!String(file?.type || "").startsWith("image/")) {
    throw new Error("Choose an image file for the all-deliveries photo.");
  }

  const uploadedAt = new Date().toISOString();
  const { blob, width, height } = await compressImageFile(file, {
    maxWidth: 1400,
    quality: 0.76,
  });

  if (blob.size > 2_000_000) {
    throw new Error(
      "That photo is still too large after compression. Choose an image under 2 MB for reliable MMS delivery.",
    );
  }

  const fileName = `${Date.now()}-${safeFileName(file.name || "all-deliveries")}.jpg`;
  const path = `twilio/delivery-complete/${fileName}`;
  const photoRef = ref(storage, path);

  await uploadBytes(photoRef, blob, {
    contentType: "image/jpeg",
  });

  const url = await getDownloadURL(photoRef);

  return {
    url,
    path,
    name: file.name || fileName,
    type: "image/jpeg",
    size: blob.size,
    width,
    height,
    uploadedAt,
  };
}

export async function deleteTwilioDeliveryPhoto(path) {
  if (!storage || !path) return;

  try {
    await deleteObject(ref(storage, path));
  } catch (error) {
    if (String(error?.code || "").toLowerCase() !== "storage/object-not-found") {
      throw error;
    }
  }
}

export async function uploadSupplierRunPickupPhoto({
  supplierRunId,
  itemId,
  file,
}) {
  if (!storage) {
    throw new Error("Firebase Storage is not configured.");
  }

  const capturedAt = new Date().toISOString();
  const safeSupplierRunId = safePathSegment(
    supplierRunId,
    "South PO ID",
  );
  const safeItemId = safePathSegment(itemId, "item ID");
  const { blob, width, height } = await compressImageFile(file);
  const fileName = `${Date.now()}-${safeFileName(file.name || "pickup")}.jpg`;
  const path = `supplierRuns/${safeSupplierRunId}/items/${safeItemId}/${fileName}`;
  const photoRef = ref(storage, path);

  try {
    await uploadBytes(photoRef, blob, {
      contentType: "image/jpeg",
    });
  } catch (error) {
    error.message = `${
      error.message || "Upload failed"
    } Bucket: ${firebaseStorageBucket || "missing"} Path: ${path} Blob: ${
      blob.type || "unknown"
    }/${blob.size || 0}`;
    throw error;
  }

  const url = await getDownloadURL(photoRef);

  return {
    url,
    path,
    name: file.name || fileName,
    type: "image/jpeg",
    size: blob.size,
    width,
    height,
    capturedAt,
  };
}
