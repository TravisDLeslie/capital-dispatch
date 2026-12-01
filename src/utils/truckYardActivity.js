import { isDeliveryComplete } from "./deliveryStatus";

export const CAPITAL_LUMBER_YARD = Object.freeze({
  address: "3105 W. State St, Boise, ID 83703",
  latitude: 43.63272,
  longitude: -116.22625,
  radiusMeters: 180,
});

export const TRUCK_OPERATIONAL_STATES = Object.freeze({
  IDLE: "idle",
  MOVING: "moving",
  PARKED: "parked",
  UNKNOWN: "unknown",
});

export function getTruckOperationalState({ atYard, isMoving } = {}) {
  if (atYard === true) return TRUCK_OPERATIONAL_STATES.PARKED;
  if (isMoving) return TRUCK_OPERATIONAL_STATES.MOVING;
  if (atYard === false) return TRUCK_OPERATIONAL_STATES.IDLE;

  return TRUCK_OPERATIONAL_STATES.UNKNOWN;
}

export function getTruckOperationalLabel(state) {
  if (state === TRUCK_OPERATIONAL_STATES.MOVING) return "Out / moving";
  if (state === TRUCK_OPERATIONAL_STATES.IDLE) return "Stopped / idle";
  if (state === TRUCK_OPERATIONAL_STATES.PARKED) return "Parked at yard";

  return "Status unknown";
}

function toRadians(value) {
  return (Number(value) * Math.PI) / 180;
}

export function getDistanceMeters(firstPoint, secondPoint) {
  if (!firstPoint || !secondPoint) return Number.POSITIVE_INFINITY;

  const firstLatitude = Number(firstPoint.latitude);
  const firstLongitude = Number(firstPoint.longitude);
  const secondLatitude = Number(secondPoint.latitude);
  const secondLongitude = Number(secondPoint.longitude);

  if (
    !Number.isFinite(firstLatitude) ||
    !Number.isFinite(firstLongitude) ||
    !Number.isFinite(secondLatitude) ||
    !Number.isFinite(secondLongitude)
  ) {
    return Number.POSITIVE_INFINITY;
  }

  const earthRadiusMeters = 6371000;
  const latitudeDelta = toRadians(secondLatitude - firstLatitude);
  const longitudeDelta = toRadians(secondLongitude - firstLongitude);
  const firstLatitudeRadians = toRadians(firstLatitude);
  const secondLatitudeRadians = toRadians(secondLatitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitudeRadians) *
      Math.cos(secondLatitudeRadians) *
      Math.sin(longitudeDelta / 2) ** 2;

  return (
    2 *
    earthRadiusMeters *
    Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
  );
}

export function isInsideCapitalLumberYard(point) {
  return (
    getDistanceMeters(point, CAPITAL_LUMBER_YARD) <=
    CAPITAL_LUMBER_YARD.radiusMeters
  );
}

function collectCoordinatePairs(value, coordinatePairs) {
  if (!value) return;

  if (Array.isArray(value)) {
    if (
      value.length >= 2 &&
      Number.isFinite(Number(value[0])) &&
      Number.isFinite(Number(value[1]))
    ) {
      coordinatePairs.push([Number(value[0]), Number(value[1])]);
      return;
    }

    value.forEach((entry) => collectCoordinatePairs(entry, coordinatePairs));
    return;
  }

  if (typeof value !== "object") return;

  if (value.type === "FeatureCollection") {
    collectCoordinatePairs(value.features, coordinatePairs);
  } else if (value.type === "Feature") {
    collectCoordinatePairs(value.geometry, coordinatePairs);
  } else if (value.coordinates) {
    collectCoordinatePairs(value.coordinates, coordinatePairs);
  } else if (value.geometry) {
    collectCoordinatePairs(value.geometry, coordinatePairs);
  }
}

export function getBouncieTripCoordinates(trip) {
  let gps = trip?.gps;

  if (typeof gps === "string") {
    try {
      gps = JSON.parse(gps);
      if (typeof gps === "string") gps = JSON.parse(gps);
    } catch {
      return [];
    }
  }

  const coordinatePairs = [];
  collectCoordinatePairs(gps, coordinatePairs);

  return coordinatePairs
    .map(([longitude, latitude]) => ({ latitude, longitude }))
    .filter(
      (point) =>
        Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180,
    );
}

export function findLatestYardDeparture(trips) {
  return (Array.isArray(trips) ? trips : [])
    .map((trip) => ({
      trip,
      coordinates: getBouncieTripCoordinates(trip),
    }))
    .filter(({ coordinates }) => {
      if (coordinates.length < 2 || !isInsideCapitalLumberYard(coordinates[0])) {
        return false;
      }

      return coordinates.some((point) => !isInsideCapitalLumberYard(point));
    })
    .sort(
      (firstDeparture, secondDeparture) =>
        new Date(secondDeparture.trip?.startTime || 0).getTime() -
        new Date(firstDeparture.trip?.startTime || 0).getTime(),
    )[0]?.trip || null;
}

