import { getDownloadURL, ref, uploadBytes } from "firebase/storage";

import { storage } from "./firebase";
import { compressImageFile } from "./photoStorage";

function safePathSegment(value) {
  return String(value || "inventory-item")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export async function uploadInventoryImage({ itemNumber, file }) {
  if (!storage) {
    throw new Error("Firebase Storage is not configured.");
  }
  if (!file?.type?.startsWith("image/")) {
    throw new Error("Choose a JPG, PNG, WEBP, or other image file.");
  }

  const { blob } = await compressImageFile(file, {
    maxWidth: 1600,
    quality: 0.82,
  });
  const safeItemNumber = safePathSegment(itemNumber);
  const originalName = safePathSegment(file.name || "product-photo");
  const fileName = `${Date.now()}-${originalName}.jpg`;
  const path = `inventory/${safeItemNumber}/${fileName}`;
  const imageRef = ref(storage, path);

  await uploadBytes(imageRef, blob, { contentType: "image/jpeg" });

  return {
    imageUrl: await getDownloadURL(imageRef),
    imagePath: path,
  };
}

export async function uploadInventoryLocationPhoto({ itemNumber, file }) {
  if (!storage) {
    throw new Error("Firebase Storage is not configured.");
  }
  if (!file?.type?.startsWith("image/")) {
    throw new Error("Choose a JPG, PNG, WEBP, or other image file.");
  }

  const { blob } = await compressImageFile(file, {
    maxWidth: 1800,
    quality: 0.82,
  });
  const safeItemNumber = safePathSegment(itemNumber);
  const originalName = safePathSegment(file.name || "location-photo");
  const fileName = `${Date.now()}-${originalName}.jpg`;
  const path = `inventory/${safeItemNumber}/location/${fileName}`;
  const imageRef = ref(storage, path);

  await uploadBytes(imageRef, blob, { contentType: "image/jpeg" });

  return {
    imageUrl: await getDownloadURL(imageRef),
    imagePath: path,
  };
}
