import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { db } from "./firebase";

const STORAGE_KEY = "dispatch-cl-bouncie-vehicle-settings";
const VEHICLE_SETTINGS_COLLECTION = "bouncieVehicleSettings";

export function isManualFleetSetting(vehicleSetting) {
  const vehicleSettingId = String(vehicleSetting?.id || "");

  return (
    vehicleSetting?.isManual === true ||
    vehicleSetting?.equipmentType === "forklift" ||
    vehicleSettingId.startsWith("manual-")
  );
}

function getLocalVehicleSettings() {
  try {
    const savedSettings = localStorage.getItem(STORAGE_KEY);

    if (!savedSettings) {
      return [];
    }

    const parsedSettings = JSON.parse(savedSettings);

    return Array.isArray(parsedSettings) ? parsedSettings : [];
  } catch (error) {
    console.error("Unable to load Bouncie vehicle settings:", error);
    return [];
  }
}

function saveLocalVehicleSettings(vehicleSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(vehicleSettings));

    return true;
  } catch (error) {
    console.error("Unable to save Bouncie vehicle settings:", error);
    return false;
  }
}

function sortVehicleSettings(vehicleSettings) {
  return [...vehicleSettings].sort((firstSetting, secondSetting) =>
    String(firstSetting.title || "").localeCompare(
      String(secondSetting.title || ""),
    ),
  );
}

export function subscribeToBouncieVehicleSettings(onSettings, onError) {
  if (!db) {
    onSettings(getLocalVehicleSettings());
    return () => {};
  }

  const vehicleSettingsQuery = query(
    collection(db, VEHICLE_SETTINGS_COLLECTION),
    orderBy("title", "asc"),
  );

  return onSnapshot(
    vehicleSettingsQuery,
    (vehicleSettingsSnapshot) => {
      const vehicleSettings = vehicleSettingsSnapshot.docs.map(
        (vehicleSettingsDoc) => ({
          id: vehicleSettingsDoc.id,
          ...vehicleSettingsDoc.data(),
        }),
      );
      const sortedSettings = sortVehicleSettings(vehicleSettings);

      saveLocalVehicleSettings(sortedSettings);
      onSettings(sortedSettings);
    },
    onError,
  );
}

export async function saveBouncieVehicleSetting(vehicleSetting) {
  const currentSettings = getLocalVehicleSettings();
  const existingSetting =
    currentSettings.find(
      (savedSetting) => savedSetting.id === vehicleSetting.id,
    ) || {};
  const updatedAt = new Date().toISOString();
  const setting = {
    ...existingSetting,
    ...vehicleSetting,
    title: String(
      vehicleSetting.title ?? existingSetting.title ?? "",
    ).trim(),
    badge: String(
      vehicleSetting.badge ?? existingSetting.badge ?? "",
    ).trim(),
    updatedAt,
  };
  const updatedSettings = sortVehicleSettings([
    setting,
    ...currentSettings.filter(
      (savedSetting) => savedSetting.id !== setting.id,
    ),
  ]);

  if (db) {
    await setDoc(doc(db, VEHICLE_SETTINGS_COLLECTION, setting.id), setting, {
      merge: true,
    });
  }

  saveLocalVehicleSettings(updatedSettings);

  return updatedSettings;
}

export async function deleteBouncieVehicleSetting(vehicleSettingId) {
  const currentSettings = getLocalVehicleSettings();
  const updatedSettings = sortVehicleSettings(
    currentSettings.filter(
      (savedSetting) => savedSetting.id !== vehicleSettingId,
    ),
  );

  if (db) {
    await deleteDoc(doc(db, VEHICLE_SETTINGS_COLLECTION, vehicleSettingId));
  }

  saveLocalVehicleSettings(updatedSettings);

  return updatedSettings;
}