export function findLatestYardReturn(trips) {
  return (Array.isArray(trips) ? trips : [])
    .map((trip) => ({
      trip,
      coordinates: getBouncieTripCoordinates(trip),
    }))
    .filter(({ coordinates }) => {
      if (coordinates.length < 2) return false;

      const lastCoordinate = coordinates[coordinates.length - 1];

      return (
        isInsideCapitalLumberYard(lastCoordinate) &&
        coordinates.some((point) => !isInsideCapitalLumberYard(point))
      );
    })
    .sort(
      (firstReturn, secondReturn) =>
        new Date(secondReturn.trip?.endTime || 0).getTime() -
        new Date(firstReturn.trip?.endTime || 0).getTime(),
    )[0]?.trip || null;
}

export function getLocalDayKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function getLocalDayWindow(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const start = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    0,
    0,
    0,
    0,
  );
  const end = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    0,
    0,
    0,
    0,
  );

  return {
    startsAfter: start.toISOString(),
    endsBefore: end.toISOString(),
  };
}

export function normalizeTruckIdentifier(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\b(truck|vehicle)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function getDeliveryTruckLabels(delivery) {
  const assignmentLabels = Array.isArray(delivery?.dispatchAssignments)
      ? delivery.dispatchAssignments.flatMap((assignment) => [
        assignment?.vehicleId,
        assignment?.vehicleTitle,
        assignment?.vehicleBadge,
        assignment?.truck,
      ])
    : [];
  const savedVehicles = Array.isArray(delivery?.vehicles)
    ? delivery.vehicles
    : [];

  return [
    delivery?.vehicleId,
    delivery?.vehicleTitle,
    delivery?.vehicleBadge,
    delivery?.truck,
    ...savedVehicles,
    ...assignmentLabels,
  ]
    .map(normalizeTruckIdentifier)
    .filter(Boolean);
}

function identifiersMatch(firstIdentifier, secondIdentifier) {
  if (!firstIdentifier || !secondIdentifier) return false;
  if (firstIdentifier === secondIdentifier) return true;

  return (
    Math.min(firstIdentifier.length, secondIdentifier.length) >= 3 &&
    (firstIdentifier.includes(secondIdentifier) ||
      secondIdentifier.includes(firstIdentifier))
  );
}

function deliveryMatchesTruckIdentifiers(delivery, normalizedTruckIdentifiers) {
  const deliveryTruckLabels = getDeliveryTruckLabels(delivery);

  return deliveryTruckLabels.some((deliveryTruckLabel) =>
    normalizedTruckIdentifiers.some((truckIdentifier) =>
      identifiersMatch(deliveryTruckLabel, truckIdentifier),
    ),
  );
}

function getDeliveryCompletedAt(delivery) {
  return String(
    delivery?.deliveredAt ||
      delivery?.completedAt ||
      delivery?.deliveryOverrideAt ||
      "",
  ).trim();
}

export function findAssignedDeliveryForTruck(
  deliveries,
  truckIdentifiers,
  dayKey = getLocalDayKey(),
) {
  const normalizedTruckIdentifiers = (Array.isArray(truckIdentifiers)
    ? truckIdentifiers
    : [truckIdentifiers]
  )
    .map(normalizeTruckIdentifier)
    .filter(Boolean);

  if (normalizedTruckIdentifiers.length === 0) return null;

  return (Array.isArray(deliveries) ? deliveries : [])
    .filter((delivery) => !isDeliveryComplete(delivery))
    .filter((delivery) => String(delivery?.deliveryDate || "") === dayKey)
    .filter((delivery) =>
      deliveryMatchesTruckIdentifiers(delivery, normalizedTruckIdentifiers),
    )
    .sort((firstDelivery, secondDelivery) => {
      const firstIsToday = String(firstDelivery?.deliveryDate || "") === dayKey;
      const secondIsToday = String(secondDelivery?.deliveryDate || "") === dayKey;

      if (firstIsToday !== secondIsToday) return firstIsToday ? -1 : 1;

      const firstDate = String(firstDelivery?.deliveryDate || "9999-12-31");
      const secondDate = String(secondDelivery?.deliveryDate || "9999-12-31");
      const dateComparison = firstDate.localeCompare(secondDate);

      if (dateComparison !== 0) return dateComparison;

      return String(firstDelivery?.deliveryTimeSlot || "99:99").localeCompare(
        String(secondDelivery?.deliveryTimeSlot || "99:99"),
      );
    })[0] || null;
}

export function findLatestCompletedDeliveryForTruck(
  deliveries,
  truckIdentifiers,
  dayKey = getLocalDayKey(),
) {
  const normalizedTruckIdentifiers = (Array.isArray(truckIdentifiers)
    ? truckIdentifiers
    : [truckIdentifiers]
  )
    .map(normalizeTruckIdentifier)
    .filter(Boolean);

  if (normalizedTruckIdentifiers.length === 0) return null;

  return (Array.isArray(deliveries) ? deliveries : [])
    .filter((delivery) => isDeliveryComplete(delivery))
    .filter((delivery) => {
      const completedAt = getDeliveryCompletedAt(delivery);

      if (completedAt) {
        return getLocalDayKey(completedAt) === dayKey;
      }

      return String(delivery?.deliveryDate || "") === dayKey;
    })
    .filter((delivery) =>
      deliveryMatchesTruckIdentifiers(delivery, normalizedTruckIdentifiers),
    )
    .sort(
      (firstDelivery, secondDelivery) => {
        const firstCompletedAt = getDeliveryCompletedAt(firstDelivery);
        const secondCompletedAt = getDeliveryCompletedAt(secondDelivery);
        const firstTimestamp = firstCompletedAt
          ? new Date(firstCompletedAt).getTime()
          : new Date(`${firstDelivery?.deliveryDate || ""}T00:00:00`).getTime();
        const secondTimestamp = secondCompletedAt
          ? new Date(secondCompletedAt).getTime()
          : new Date(`${secondDelivery?.deliveryDate || ""}T00:00:00`).getTime();

        return secondTimestamp - firstTimestamp;
      },
    )[0] || null;
}

export function getDeliveryActivityDetails(delivery) {
  if (!delivery) return null;

  const materialLabels = (Array.isArray(delivery.items) ? delivery.items : [])
    .map((item) => {
      const description = String(
        item?.description ||
          item?.itemDescription ||
          item?.name ||
          item?.productName ||
          item?.itemName ||
          "",
      ).trim();
      const quantity = String(item?.quantity || item?.qty || "").trim();

      if (!description && !quantity) return "";
      if (!description) return `Qty ${quantity}`;
      if (!quantity) return description;

      return `Qty ${quantity} · ${description}`;
    })
    .filter(Boolean);
  const firstMaterial = materialLabels[0] || "Material delivered";
  const remainingMaterialCount = Math.max(0, materialLabels.length - 1);
  const driver = String(
    delivery.driver ||
      delivery.drivers?.[0] ||
      delivery.dispatchAssignments?.[0]?.driver ||
      "",
  ).trim();

  return {
    address: String(
      delivery.address ||
        delivery.deliveryAddress ||
        delivery.destinationAddress ||
        "",
    ).trim(),
    customer: String(
      delivery.customerName ||
        delivery.contactName ||
        delivery.businessName ||
        "Customer",
    ).trim(),
    orderNumber: String(delivery.orderNumber || "")
      .trim()
      .replace(/^#+/, ""),
    completedAt: getDeliveryCompletedAt(delivery),
    driver,
    materialCount: materialLabels.length,
    materialSummary: remainingMaterialCount
      ? `${firstMaterial} +${remainingMaterialCount} more`
      : firstMaterial,
  };
}

export function formatYardDepartureTime(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function buildTruckYardActivityMessage(activity) {
  const truckName = activity?.title || "Truck";
  const departureTime = formatYardDepartureTime(activity?.departedAt);
  const returnTime = formatYardDepartureTime(activity?.returnedAt);
  const deliveryDetails = getDeliveryActivityDetails(
    activity?.assignedDelivery,
  );
  const completedDeliveryDetails = getDeliveryActivityDetails(
    activity?.latestCompletedDelivery,
  );
  const completedTimestamp = new Date(
    completedDeliveryDetails?.completedAt || 0,
  ).getTime();
  const returnedTimestamp = new Date(activity?.returnedAt || 0).getTime();
  const returnedAfterDelivery =
    Boolean(returnTime) &&
    Boolean(completedDeliveryDetails) &&
    Number.isFinite(completedTimestamp) &&
    Number.isFinite(returnedTimestamp) &&
    returnedTimestamp >= completedTimestamp;

  if (activity?.atYard === true) {
    if (returnedAfterDelivery) {
      const orderLabel = completedDeliveryDetails.orderNumber
        ? `Order #${completedDeliveryDetails.orderNumber}`
        : "a delivery";

      return `${truckName} returned to Capital Lumber at ${returnTime} after completing ${orderLabel}`;
    }

    return departureTime
      ? `${truckName} is at Capital Lumber · last left at ${departureTime}`
      : `${truckName} is at Capital Lumber`;
  }

  if (activity?.atYard === false && deliveryDetails) {
    const orderLabel = deliveryDetails.orderNumber
      ? `Order #${deliveryDetails.orderNumber}`
      : "an order";
    const addressLabel = deliveryDetails.address
      ? ` @ ${deliveryDetails.address}`
      : "";
    const timeLabel = departureTime ? ` at ${departureTime}` : "";

    return `${truckName} has left Capital Lumber${timeLabel} to deliver ${orderLabel} for ${deliveryDetails.customer}${addressLabel}`;
  }

  if (activity?.atYard === false) {
    return departureTime
      ? `${truckName} left Capital Lumber at ${departureTime}`
      : `${truckName} is away from Capital Lumber`;
  }

  return `${truckName} has not reported a yard status yet`;
}
