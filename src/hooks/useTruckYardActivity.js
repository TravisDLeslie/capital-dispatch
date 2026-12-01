import { useEffect, useMemo, useState } from "react";
import {
  getFirstVehicleValue,
  getVehicleCoordinates,
  getVehicleDefaultAppTitle,
  getVehicleKey,
  getVehicleLocationAddress,
  getVehicleName,
  getVehicleYearMakeModel,
} from "../utils/bouncieVehicleFormatters";
import { subscribeToBouncieVehicleSettings } from "../utils/bouncieVehicleStorage";
import {
  buildTruckYardActivityMessage,
  findAssignedDeliveryForTruck,
  findLatestCompletedDeliveryForTruck,
  findLatestYardDeparture,
  findLatestYardReturn,
  getLocalDayKey,
  getLocalDayWindow,
  getTruckOperationalState,
  isInsideCapitalLumberYard,
  normalizeTruckIdentifier,
} from "../utils/truckYardActivity";

const DEFAULT_REFRESH_INTERVAL_MS = 60000;

async function readApiJson(response, routeName) {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) return response.json();

  const responseText = await response.text();
  throw new Error(
    `${routeName} returned ${response.status} instead of JSON. ${responseText.slice(0, 120)}`,
  );
}

function normalizeVehicleIdentifier(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function findVehicleSetting(vehicle, vehicleId, vehicleSettings) {
  const vehicleVin = normalizeVehicleIdentifier(
    getFirstVehicleValue(vehicle, ["vin", "vehicle.vin"]),
  );
  const vehicleImei = normalizeVehicleIdentifier(
    getFirstVehicleValue(vehicle, ["imei", "device.imei"]),
  );
  const vehicleName = normalizeVehicleIdentifier(getVehicleName(vehicle));

  return (
    vehicleSettings.find((setting) => setting.id === vehicleId) ||
    vehicleSettings.find((setting) => {
      const settingVin = normalizeVehicleIdentifier(setting.vin);
      const settingImei = normalizeVehicleIdentifier(setting.imei);
      const settingName = normalizeVehicleIdentifier(
        setting.bouncieName || setting.nickname || setting.title,
      );

      return (
        (vehicleVin && settingVin === vehicleVin) ||
        (vehicleImei && settingImei === vehicleImei) ||
        (vehicleName && settingName === vehicleName)
      );
    }) ||
    null
  );
}

function normalizeCoordinates(vehicle) {
  const coordinates = getVehicleCoordinates(vehicle);
  const latitude = Number(coordinates?.latitude);
  const longitude = Number(coordinates?.longitude);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }

  return { latitude, longitude };
}

function getVehicleImei(vehicle) {
  return getFirstVehicleValue(vehicle, ["imei", "device.imei", "stats.imei"]);
}

function getVehicleMotion(vehicle) {
  const speed = Number(
    getFirstVehicleValue(vehicle, [
      "stats.speed",
      "stats.location.speed",
      "speed",
      "currentSpeed",
      "location.speed",
    ]),
  );
  const engineValue = getFirstVehicleValue(vehicle, [
    "stats.isRunning",
    "stats.engineRunning",
    "stats.ignition",
    "isRunning",
    "engineRunning",
    "ignition",
  ]).toLowerCase();

  return {
    engineRunning: ["true", "on", "running", "1"].includes(engineValue),
    isMoving: Number.isFinite(speed) && speed > 1,
    speed: Number.isFinite(speed) ? Math.max(0, speed) : 0,
  };
}

