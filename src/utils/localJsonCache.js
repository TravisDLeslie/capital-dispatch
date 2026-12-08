const INLINE_IMAGE_PATTERN = /^data:image\//i;
const LARGE_RECORD_CACHE_KEYS = [
  "dispatch-cl-check-ins",
  "dispatch-cl-deliveries",
  "dispatch-cl-supplier-runs",
];

function cacheReplacer(_key, value) {
  if (
    typeof value === "string" &&
    INLINE_IMAGE_PATTERN.test(value.trim())
  ) {
    // Firestore and Firebase Storage remain the source of truth. Avoid copying
    // multi-megabyte Base64 photos into localStorage as a second copy.
    return "";
  }

  return value;
}

function serializeCacheValue(value, stripInlineImages) {
  return JSON.stringify(
    value,
    stripInlineImages ? cacheReplacer : undefined,
  );
}

function isQuotaError(error) {
  return (
    error?.name === "QuotaExceededError" ||
    error?.code === 22 ||
    String(error?.message || "").toLowerCase().includes("quota")
  );
}

function compactLargeRecordCaches(currentKey) {
  LARGE_RECORD_CACHE_KEYS.forEach((cacheKey) => {
    if (cacheKey === currentKey) {
      return;
    }

    try {
      const cachedValue = localStorage.getItem(cacheKey);

      if (!cachedValue) {
        return;
      }

      localStorage.setItem(
        cacheKey,
        JSON.stringify(JSON.parse(cachedValue), cacheReplacer),
      );
    } catch {
      // These are only online Firestore snapshots. If an old cache cannot be
      // parsed or compacted, remove it so current records can still be saved.
      localStorage.removeItem(cacheKey);
    }
  });
}

export function writeLocalJsonCache(
  key,
  value,
  { stripInlineImages = false, recoverFromQuota = false } = {},
) {
  const serializedValue = serializeCacheValue(value, stripInlineImages);

  try {
    localStorage.setItem(key, serializedValue);
    return true;
  } catch (error) {
    if (!isQuotaError(error) || !recoverFromQuota) {
      console.error(`Unable to save local cache ${key}:`, error);
      return false;
    }
  }

  try {
    localStorage.removeItem(key);
    compactLargeRecordCaches(key);
    localStorage.setItem(key, serializedValue);
    return true;
  } catch (retryError) {
    console.warn(
      `Unable to refresh local cache ${key}; live Firebase data will continue to be used:`,
      retryError,
    );
    return false;
  }
}
