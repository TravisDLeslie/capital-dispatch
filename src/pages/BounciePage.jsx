import {
  Box,
  Building2,
  CalendarDays,
  Car,
  CheckCircle2,
  ExternalLink,
  Hash,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import Breadcrumbs from "../components/Breadcrumbs";
import PageContainer from "../components/PageContainer";
import {
  deleteBouncieVehicleSetting,
  isManualFleetSetting,
  saveBouncieVehicleSetting,
  subscribeToBouncieVehicleSettings,
} from "../utils/bouncieVehicleStorage";
import {
  getFirstVehicleValue,
  getVehicleDefaultAppTitle,
  getVehicleDetail,
  getVehicleKey,
  getVehicleName,
  getVehicleYearMakeModel,
  getUniqueVehicleBadgeTexts,
} from "../utils/bouncieVehicleFormatters";
import {
  deleteVehicleAsset,
  uploadVehicleGlbModel,
  uploadVehicleMapBadgeIcon,
} from "../utils/vehicleAssetStorage";

function createEmptyServiceDraft() {
  return {
    id: `service-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    serviceDate: "",
    serviceDescription: "",
    serviceProvider: "",
  };
}

function createEmptyVehicleDraft() {
  return {
    id: "",
    isManual: true,
    equipmentType: "forklift",
    bouncieName: "",
    imei: "",
    nickname: "",
    badge: "",
    year: "",
    make: "",
    model: "",
    vin: "",
    photoDataUrl: "",
    mapBadgeIconFile: null,
    mapBadgeIconName: "",
    mapBadgeIconPath: "",
    mapBadgeIconPreviewDataUrl: "",
    mapBadgeIconDataUrl: "",
    mapBadgeIconUrl: "",
    vehicleModelFile: null,
    vehicleModelName: "",
    vehicleModelPath: "",
    vehicleModelSize: 0,
    vehicleModelUrl: "",
    lastServiceDate: "",
    lastServiceDescription: "",
    lastServiceProvider: "",
    serviceItems: [createEmptyServiceDraft()],
  };
}

function getManualVehicleTitle(vehicleSetting) {
  return (
    vehicleSetting?.nickname ||
    vehicleSetting?.title ||
    [vehicleSetting?.year, vehicleSetting?.make, vehicleSetting?.model]
      .filter(Boolean)
      .join(" ") ||
    "Vehicle"
  );
}

function getManualVehicleYearMakeModel(vehicleSetting) {
  return (
    vehicleSetting?.yearMakeModel ||
    [vehicleSetting?.year, vehicleSetting?.make, vehicleSetting?.model]
      .filter(Boolean)
      .join(" ")
  );
}

function getVehicleServiceItems(vehicleSetting) {
  if (Array.isArray(vehicleSetting?.serviceItems)) {
    const serviceItems = vehicleSetting.serviceItems
      .filter(
        (serviceItem) =>
          serviceItem?.serviceDate ||
          serviceItem?.serviceDescription ||
          serviceItem?.serviceProvider,
      )
      .map((serviceItem, index) => ({
        id: serviceItem.id || `service-${index}`,
        serviceDate: serviceItem.serviceDate || "",
        serviceDescription: serviceItem.serviceDescription || "",
        serviceProvider: serviceItem.serviceProvider || "",
      }));

    if (serviceItems.length > 0) {
      return serviceItems;
    }
  }

  if (
    vehicleSetting?.lastServiceDate ||
    vehicleSetting?.lastServiceDescription ||
    vehicleSetting?.lastServiceProvider
  ) {
    return [
      {
        id: "legacy-last-service",
        serviceDate: vehicleSetting.lastServiceDate || "",
        serviceDescription: vehicleSetting.lastServiceDescription || "",
        serviceProvider: vehicleSetting.lastServiceProvider || "",
      },
    ];
  }

  return [];
}

function sortServiceItems(serviceItems) {
  return [...serviceItems].sort((firstService, secondService) =>
    String(secondService.serviceDate || "").localeCompare(
      String(firstService.serviceDate || ""),
    ),
  );
}

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function createMapBadgeDataUrl(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const size = 256;
        const scale = Math.min(size / image.width, size / image.height, 1);
        const drawWidth = Math.max(1, Math.round(image.width * scale));
        const drawHeight = Math.max(1, Math.round(image.height * scale));

        canvas.width = size;
        canvas.height = size;

        const context = canvas.getContext("2d");
        context.clearRect(0, 0, size, size);
        context.drawImage(
          image,
          Math.round((size - drawWidth) / 2),
          Math.round((size - drawHeight) / 2),
          drawWidth,
          drawHeight,
        );

        resolve(canvas.toDataURL("image/png"));
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to prepare the map badge icon."));
    };
    image.src = objectUrl;
  });
}

async function readApiJson(response, routeName) {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return response.json();
  }

  const responseText = await response.text();

  throw new Error(
    `${routeName} returned ${response.status} instead of JSON. ${
      responseText ? responseText.slice(0, 120) : ""
    }`,
  );
}

export default function BounciePage({ onPageChange }) {
  const bouncieConnectUrl = import.meta.env.DEV
    ? "https://dispatch.capitallumber.co/api/bouncie/auth/start"
    : "/api/bouncie/auth/start";
  const [status, setStatus] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [vehicleSettings, setVehicleSettings] = useState([]);
  const [editingVehicleId, setEditingVehicleId] = useState("");
  const [editingTitle, setEditingTitle] = useState("");
  const [editingBadge, setEditingBadge] = useState("");
  const [savingVehicleId, setSavingVehicleId] = useState("");
  const [vehicleDraft, setVehicleDraft] = useState(createEmptyVehicleDraft());
  const [isVehicleFormOpen, setIsVehicleFormOpen] = useState(false);
  const [deletingVehicleId, setDeletingVehicleId] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const vehicleSettingsById = vehicleSettings.reduce(
    (settingsById, setting) => ({
      ...settingsById,
      [setting.id]: setting,
    }),
    {},
  );
  const connectedVehicleIds = new Set(
    vehicles.map((vehicle, index) => getVehicleKey(vehicle, index)),
  );
  const forkliftSettings = vehicleSettings.filter(
    (vehicleSetting) =>
      isManualFleetSetting(vehicleSetting) &&
      !connectedVehicleIds.has(vehicleSetting.id),
  );
  const vehicleTitles = vehicles.map((vehicle, index) => {
    const vehicleId = getVehicleKey(vehicle, index);
    const savedSetting = vehicleSettingsById[vehicleId];
    const bouncieVehicleName = getVehicleName(vehicle);

    return (
      savedSetting?.title ||
      getVehicleDefaultAppTitle(vehicle) ||
      bouncieVehicleName
    );
  });
  const vehicleBadgeSources = vehicles.map((vehicle, index) => {
    const vehicleId = getVehicleKey(vehicle, index);
    const savedSetting = vehicleSettingsById[vehicleId];

    return savedSetting?.badge || vehicleTitles[index];
  });
  const vehicleBadges = getUniqueVehicleBadgeTexts(vehicleBadgeSources);

  async function loadBouncie() {
    setIsLoading(true);
    setError("");

    try {
      const statusResponse = await fetch("/api/bouncie/status");
      const statusData = await readApiJson(
        statusResponse,
        "Bouncie status route",
      );
      setStatus(statusData);

      if (!statusResponse.ok || !statusData.connected) {
        setError(statusData.error || "Bouncie is not connected yet.");
        setVehicles([]);
        return;
      }

      const vehiclesResponse = await fetch("/api/bouncie/vehicles");
      const vehiclesData = await readApiJson(
        vehiclesResponse,
        "Bouncie vehicles route",
      );

      if (!vehiclesResponse.ok) {
        setError(vehiclesData.error || "Unable to load Bouncie vehicles.");
        setVehicles([]);
        return;
      }

      setVehicles(Array.isArray(vehiclesData.vehicles) ? vehiclesData.vehicles : []);
    } catch (loadError) {
      console.error("Unable to load Bouncie:", loadError);
      setError(
        loadError.message ||
          "Unable to reach the Bouncie API route.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadBouncie();
  }, []);

  useEffect(
    () =>
      subscribeToBouncieVehicleSettings(
        setVehicleSettings,
        (settingsError) => {
          console.error("Unable to sync Bouncie vehicle settings:", settingsError);
          setError(
            "Unable to sync vehicle titles. Publish Firestore rules for Bouncie vehicle settings.",
          );
        },
      ),
    [],
  );

  function startEditingVehicle(vehicle, vehicleId, currentTitle) {
    const savedSetting = vehicleSettingsById[vehicleId];

    setEditingVehicleId(vehicleId);
    setEditingTitle(currentTitle || getVehicleName(vehicle));
    setEditingBadge(savedSetting?.badge || "");
  }

  function cancelEditingVehicle() {
    setEditingVehicleId("");
    setEditingTitle("");
    setEditingBadge("");
  }

  async function handleSaveVehicleTitle(vehicle, vehicleId) {
    const title = editingTitle.trim();

    if (!title) {
      return;
    }

    setSavingVehicleId(vehicleId);

    try {
      const updatedSettings = await saveBouncieVehicleSetting({
        id: vehicleId,
        isManual: false,
        equipmentType: "truck",
        title,
        badge: editingBadge.trim(),
        bouncieName: getVehicleName(vehicle),
        yearMakeModel: getVehicleYearMakeModel(vehicle),
        vin: getFirstVehicleValue(vehicle, ["vin", "vehicle.vin"]),
        imei: getFirstVehicleValue(vehicle, ["imei", "device.imei"]),
      });

      setVehicleSettings(updatedSettings);
      cancelEditingVehicle();
    } catch (saveError) {
      console.error("Unable to save vehicle title:", saveError);
      setError(
        "Unable to save vehicle title. Publish Firestore rules for Bouncie vehicle settings.",
      );
    } finally {
      setSavingVehicleId("");
    }
  }

  function startAddingVehicle() {
    setVehicleDraft(createEmptyVehicleDraft());
    setIsVehicleFormOpen(true);
    setEditingVehicleId("");
  }

  function startEditingVehicleDetails(vehicleSetting) {
    const serviceItems = getVehicleServiceItems(vehicleSetting);

    setVehicleDraft({
      id: vehicleSetting.id || "",
      isManual: vehicleSetting.isManual !== false,
      equipmentType:
        vehicleSetting.equipmentType ||
        (vehicleSetting.isManual === false ? "truck" : "forklift"),
      bouncieName: vehicleSetting.bouncieName || "",
      imei: vehicleSetting.imei || "",
      nickname:
        vehicleSetting.nickname ||
        vehicleSetting.title ||
        vehicleSetting.bouncieName ||
        "",
      badge: vehicleSetting.badge || "",
      year: vehicleSetting.year || "",
      make: vehicleSetting.make || "",
      model: vehicleSetting.model || "",
      vin: vehicleSetting.vin || "",
      photoDataUrl: vehicleSetting.photoDataUrl || "",
      mapBadgeIconFile: null,
      mapBadgeIconName: vehicleSetting.mapBadgeIconName || "",
      mapBadgeIconPath: vehicleSetting.mapBadgeIconPath || "",
      mapBadgeIconPreviewDataUrl: "",
      mapBadgeIconDataUrl: vehicleSetting.mapBadgeIconDataUrl || "",
      mapBadgeIconUrl: vehicleSetting.mapBadgeIconUrl || "",
      vehicleModelFile: null,
      vehicleModelName: vehicleSetting.vehicleModelName || "",
      vehicleModelPath: vehicleSetting.vehicleModelPath || "",
      vehicleModelSize: Number(vehicleSetting.vehicleModelSize) || 0,
      vehicleModelUrl: vehicleSetting.vehicleModelUrl || "",
      lastServiceDate: vehicleSetting.lastServiceDate || "",
      lastServiceDescription: vehicleSetting.lastServiceDescription || "",
      lastServiceProvider: vehicleSetting.lastServiceProvider || "",
      serviceItems:
        serviceItems.length > 0 ? serviceItems : [createEmptyServiceDraft()],
    });
    setIsVehicleFormOpen(true);
    setEditingVehicleId("");
  }

  function startCustomizingConnectedVehicle(vehicle, vehicleId, savedSetting) {
    const year = getFirstVehicleValue(vehicle, [
      "year",
      "modelYear",
      "vehicle.year",
      "vehicle.modelYear",
    ]);
    const make = getFirstVehicleValue(vehicle, [
      "make",
      "vehicleMake",
      "vehicle.make",
    ]);
    const model = getFirstVehicleValue(vehicle, [
      "model",
      "vehicleModel",
      "vehicle.model",
    ]);

    startEditingVehicleDetails({
      ...savedSetting,
      id: vehicleId,
      isManual: false,
      equipmentType: "truck",
      bouncieName: getVehicleName(vehicle),
      imei: getFirstVehicleValue(vehicle, ["imei", "device.imei"]),
      nickname:
        savedSetting?.nickname ||
        savedSetting?.title ||
        getVehicleDefaultAppTitle(vehicle) ||
        getVehicleName(vehicle),
      badge: savedSetting?.badge || "",
      year: savedSetting?.year || year,
      make: savedSetting?.make || make,
      model: savedSetting?.model || model,
      vin:
        savedSetting?.vin ||
        getFirstVehicleValue(vehicle, ["vin", "vehicle.vin"]),
      yearMakeModel:
        savedSetting?.yearMakeModel || getVehicleYearMakeModel(vehicle),
    });
  }

  function updateVehicleDraft(field, value) {
    setVehicleDraft((currentDraft) => ({
      ...currentDraft,
      [field]: value,
    }));
  }

  function updateVehicleServiceItem(serviceItemId, field, value) {
    setVehicleDraft((currentDraft) => ({
      ...currentDraft,
      serviceItems: currentDraft.serviceItems.map((serviceItem) =>
        serviceItem.id === serviceItemId
          ? {
              ...serviceItem,
              [field]: value,
            }
          : serviceItem,
      ),
    }));
  }

  function addVehicleServiceItem() {
    setVehicleDraft((currentDraft) => ({
      ...currentDraft,
      serviceItems: [...currentDraft.serviceItems, createEmptyServiceDraft()],
    }));
  }

  function removeVehicleServiceItem(serviceItemId) {
    setVehicleDraft((currentDraft) => {
      const nextServiceItems = currentDraft.serviceItems.filter(
        (serviceItem) => serviceItem.id !== serviceItemId,
      );

      return {
        ...currentDraft,
        serviceItems:
          nextServiceItems.length > 0
            ? nextServiceItems
            : [createEmptyServiceDraft()],
      };
    });
  }

  async function handleVehiclePhotoChange(file) {
    if (!file) {
      return;
    }

    try {
      const dataUrl = await readImageAsDataUrl(file);
      updateVehicleDraft("photoDataUrl", dataUrl);
    } catch (photoError) {
      console.error("Unable to load vehicle photo:", photoError);
      setError("Unable to load that vehicle photo. Try a different image.");
    }
  }

  async function handleMapBadgeIconChange(file) {
    if (!file) {
      return;
    }

    if (
      file.type !== "image/png" &&
      !String(file.name || "").toLowerCase().endsWith(".png")
    ) {
      setError("Choose a PNG file for the map badge icon.");
      return;
    }

    try {
      const previewDataUrl = await createMapBadgeDataUrl(file);
      setError("");
      setVehicleDraft((currentDraft) => ({
        ...currentDraft,
        mapBadgeIconFile: file,
        mapBadgeIconName: file.name,
        mapBadgeIconPreviewDataUrl: previewDataUrl,
        mapBadgeIconDataUrl: previewDataUrl,
      }));
    } catch (iconError) {
      console.error("Unable to load map badge icon:", iconError);
      setError("Unable to load that map badge icon. Try a different PNG.");
    }
  }

  function handleVehicleModelChange(file) {
    if (!file) {
      return;
    }

    if (!String(file.name || "").toLowerCase().endsWith(".glb")) {
      setError("Choose a .glb file for the 3D vehicle model.");
      return;
    }

    setError("");
    setVehicleDraft((currentDraft) => ({
      ...currentDraft,
      vehicleModelFile: file,
      vehicleModelName: file.name,
      vehicleModelSize: file.size,
    }));
  }

  async function handleSaveVehicleDetails(event) {
    event.preventDefault();

    const nickname = vehicleDraft.nickname.trim();
    const yearMakeModel = [
      vehicleDraft.year,
      vehicleDraft.make,
      vehicleDraft.model,
    ]
      .map((part) => String(part || "").trim())
      .filter(Boolean)
      .join(" ");
    const title = nickname || yearMakeModel;

    if (!title) {
      setError("Add at least a nickname or year/make/model for the vehicle.");
      return;
    }

    const vehicleId =
      vehicleDraft.id ||
      `manual-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const serviceItems = sortServiceItems(
      vehicleDraft.serviceItems
        .map((serviceItem) => ({
          id: serviceItem.id,
          serviceDate: String(serviceItem.serviceDate || "").trim(),
          serviceDescription: String(
            serviceItem.serviceDescription || "",
          ).trim(),
          serviceProvider: String(serviceItem.serviceProvider || "").trim(),
        }))
        .filter(
          (serviceItem) =>
            serviceItem.serviceDate ||
            serviceItem.serviceDescription ||
            serviceItem.serviceProvider,
        ),
    );
    const latestService = serviceItems[0] || {
      serviceDate: "",
      serviceDescription: "",
      serviceProvider: "",
    };

    setSavingVehicleId(vehicleId);
    setError("");

    try {
      const assetWarnings = [];
      let mapBadgeIconAsset = {
        name: vehicleDraft.mapBadgeIconName,
        path: vehicleDraft.mapBadgeIconPath,
        url: vehicleDraft.mapBadgeIconUrl,
      };
      let vehicleModelAsset = {
        name: vehicleDraft.vehicleModelName,
        path: vehicleDraft.vehicleModelPath,
        size: vehicleDraft.vehicleModelSize,
        url: vehicleDraft.vehicleModelUrl,
      };

      if (vehicleDraft.mapBadgeIconFile) {
        try {
          mapBadgeIconAsset = await uploadVehicleMapBadgeIcon({
            vehicleId,
            file: vehicleDraft.mapBadgeIconFile,
          });
        } catch (uploadError) {
          console.warn(
            "Map badge Storage upload failed; saving optimized fallback:",
            uploadError,
          );
          assetWarnings.push(
            "The map badge was saved to the truck record, but its full Storage copy could not be uploaded.",
          );
        }
      }

      if (vehicleDraft.vehicleModelFile) {
        try {
          vehicleModelAsset = await uploadVehicleGlbModel({
            vehicleId,
            file: vehicleDraft.vehicleModelFile,
          });
        } catch (uploadError) {
          console.warn("Vehicle model upload failed:", uploadError);
          assetWarnings.push(
            "The GLB model could not be uploaded. Publish the fleet Storage rules, then try the GLB again.",
          );
        }
      }

      const updatedSettings = await saveBouncieVehicleSetting({
        id: vehicleId,
        isManual: vehicleDraft.isManual !== false,
        equipmentType:
          vehicleDraft.isManual === false ? "truck" : "forklift",
        bouncieName: vehicleDraft.bouncieName || "",
        imei: vehicleDraft.imei || "",
        title,
        nickname,
        badge: vehicleDraft.badge.trim(),
        year: vehicleDraft.year.trim(),
        make: vehicleDraft.make.trim(),
        model: vehicleDraft.model.trim(),
        yearMakeModel,
        vin: vehicleDraft.vin.trim(),
        photoDataUrl: vehicleDraft.photoDataUrl,
        mapBadgeIconName: mapBadgeIconAsset.name || "",
        mapBadgeIconPath: mapBadgeIconAsset.path || "",
        mapBadgeIconUrl: mapBadgeIconAsset.url || "",
        mapBadgeIconDataUrl:
          vehicleDraft.mapBadgeIconDataUrl ||
          vehicleDraft.mapBadgeIconPreviewDataUrl ||
          "",
        vehicleModelName: vehicleModelAsset.name || "",
        vehicleModelPath: vehicleModelAsset.path || "",
        vehicleModelSize: Number(vehicleModelAsset.size) || 0,
        vehicleModelUrl: vehicleModelAsset.url || "",
        serviceItems,
        lastServiceDate: latestService.serviceDate,
        lastServiceDescription: latestService.serviceDescription,
        lastServiceProvider: latestService.serviceProvider,
      });

      setVehicleSettings(updatedSettings);

      if (
        vehicleDraft.mapBadgeIconFile &&
        vehicleDraft.mapBadgeIconPath &&
        vehicleDraft.mapBadgeIconPath !== mapBadgeIconAsset.path
      ) {
        deleteVehicleAsset(vehicleDraft.mapBadgeIconPath).catch((deleteError) =>
          console.warn("Unable to remove replaced map badge icon:", deleteError),
        );
      }

      if (
        vehicleDraft.vehicleModelFile &&
        vehicleDraft.vehicleModelPath &&
        vehicleDraft.vehicleModelPath !== vehicleModelAsset.path
      ) {
        deleteVehicleAsset(vehicleDraft.vehicleModelPath).catch((deleteError) =>
          console.warn("Unable to remove replaced vehicle model:", deleteError),
        );
      }

      setVehicleDraft(createEmptyVehicleDraft());
      setIsVehicleFormOpen(false);
      setError(assetWarnings.join(" "));
    } catch (saveError) {
      console.error("Unable to save vehicle:", saveError);
      setError(
        saveError.message ||
          "Unable to save vehicle. Publish Firebase rules for vehicle assets.",
      );
    } finally {
      setSavingVehicleId("");
    }
  }

  async function handleDeleteVehicle(vehicleSettingId) {
    setDeletingVehicleId(vehicleSettingId);
    setError("");

    try {
      const updatedSettings = await deleteBouncieVehicleSetting(vehicleSettingId);
      setVehicleSettings(updatedSettings);
    } catch (deleteError) {
      console.error("Unable to delete vehicle:", deleteError);
      setError(
        "Unable to delete vehicle. Publish Firestore rules for Bouncie vehicle settings.",
      );
    } finally {
      setDeletingVehicleId("");
    }
  }

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Admin", onClick: () => onPageChange?.("admin") },
          { label: "Vehicles" },
        ]}
      />

      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FC2C38]">
          Admin
        </p>

        <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-900">
          Vehicles
        </h1>

        <p className="mt-2 max-w-3xl text-lg text-slate-500">
          Manage manually entered forklifts and the delivery trucks connected
          through Bouncie.
        </p>
      </div>

      <section className="mt-5 rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#FC2C38]">
              Forklift Fleet
            </p>
            <h2 className="mt-1 text-2xl font-black text-slate-900">
              {forkliftSettings.length}{" "}
              {forkliftSettings.length === 1 ? "Forklift" : "Forklifts"}
            </h2>
            <p className="mt-1 text-sm font-semibold text-slate-500">
              Manually track each forklift's photo, serial number, and service
              history. Forklifts stay separate from delivery truck assignment.
            </p>
          </div>

          <button
            type="button"
            onClick={startAddingVehicle}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FC2C38] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-red-600"
          >
            <Plus className="h-4 w-4" aria-hidden="true" strokeWidth={2.5} />
            Add Forklift
          </button>
        </div>

        {isVehicleFormOpen ? (
          <form
            onSubmit={handleSaveVehicleDetails}
            className="mt-5 rounded-[22px] border border-slate-200 bg-slate-50 p-4 sm:p-5"
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.16em] text-[#FC2C38]">
                  {vehicleDraft.isManual === false
                    ? "Bouncie Truck Details"
                    : "Forklift Details"}
                </p>
                <h3 className="mt-1 text-xl font-black text-slate-900">
                  {vehicleDraft.isManual === false
                    ? "Customize Delivery Truck"
                    : vehicleDraft.id
                      ? "Edit Forklift"
                      : "Add Forklift"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVehicleDraft(createEmptyVehicleDraft());
                  setIsVehicleFormOpen(false);
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 shadow-sm transition hover:bg-slate-100"
                aria-label="Close vehicle form"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid gap-4 lg:grid-cols-[220px_220px_1fr]">
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-3">
                <p className="mb-2 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">
                  {vehicleDraft.isManual === false
                    ? "Truck photo"
                    : "Forklift photo"}
                </p>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                  {vehicleDraft.photoDataUrl ? (
                    <img
                      src={vehicleDraft.photoDataUrl}
                      alt={
                        vehicleDraft.isManual === false
                          ? "Truck preview"
                          : "Forklift preview"
                      }
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon
                      className="h-10 w-10 text-slate-300"
                      aria-hidden="true"
                      strokeWidth={2}
                    />
                  )}
                </div>
                <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(event) =>
                      handleVehiclePhotoChange(event.target.files?.[0])
                    }
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-dashed border-blue-300 bg-blue-50/60 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-700">
                    Map badge icon
                  </p>
                  <span className="rounded-full bg-white px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-blue-700">
                    PNG
                  </span>
                </div>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-blue-100 bg-white p-4">
                  {vehicleDraft.mapBadgeIconPreviewDataUrl ||
                  vehicleDraft.mapBadgeIconUrl ||
                  vehicleDraft.mapBadgeIconDataUrl ? (
                    <img
                      src={
                        vehicleDraft.mapBadgeIconPreviewDataUrl ||
                        vehicleDraft.mapBadgeIconUrl ||
                        vehicleDraft.mapBadgeIconDataUrl
                      }
                      alt="Map badge icon preview"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-blue-300">
                      <ImageIcon
                        className="mx-auto h-9 w-9"
                        aria-hidden="true"
                      />
                      <span className="mt-2 block text-[10px] font-black uppercase tracking-[0.08em]">
                        Map marker
                      </span>
                    </div>
                  )}
                </div>
                <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-3 py-3 text-sm font-black text-blue-800 shadow-sm transition hover:bg-blue-50">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {vehicleDraft.mapBadgeIconUrl ||
                  vehicleDraft.mapBadgeIconPreviewDataUrl ||
                  vehicleDraft.mapBadgeIconDataUrl
                    ? "Replace Icon"
                    : "Upload Icon"}
                  <input
                    type="file"
                    accept="image/png,.png"
                    className="sr-only"
                    onChange={(event) =>
                      handleMapBadgeIconChange(event.target.files?.[0])
                    }
                  />
                </label>
                <p className="mt-2 truncate text-center text-[10px] font-bold text-slate-500">
                  {vehicleDraft.mapBadgeIconName ||
                    "Transparent PNG recommended"}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                    {vehicleDraft.isManual === false
                      ? "Truck Name"
                      : "Forklift Name"}
                  </span>
                  <input
                    type="text"
                    value={vehicleDraft.nickname}
                    onChange={(event) =>
                      updateVehicleDraft("nickname", event.target.value)
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                    placeholder="Yard Forklift 1"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                    {vehicleDraft.isManual === false
                      ? "Map Badge"
                      : "Equipment Badge"}
                  </span>
                  <input
                    type="text"
                    value={vehicleDraft.badge}
                    onChange={(event) =>
                      updateVehicleDraft("badge", event.target.value)
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                    placeholder="FL1"
                    maxLength={8}
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                    Year
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={vehicleDraft.year}
                    onChange={(event) =>
                      updateVehicleDraft("year", event.target.value)
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                    placeholder="2021"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                    Make
                  </span>
                  <input
                    type="text"
                    value={vehicleDraft.make}
                    onChange={(event) =>
                      updateVehicleDraft("make", event.target.value)
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                    placeholder="Ram"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                    Model
                  </span>
                  <input
                    type="text"
                    value={vehicleDraft.model}
                    onChange={(event) =>
                      updateVehicleDraft("model", event.target.value)
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                    placeholder="5500"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                    Serial / VIN
                  </span>
                  <input
                    type="text"
                    value={vehicleDraft.vin}
                    onChange={(event) =>
                      updateVehicleDraft("vin", event.target.value)
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                    placeholder="Forklift serial number"
                  />
                </label>

              </div>
            </div>

            <section className="mt-5 rounded-[22px] border border-violet-200 bg-violet-50/60 p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-sm">
                    <Box className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-black uppercase tracking-[0.14em] text-violet-800">
                        3D vehicle model
                      </p>
                      <span className="rounded-full bg-white px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-violet-700">
                        GLB
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-black text-slate-900">
                      {vehicleDraft.vehicleModelName || "No 3D model uploaded"}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-500">
                      Stored with this truck for the interactive vehicle view.
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {vehicleDraft.vehicleModelUrl &&
                  !vehicleDraft.vehicleModelFile ? (
                    <a
                      href={vehicleDraft.vehicleModelUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-4 text-sm font-black text-violet-800 shadow-sm transition hover:bg-violet-50"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      Open Model
                    </a>
                  ) : null}
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 text-sm font-black text-white shadow-sm transition hover:bg-violet-800">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {vehicleDraft.vehicleModelName
                      ? "Replace GLB"
                      : "Upload GLB"}
                    <input
                      type="file"
                      accept=".glb,model/gltf-binary"
                      className="sr-only"
                      onChange={(event) =>
                        handleVehicleModelChange(event.target.files?.[0])
                      }
                    />
                  </label>
                </div>
              </div>
            </section>

            <section className="mt-5 rounded-[22px] border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-[#FC2C38]">
                    Service History
                  </p>
                  <h4 className="mt-1 text-lg font-black text-slate-950">
                    Service Items
                  </h4>
                </div>

                <button
                  type="button"
                  onClick={addVehicleServiceItem}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Service
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {vehicleDraft.serviceItems.map((serviceItem, serviceIndex) => (
                  <div
                    key={serviceItem.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="text-sm font-black text-slate-950">
                        Service {serviceIndex + 1}
                      </p>

                      <button
                        type="button"
                        onClick={() => removeVehicleServiceItem(serviceItem.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-black text-[#FC2C38] shadow-sm transition hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                      <label className="block">
                        <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                          Service Date
                        </span>
                        <input
                          type="date"
                          value={serviceItem.serviceDate}
                          onChange={(event) =>
                            updateVehicleServiceItem(
                              serviceItem.id,
                              "serviceDate",
                              event.target.value,
                            )
                          }
                          className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                          Service For
                        </span>
                        <input
                          type="text"
                          value={serviceItem.serviceDescription}
                          onChange={(event) =>
                            updateVehicleServiceItem(
                              serviceItem.id,
                              "serviceDescription",
                              event.target.value,
                            )
                          }
                          className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                          placeholder="Oil, brakes, DOT..."
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                          Service Location
                        </span>
                        <input
                          type="text"
                          value={serviceItem.serviceProvider}
                          onChange={(event) =>
                            updateVehicleServiceItem(
                              serviceItem.id,
                              "serviceProvider",
                              event.target.value,
                            )
                          }
                          className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                          placeholder="Shop or mechanic"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setVehicleDraft(createEmptyVehicleDraft());
                  setIsVehicleFormOpen(false);
                }}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(savingVehicleId)}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-black text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {savingVehicleId
                  ? "Uploading & Saving…"
                  : vehicleDraft.isManual === false
                    ? "Save Truck"
                    : "Save Forklift"}
              </button>
            </div>
          </form>
        ) : null}

        <div className="mt-5 grid gap-4 xl:grid-cols-2">
          {forkliftSettings.length > 0 ? (
            forkliftSettings.map((vehicleSetting) => {
              const vehicleTitle = getManualVehicleTitle(vehicleSetting);
              const yearMakeModel =
                getManualVehicleYearMakeModel(vehicleSetting);
              const serviceItems = sortServiceItems(
                getVehicleServiceItems(vehicleSetting),
              );
              const latestService = serviceItems[0];
              const isDeletingVehicle = deletingVehicleId === vehicleSetting.id;

              return (
                <article
                  key={vehicleSetting.id}
                  className="rounded-[22px] border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-4 sm:flex-row">
                    <div className="h-36 w-full overflow-hidden rounded-2xl bg-slate-100 sm:h-auto sm:w-44">
                      {vehicleSetting.photoDataUrl ? (
                        <img
                          src={vehicleSetting.photoDataUrl}
                          alt={vehicleTitle}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <Car className="h-12 w-12" aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-2xl font-black text-slate-950">
                              {vehicleTitle}
                            </h3>
                            {vehicleSetting.badge ? (
                              <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-[#FC2C38]">
                                {vehicleSetting.badge}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-base font-extrabold text-slate-600">
                            {yearMakeModel || "Year make model not entered"}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {vehicleSetting.mapBadgeIconUrl ||
                            vehicleSetting.mapBadgeIconDataUrl ? (
                              <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-blue-800">
                                <img
                                  src={
                                    vehicleSetting.mapBadgeIconUrl ||
                                    vehicleSetting.mapBadgeIconDataUrl
                                  }
                                  alt=""
                                  className="h-5 w-5 rounded-md bg-white object-contain p-0.5"
                                />
                                Map icon
                              </span>
                            ) : null}
                            {vehicleSetting.vehicleModelUrl ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-violet-800">
                                <Box className="h-3.5 w-3.5" aria-hidden="true" />
                                3D model
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              startEditingVehicleDetails(vehicleSetting)
                            }
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50"
                            aria-label={`Edit ${vehicleTitle}`}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVehicle(vehicleSetting.id)}
                            disabled={isDeletingVehicle}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-white text-[#FC2C38] shadow-sm transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                            aria-label={`Delete ${vehicleTitle}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-2 sm:grid-cols-2">
                        <div className="rounded-2xl bg-slate-50 px-3 py-3">
                          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                            <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                            Serial / VIN
                          </p>
                          <p className="mt-1 break-words text-sm font-black text-slate-800">
                            {vehicleSetting.vin || "Not entered"}
                          </p>
                        </div>
                        <div className="rounded-2xl bg-slate-50 px-3 py-3 sm:col-span-2">
                          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                            <CalendarDays
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Last Service
                          </p>
                          <p className="mt-1 text-sm font-black text-slate-800">
                            {latestService?.serviceDate || "Not entered"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                            Service History
                          </p>
                          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-slate-500">
                            {serviceItems.length}{" "}
                            {serviceItems.length === 1 ? "item" : "items"}
                          </span>
                        </div>

                        {serviceItems.length > 0 ? (
                          <div className="mt-3 space-y-2">
                            {serviceItems.map((serviceItem) => (
                              <div
                                key={serviceItem.id}
                                className="rounded-xl bg-white px-3 py-3"
                              >
                                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                                  <p className="text-sm font-black text-slate-950">
                                    {serviceItem.serviceDescription ||
                                      "Service"}
                                  </p>
                                  <p className="text-xs font-black uppercase tracking-[0.1em] text-[#FC2C38]">
                                    {serviceItem.serviceDate || "No date"}
                                  </p>
                                </div>
                                <p className="mt-1 flex items-center gap-2 text-sm font-bold text-slate-500">
                                  <Building2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  {serviceItem.serviceProvider ||
                                    "Service location not entered"}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-3 text-sm font-bold text-slate-500">
                            No service history entered yet.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center xl:col-span-2">
              <Car
                aria-hidden="true"
                className="mx-auto h-10 w-10 text-slate-400"
                strokeWidth={2.2}
              />
              <p className="mt-3 text-base font-black text-slate-900">
                No forklifts added yet
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                Add a forklift to track its serial number, photo, and service
                history.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-500">
              Connection
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-black text-slate-900">
                {status?.connected ? "Bouncie Connected" : "Optional Bouncie"}
              </h2>
              {status?.connected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-emerald-700">
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-3.5 w-3.5"
                    strokeWidth={2.6}
                  />
                  Live
                </span>
              ) : null}
            </div>
            <p className="mt-2 max-w-2xl text-sm font-semibold text-slate-500">
              {status?.connected
                ? status?.tokenSource === "redis"
                  ? "Fleet data is loading from Bouncie. Tokens are saved in Redis so deploys will not reset the connection."
                  : "Fleet data is loading from Bouncie using Vercel environment tokens. Reconnect after Redis token storage is configured."
                : "Manual vehicles work now. Connect Bouncie later if you want live location and device data."}
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              href={bouncieConnectUrl}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#FC2C38] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-red-600"
            >
              <ExternalLink
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={2.5}
              />
              Connect Bouncie
            </a>
            <button
              type="button"
              onClick={loadBouncie}
              disabled={isLoading}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-black text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`}
                strokeWidth={2.5}
              />
              Refresh
            </button>
          </div>
        </div>

        {error ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
            {error}
          </div>
        ) : null}

        {!status?.canPersistTokens ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
            Connect Redis to this Vercel project so Bouncie tokens can be saved
            across deploys.
          </div>
        ) : status?.needsAccessToken ? (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-600">
            Click Connect Bouncie. After the redirect, tokens will be saved to
            Redis automatically.
          </div>
        ) : status?.connected && !status?.hasRefreshToken ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
            Refresh token is missing. Reconnect Bouncie so the app can save a
            fresh access and refresh token pair.
          </div>
        ) : null}
      </section>

      <section className="mt-5 rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
              Bouncie Vehicles
            </p>
            <h2 className="mt-1 text-2xl font-black text-slate-900">
              {vehicles.length} {vehicles.length === 1 ? "Vehicle" : "Vehicles"}
            </h2>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {vehicles.length > 0 ? (
            vehicles.map((vehicle, index) => {
              const vehicleId = getVehicleKey(vehicle, index);
              const savedSetting = vehicleSettingsById[vehicleId];
              const bouncieVehicleName = getVehicleName(vehicle);
              const vehicleName = vehicleTitles[index];
              const yearMakeModel = getVehicleYearMakeModel(vehicle);
              const vehicleDetail = getVehicleDetail(vehicle);
              const isEditingVehicle = editingVehicleId === vehicleId;
              const isSavingVehicle = savingVehicleId === vehicleId;
              const savedVehicleImage =
                savedSetting?.photoDataUrl ||
                savedSetting?.mapBadgeIconUrl ||
                savedSetting?.mapBadgeIconDataUrl ||
                "";
              const isSavedTruckPhoto = Boolean(savedSetting?.photoDataUrl);

              return (
                <div
                  key={vehicleId}
                  className="rounded-[22px] border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start gap-4">
                    <span className="relative flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-red-100 bg-[#FFF0F2] text-lg font-black text-[#FC2C38] shadow-sm">
                      {savedVehicleImage ? (
                        <img
                          src={savedVehicleImage}
                          alt={`${vehicleName} saved truck`}
                          className={`h-full w-full ${
                            isSavedTruckPhoto
                              ? "object-cover"
                              : "bg-white object-contain"
                          }`}
                        />
                      ) : (
                        vehicleBadges[index]
                      )}
                      {savedVehicleImage ? (
                        <span
                          className="absolute bottom-1.5 right-1.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 shadow-sm"
                          aria-label="Truck image saved"
                          title="Truck image saved"
                        />
                      ) : null}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          {isEditingVehicle ? (
                            <div className="flex flex-col gap-2">
                              <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
                                <label className="block">
                                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-400">
                                    Vehicle Name
                                  </span>
                                  <input
                                    type="text"
                                    value={editingTitle}
                                    onChange={(event) =>
                                      setEditingTitle(event.target.value)
                                    }
                                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                                    placeholder="Truck 12"
                                  />
                                </label>
                                <label className="block">
                                  <span className="mb-1 block text-xs font-black uppercase tracking-[0.12em] text-slate-400">
                                    Map Badge
                                  </span>
                                  <input
                                    type="text"
                                    value={editingBadge}
                                    onChange={(event) =>
                                      setEditingBadge(event.target.value)
                                    }
                                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-black text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                                    maxLength={5}
                                    placeholder="R45"
                                  />
                                </label>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSaveVehicleTitle(vehicle, vehicleId)
                                  }
                                  disabled={isSavingVehicle || !editingTitle.trim()}
                                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FC2C38] px-4 text-sm font-black text-white shadow-sm transition hover:bg-red-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                                >
                                  <Save
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                    strokeWidth={2.5}
                                  />
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditingVehicle}
                                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                                  aria-label="Cancel title edit"
                                >
                                  <X
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                    strokeWidth={2.5}
                                  />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex min-w-0 items-start gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xl font-black text-slate-950">
                                  {vehicleName}
                                </p>
                                {savedSetting?.title ? (
                                  <p className="mt-0.5 truncate text-xs font-bold uppercase tracking-[0.12em] text-slate-400">
                                    Bouncie: {bouncieVehicleName}
                                  </p>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  startEditingVehicle(
                                    vehicle,
                                    vehicleId,
                                    savedSetting?.title,
                                  )
                                }
                                className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-[#FC2C38] hover:text-[#FC2C38]"
                                aria-label={`Edit ${vehicleName} title`}
                              >
                                <Pencil
                                  aria-hidden="true"
                                  className="h-4 w-4"
                                  strokeWidth={2.4}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startCustomizingConnectedVehicle(
                                    vehicle,
                                    vehicleId,
                                    savedSetting,
                                  )
                                }
                                className="inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-black text-blue-800 shadow-sm transition hover:bg-blue-100"
                              >
                                <ImageIcon
                                  aria-hidden="true"
                                  className="h-4 w-4"
                                  strokeWidth={2.4}
                                />
                                Map icon & 3D
                              </button>
                            </div>
                          )}
                          <p className="mt-1 text-base font-extrabold text-slate-700">
                            {yearMakeModel || "Year make model unavailable"}
                          </p>
                        </div>
                        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-emerald-700">
                          <ShieldCheck
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                            strokeWidth={2.5}
                          />
                          Active
                        </span>
                      </div>

                      <div className="mt-4 grid gap-2 sm:grid-cols-2">
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3">
                          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                            <Hash
                              aria-hidden="true"
                              className="h-3.5 w-3.5"
                              strokeWidth={2.4}
                            />
                            IDs
                          </p>
                          <p className="mt-1 break-words text-sm font-bold text-slate-700">
                            {vehicleDetail || "No VIN, IMEI, or plate listed"}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3">
                          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                            <Car
                              aria-hidden="true"
                              className="h-3.5 w-3.5"
                              strokeWidth={2.4}
                            />
                            Source
                          </p>
                          <p className="mt-1 text-sm font-bold text-slate-700">
                            Bouncie vehicle profile
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center xl:col-span-2">
              <Car
                aria-hidden="true"
                className="mx-auto h-10 w-10 text-slate-400"
                strokeWidth={2.2}
              />
              <p className="mt-3 text-base font-black text-slate-900">
                No vehicles loaded yet
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                Connect Bouncie and refresh this page.
              </p>
            </div>
          )}
        </div>
      </section>
    </PageContainer>
  );
}