export default function useTruckYardActivity({
  deliveries = [],
  providedVehicleSettings,
  providedVehicles,
  refreshIntervalMs = DEFAULT_REFRESH_INTERVAL_MS,
} = {}) {
  const [internalVehicles, setInternalVehicles] = useState([]);
  const [internalVehicleSettings, setInternalVehicleSettings] = useState([]);
  const [yardTripsByVehicleId, setYardTripsByVehicleId] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [isLoading, setIsLoading] = useState(providedVehicles == null);
  const [error, setError] = useState("");

  const vehicles = providedVehicles ?? internalVehicles;
  const vehicleSettings = providedVehicleSettings ?? internalVehicleSettings;
  const activityDayKey = getLocalDayKey();

  useEffect(() => {
    if (providedVehicleSettings != null) return undefined;

    return subscribeToBouncieVehicleSettings(
      setInternalVehicleSettings,
      (settingsError) => {
        console.error("Unable to sync Bouncie vehicle settings:", settingsError);
      },
    );
  }, [providedVehicleSettings]);

  useEffect(() => {
    if (providedVehicles != null) return undefined;

    let isMounted = true;

    async function loadVehicles() {
      try {
        const [statusResponse, vehiclesResponse] = await Promise.all([
          fetch("/api/bouncie/status"),
          fetch("/api/bouncie/vehicles"),
        ]);
        const statusData = await readApiJson(
          statusResponse,
          "Bouncie status route",
        );
        const vehiclesData = await readApiJson(
          vehiclesResponse,
          "Bouncie vehicles route",
        );

        if (!statusResponse.ok || !statusData.connected) {
          throw new Error(statusData.error || "Bouncie is not connected.");
        }
        if (!vehiclesResponse.ok) {
          throw new Error(vehiclesData.error || "Unable to load truck locations.");
        }

        if (isMounted) {
          setInternalVehicles(
            Array.isArray(vehiclesData.vehicles) ? vehiclesData.vehicles : [],
          );
          setError("");
        }
      } catch (loadError) {
        console.error("Unable to load truck yard activity:", loadError);
        if (isMounted) setError(loadError.message || "Unable to load truck activity.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadVehicles();
    const refreshTimer = window.setInterval(loadVehicles, refreshIntervalMs);

    return () => {
      isMounted = false;
      window.clearInterval(refreshTimer);
    };
  }, [providedVehicles, refreshIntervalMs]);

  useEffect(() => {
    const refreshTimer = window.setInterval(
      () => setRefreshTick((currentTick) => currentTick + 1),
      refreshIntervalMs,
    );

    return () => window.clearInterval(refreshTimer);
  }, [refreshIntervalMs]);

  const vehicleSignature = useMemo(
    () =>
      vehicles
        .map((vehicle, index) => `${getVehicleKey(vehicle, index)}:${getVehicleImei(vehicle)}`)
        .join("|"),
    [vehicles],
  );

  useEffect(() => {
    if (vehicles.length === 0) {
      setYardTripsByVehicleId({});
      return undefined;
    }

    const abortController = new AbortController();
    const dayWindow = getLocalDayWindow();
    const dayKey = getLocalDayKey();

    async function loadDepartures() {
      const yardTripEntries = await Promise.all(
        vehicles.map(async (vehicle, index) => {
          const vehicleId = getVehicleKey(vehicle, index);
          const imei = getVehicleImei(vehicle);

          if (!imei) {
            return [vehicleId, { dayKey, departure: null, yardReturn: null }];
          }

          try {
            const searchParams = new URLSearchParams({
              imei,
              "starts-after": dayWindow.startsAfter,
              "ends-before": dayWindow.endsBefore,
            });
            const response = await fetch(
              `/api/bouncie/trips?${searchParams.toString()}`,
              { signal: abortController.signal },
            );
            const data = await readApiJson(response, "Bouncie trips route");

            if (!response.ok) {
              return [
                vehicleId,
                { dayKey, departure: null, yardReturn: null },
              ];
            }

            const trips = Array.isArray(data.trips) ? data.trips : [];

            return [
              vehicleId,
              {
                dayKey,
                departure: findLatestYardDeparture(trips),
                yardReturn: findLatestYardReturn(trips),
              },
            ];
          } catch (loadError) {
            if (loadError.name !== "AbortError") {
              console.error("Unable to load a truck's yard departure:", loadError);
            }
            return [vehicleId, { dayKey, departure: null, yardReturn: null }];
          }
        }),
      );

      if (!abortController.signal.aborted) {
        setYardTripsByVehicleId(Object.fromEntries(yardTripEntries));
      }
    }

    loadDepartures();

    return () => abortController.abort();
  }, [refreshTick, vehicleSignature, vehicles]);

  const activities = useMemo(
    () =>
      vehicles.map((vehicle, index) => {
        const id = getVehicleKey(vehicle, index);
        const setting = findVehicleSetting(vehicle, id, vehicleSettings);
        const bouncieName = getVehicleName(vehicle);
        const title =
          setting?.nickname ||
          bouncieName ||
          setting?.title ||
          getVehicleDefaultAppTitle(vehicle) ||
          "Bouncie Vehicle";
        const alias = setting?.title || getVehicleDefaultAppTitle(vehicle) || "";
        const coordinates = normalizeCoordinates(vehicle);
        const identifiers = [
          id,
          title,
          alias,
          setting?.id,
          setting?.badge,
          setting?.bouncieName,
          setting?.nickname,
          setting?.title,
          getVehicleYearMakeModel(vehicle),
          getFirstVehicleValue(vehicle, ["vin", "vehicle.vin"]),
        ]
          .map(normalizeTruckIdentifier)
          .filter(Boolean);
        const yardTrips = yardTripsByVehicleId[id] || {};
        const hasCurrentDayTrips = yardTrips.dayKey === activityDayKey;
        const departure = hasCurrentDayTrips
          ? yardTrips.departure || null
          : null;
        const yardReturn = hasCurrentDayTrips
          ? yardTrips.yardReturn || null
          : null;
        const atYard = coordinates
          ? isInsideCapitalLumberYard(coordinates)
          : null;
        const motion = getVehicleMotion(vehicle);
        const activity = {
          alias: alias !== title ? alias : "",
          assignedDelivery: findAssignedDeliveryForTruck(
            deliveries,
            identifiers,
            activityDayKey,
          ),
          atYard,
          coordinates,
          departedAt: departure?.startTime || "",
          engineRunning: motion.engineRunning,
          id,
          isMoving: motion.isMoving,
          latestCompletedDelivery: findLatestCompletedDeliveryForTruck(
            deliveries,
            identifiers,
            activityDayKey,
          ),
          locationAddress: getVehicleLocationAddress(vehicle),
          operationalState: getTruckOperationalState({
            atYard,
            isMoving: motion.isMoving,
          }),
          mapBadgeIconUrl: String(
            setting?.mapBadgeIconUrl || setting?.mapBadgeIconDataUrl || "",
          ).trim(),
          photoDataUrl: String(setting?.photoDataUrl || "").trim(),
          returnedAt: yardReturn?.endTime || "",
          speed: motion.speed,
          title,
          vehicle,
        };

        return {
          ...activity,
          message: buildTruckYardActivityMessage(activity),
        };
      }),
    [activityDayKey, deliveries, vehicleSettings, vehicles, yardTripsByVehicleId],
  );

  return {
    activities,
    awayCount: activities.filter((activity) => activity.atYard === false).length,
    error,
    idleCount: activities.filter(
      (activity) => activity.operationalState === "idle",
    ).length,
    isLoading,
    movingCount: activities.filter(
      (activity) => activity.operationalState === "moving",
    ).length,
    parkedCount: activities.filter(
      (activity) => activity.operationalState === "parked",
    ).length,
    yardCount: activities.filter((activity) => activity.atYard === true).length,
  };
}
