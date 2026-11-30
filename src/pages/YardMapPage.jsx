import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Edit3,
  Expand,
  Image as ImageIcon,
  LocateFixed,
  MapPinned,
  MousePointer2,
  Move,
  Navigation,
  Package,
  Plus,
  Save,
  Search,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import PageContainer from "../components/PageContainer";
import { inventoryCatalogItems } from "../data/inventoryCatalog";
import {
  createYardLocation,
  normalizeYardLocationItems,
  removeYardLocation,
  saveYardMapSettings,
  subscribeToYardLocations,
  subscribeToYardMapSettings,
  updateYardLocation,
  uploadYardLocationPhoto,
} from "../utils/yardMapStorage";

const YARD_MAP_URL = "/yard/final-yard.png";
const YARD_MAP_ASPECT_RATIO = 2560 / 1763;
const MIN_MAP_ZOOM = 1;
const MAX_MAP_ZOOM = 3.5;
const GPS_SAMPLE_WINDOW_MS = 30000;
const GPS_SAMPLE_LIMIT = 12;
const TARGET_PRECISE_GPS_ACCURACY_FEET = 35;
const MAX_PRECISE_GPS_ACCURACY_FEET = TARGET_PRECISE_GPS_ACCURACY_FEET;
const MAX_CALIBRATION_ACCURACY_FEET = TARGET_PRECISE_GPS_ACCURACY_FEET;
const GPS_LANDMARK_SNAP_RADIUS_FEET = 50;

const YARD_ITEM_CATALOG = [...new Map(
  inventoryCatalogItems
    .filter((item) => String(item?.itemNumber || "").trim())
    .map((item) => [String(item.itemNumber).trim().toLowerCase(), item]),
).values()].sort((firstItem, secondItem) =>
  String(firstItem.itemNumber).localeCompare(String(secondItem.itemNumber), "en-US", {
    numeric: true,
    sensitivity: "base",
  }),
);

function normalizeItemSearch(value) {
  return String(value || "").trim().toLowerCase();
}

function clampPercentage(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}

function getSmoothedGpsPosition(samples) {
  if (!samples.length) return null;

  const bestAccuracy = Math.min(
    ...samples.map((sample) => Math.max(Number(sample.accuracy) || 9999, 1)),
  );
  const acceptedSamples = samples.filter(
    (sample) =>
      Number(sample.accuracy) <= Math.max(bestAccuracy * 1.75, 35 / 3.28084),
  );
  const weightedSamples = acceptedSamples.length ? acceptedSamples : samples;
  let totalWeight = 0;
  let latitude = 0;
  let longitude = 0;

  weightedSamples.forEach((sample) => {
    const accuracy = Math.max(Number(sample.accuracy) || 100, 3);
    const weight = 1 / accuracy ** 2;
    totalWeight += weight;
    latitude += Number(sample.latitude) * weight;
    longitude += Number(sample.longitude) * weight;
  });

  return {
    coords: {
      latitude: latitude / totalWeight,
      longitude: longitude / totalWeight,
      accuracy: bestAccuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: weightedSamples[weightedSamples.length - 1]?.timestamp || Date.now(),
  };
}

function beginGpsWatch(watchIdRef, setGpsState) {
  if (!navigator.geolocation) {
    setGpsState({
      status: "error",
      position: null,
      error: "GPS is not supported on this device.",
    });
    return;
  }

  if (watchIdRef.current !== null) {
    navigator.geolocation.clearWatch(watchIdRef.current);
  }

  setGpsState((currentState) => ({
    ...currentState,
    status: "locating",
    error: "",
  }));
  const samples = [];
  watchIdRef.current = navigator.geolocation.watchPosition(
    (position) => {
      const timestamp = Number(position.timestamp) || Date.now();
      samples.push({
        latitude: Number(position.coords.latitude),
        longitude: Number(position.coords.longitude),
        accuracy: Number(position.coords.accuracy) || 9999,
        timestamp,
      });
      const cutoff = timestamp - GPS_SAMPLE_WINDOW_MS;
      const recentSamples = samples
        .filter((sample) => sample.timestamp >= cutoff)
        .slice(-GPS_SAMPLE_LIMIT);
      samples.splice(0, samples.length, ...recentSamples);
      setGpsState({
        status: "tracking",
        position: getSmoothedGpsPosition(recentSamples),
        sampleCount: recentSamples.length,
        error: "",
      });
    },
    (error) =>
      setGpsState({
        status: "error",
        position: null,
        error:
          error.code === 1
            ? "Location access is off. Allow location access in your browser to walk the yard map."
            : "Your current yard position could not be found. Tap Locate me to try again.",
      }),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
}

function getMapPosition(event) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: clampPercentage(((event.clientX - bounds.left) / bounds.width) * 100),
    y: clampPercentage(((event.clientY - bounds.top) / bounds.height) * 100),
  };
}

function normalizeCalibrationPoints(settings) {
  return Array.isArray(settings?.calibrationPoints)
    ? settings.calibrationPoints.filter((point) =>
        [point?.x, point?.y, point?.latitude, point?.longitude].every((value) =>
          Number.isFinite(Number(value)),
        ),
      )
    : [];
}

function isCalibrationPointPrecise(point) {
  const accuracyFeet = Number(point?.accuracyFeet);
  return (
    Number.isFinite(accuracyFeet) &&
    accuracyFeet > 0 &&
    accuracyFeet <= MAX_CALIBRATION_ACCURACY_FEET
  );
}

function solveLinearSystem(matrix, values) {
  const rows = matrix.map((row, index) => [
    ...row.map(Number),
    Number(values[index]),
  ]);

  for (let column = 0; column < 3; column += 1) {
    let pivotRow = column;
    for (let row = column + 1; row < 3; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivotRow][column])) {
        pivotRow = row;
      }
    }
    if (Math.abs(rows[pivotRow][column]) < 1e-9) return null;
    [rows[column], rows[pivotRow]] = [rows[pivotRow], rows[column]];

    const pivot = rows[column][column];
    for (let valueIndex = column; valueIndex < 4; valueIndex += 1) {
      rows[column][valueIndex] /= pivot;
    }
    for (let row = 0; row < 3; row += 1) {
      if (row === column) continue;
      const factor = rows[row][column];
      for (let valueIndex = column; valueIndex < 4; valueIndex += 1) {
        rows[row][valueIndex] -= factor * rows[column][valueIndex];
      }
    }
  }

  return rows.map((row) => row[3]);
}

function getLocalGpsCoordinates(latitude, longitude, origin) {
  const feetPerLatitudeDegree = 364000;
  const feetPerLongitudeDegree =
    feetPerLatitudeDegree * Math.cos((Number(origin.latitude) * Math.PI) / 180);
  return {
    east: (Number(longitude) - Number(origin.longitude)) * feetPerLongitudeDegree,
    north: (Number(latitude) - Number(origin.latitude)) * feetPerLatitudeDegree,
  };
}

function getGpsMapPosition(position, settings) {
  const savedCalibrationPoints = normalizeCalibrationPoints(settings);
  if (!savedCalibrationPoints.length) return null;

  // A landmark that was just matched on this device should remain the local
  // anchor even when the browser still reports a wide accuracy radius. Without
  // this, the global transform can place the same live reading in a neighboring
  // yard zone because it prefers older, more accurate references.
  const nearestSavedLandmark = savedCalibrationPoints
    .map((point) => {
      const offset = getLocalGpsCoordinates(
        position.coords.latitude,
        position.coords.longitude,
        point,
      );
      return {
        point,
        distanceFeet: Math.hypot(offset.east, offset.north),
      };
    })
    .sort((first, second) => first.distanceFeet - second.distanceFeet)[0];

  if (
    nearestSavedLandmark &&
    nearestSavedLandmark.distanceFeet <= GPS_LANDMARK_SNAP_RADIUS_FEET
  ) {
    const x = Number(nearestSavedLandmark.point.x);
    const y = Number(nearestSavedLandmark.point.y);
    return {
      x,
      y,
      isInside: x >= 0 && x <= 100 && y >= 0 && y <= 100,
      referenceCount: savedCalibrationPoints.length,
      ignoredReferenceCount: 0,
      anchorLabel: nearestSavedLandmark.point.label || "Saved landmark",
      anchorDistanceFeet: nearestSavedLandmark.distanceFeet,
    };
  }

  const preciseCalibrationPoints = savedCalibrationPoints.filter((point) => {
    const accuracyFeet = Number(point.accuracyFeet);
    return (
      Number.isFinite(accuracyFeet) &&
      accuracyFeet > 0 &&
      accuracyFeet <= MAX_CALIBRATION_ACCURACY_FEET
    );
  });
  const calibrationPoints =
    preciseCalibrationPoints.length >= 2
      ? preciseCalibrationPoints
      : savedCalibrationPoints;
  if (calibrationPoints.length < 2) return null;

  const origin = calibrationPoints[0];
  const target = getLocalGpsCoordinates(
    position.coords.latitude,
    position.coords.longitude,
    origin,
  );
  const references = calibrationPoints.map((point) => ({
    ...getLocalGpsCoordinates(point.latitude, point.longitude, origin),
    x: Number(point.x),
    y: Number(point.y),
    weight:
      1 /
      Math.max(Number(point.accuracyFeet) || MAX_CALIBRATION_ACCURACY_FEET, 12) **
        2,
  }));

  let x;
  let y;

  if (references.length >= 3) {
    const normalMatrix = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const xValues = [0, 0, 0];
    const yValues = [0, 0, 0];

    references.forEach((reference) => {
      const row = [reference.east, reference.north, 1];
      for (let rowIndex = 0; rowIndex < 3; rowIndex += 1) {
        xValues[rowIndex] += row[rowIndex] * reference.x * reference.weight;
        yValues[rowIndex] += row[rowIndex] * reference.y * reference.weight;
        for (let columnIndex = 0; columnIndex < 3; columnIndex += 1) {
          normalMatrix[rowIndex][columnIndex] +=
            row[rowIndex] * row[columnIndex] * reference.weight;
        }
      }
    });

    const xTransform = solveLinearSystem(normalMatrix, xValues);
    const yTransform = solveLinearSystem(normalMatrix, yValues);
    if (xTransform && yTransform) {
      x =
        xTransform[0] * target.east +
        xTransform[1] * target.north +
        xTransform[2];
      y =
        yTransform[0] * target.east +
        yTransform[1] * target.north +
        yTransform[2];
    }
  }

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    const first = references[0];
    const second = references[1];
    const gpsEast = second.east - first.east;
    const gpsNorth = second.north - first.north;
    const gpsDistanceSquared = gpsEast ** 2 + gpsNorth ** 2;
    if (gpsDistanceSquared < 25) return null;

    const mapX = second.x - first.x;
    const mapY = second.y - first.y;
    const rotateScaleA =
      (mapX * gpsEast + mapY * gpsNorth) / gpsDistanceSquared;
    const rotateScaleB =
      (mapY * gpsEast - mapX * gpsNorth) / gpsDistanceSquared;
    x =
      first.x +
      rotateScaleA * (target.east - first.east) -
      rotateScaleB * (target.north - first.north);
    y =
      first.y +
      rotateScaleB * (target.east - first.east) +
      rotateScaleA * (target.north - first.north);
  }

  return {
    x,
    y,
    isInside: x >= 0 && x <= 100 && y >= 0 && y <= 100,
    referenceCount: calibrationPoints.length,
    ignoredReferenceCount:
      savedCalibrationPoints.length - calibrationPoints.length,
  };
}

function LocationMarker({ location, isSelected, onSelect }) {
  const isZone =
    location.shape === "rectangle" &&
    Number(location.width) > 0 &&
    Number(location.height) > 0;

  if (isZone) {
    return (
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onSelect(location);
        }}
        className={`group absolute z-20 flex min-h-7 min-w-7 items-center justify-center overflow-hidden rounded-md border-2 px-1 text-center shadow-sm transition hover:z-40 hover:brightness-95 ${
          isSelected
            ? "border-red-500 bg-red-100/80 ring-4 ring-red-200/80"
            : "border-blue-600 bg-blue-100/70"
        }`}
        style={{
          left: `${clampPercentage(location.x - location.width / 2)}%`,
          top: `${clampPercentage(location.y - location.height / 2)}%`,
          width: `${Math.min(Number(location.width), 100)}%`,
          height: `${Math.min(Number(location.height), 100)}%`,
        }}
        title={`${location.name || "New zone"}${location.category ? ` · ${location.category}` : ""}`}
        aria-label={`Open ${location.name || "new zone"}`}
      >
        {location.photoUrl ? (
          <img
            src={location.photoUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-25"
          />
        ) : null}
        <span className="relative line-clamp-2 text-[10px] font-black uppercase leading-tight text-slate-950 drop-shadow-sm">
          {location.name || "New zone"}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onSelect(location);
      }}
      className={`group absolute z-20 -translate-x-1/2 -translate-y-full rounded-full border-2 bg-white shadow-lg transition hover:z-40 hover:scale-110 ${
        isSelected
          ? "h-12 w-12 border-red-500 ring-4 ring-red-200"
          : "h-10 w-10 border-blue-600"
      }`}
      style={{ left: `${location.x}%`, top: `${location.y}%` }}
      title={location.name}
      aria-label={`Open ${location.name}`}
    >
      {location.photoUrl ? (
        <img
          src={location.photoUrl}
          alt=""
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <MapPinned
          aria-hidden="true"
          className="mx-auto h-5 w-5 text-blue-700"
        />
      )}
      <span className="pointer-events-none absolute left-1/2 top-full mt-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-950 px-2 py-1 text-[11px] font-bold text-white shadow-xl group-hover:block">
        {location.name}
      </span>
    </button>
  );
}

function LivePositionMarker({ gpsPosition, accuracy, isPrecise }) {
  if (!gpsPosition?.isInside) {
    return null;
  }

  return (
    <div
      className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${gpsPosition.x}%`, top: `${gpsPosition.y}%` }}
    >
      <span
        className={`absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full ${
          isPrecise ? "bg-blue-500/30" : "bg-amber-500/30"
        }`}
      />
      <span
        className={`relative flex h-7 w-7 items-center justify-center rounded-full border-4 border-white shadow-xl ${
          isPrecise ? "bg-blue-600" : "bg-amber-500"
        }`}
      >
        <Navigation aria-hidden="true" className="h-3.5 w-3.5 fill-white text-white" />
      </span>
      <span
        className={`absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white shadow-lg ${
          isPrecise ? "bg-blue-700" : "bg-amber-600"
        }`}
      >
        {isPrecise
          ? "You are here"
          : gpsPosition.anchorLabel
            ? `Matched: ${gpsPosition.anchorLabel}`
            : "Approximate GPS"}
        {accuracy ? ` · ±${Math.round(accuracy)} ft` : ""}
      </span>
    </div>
  );
}

function CalibrationPointMarker({ point, index }) {
  return (
    <div
      className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${point.x}%`, top: `${point.y}%` }}
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-violet-700 text-xs font-black text-white shadow-xl">
        {index + 1}
      </span>
      <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-md bg-violet-950 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-white shadow-lg">
        {point.label || `Reference ${index + 1}`}
      </span>
    </div>
  );
}

function YardMapCanvas({
  calibrationPoints = [],
  calibrationTapMode,
  drawZoneMode,
  editMode,
  gpsPosition,
  gpsAccuracy,
  gpsIsPrecise,
  locations,
  moveLocationId,
  onMapClick,
  onDrawZone,
  onSelectLocation,
  onZoomChange,
  onZoomIn,
  onZoomOut,
  selectedLocationId,
  fillViewport = false,
  zoom = 1,
}) {
  const [drawStart, setDrawStart] = useState(null);
  const [drawCurrent, setDrawCurrent] = useState(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [mapPan, setMapPan] = useState({ x: 0, y: 0 });
  const viewportRef = useRef(null);
  const drawPointerIdRef = useRef(null);
  const navigationPointersRef = useRef(new Map());
  const navigationGestureRef = useRef(null);
  const previousZoomRef = useRef(zoom);
  const skipNextZoomAdjustmentRef = useRef(false);
  const hasPositionedMapRef = useRef(false);
  const suppressLocationClickRef = useRef(false);

  const navigationEnabled = !drawZoneMode && !calibrationTapMode && !moveLocationId;
  const baseMapSize = useMemo(() => {
    if (!viewportSize.width || !viewportSize.height) {
      return { width: 1, height: 1 };
    }
    const width = Math.max(
      viewportSize.width,
      viewportSize.height * YARD_MAP_ASPECT_RATIO,
    );
    return { width, height: width / YARD_MAP_ASPECT_RATIO };
  }, [viewportSize]);

  const constrainPan = useCallback(
    (nextPan, nextZoom = zoom) => {
      const scaledWidth = baseMapSize.width * nextZoom;
      const scaledHeight = baseMapSize.height * nextZoom;
      const minX = Math.min(0, viewportSize.width - scaledWidth);
      const minY = Math.min(0, viewportSize.height - scaledHeight);
      const centeredX = (viewportSize.width - scaledWidth) / 2;
      const centeredY = (viewportSize.height - scaledHeight) / 2;
      return {
        x:
          scaledWidth <= viewportSize.width
            ? centeredX
            : Math.max(minX, Math.min(0, nextPan.x)),
        y:
          scaledHeight <= viewportSize.height
            ? centeredY
            : Math.max(minY, Math.min(0, nextPan.y)),
      };
    },
    [
      baseMapSize.height,
      baseMapSize.width,
      viewportSize.height,
      viewportSize.width,
      zoom,
    ],
  );

  const selectedLocation = useMemo(
    () => locations.find((candidate) => candidate.id === selectedLocationId) || null,
    [locations, selectedLocationId],
  );

  function getPointerDistance(firstPointer, secondPointer) {
    return Math.hypot(
      secondPointer.x - firstPointer.x,
      secondPointer.y - firstPointer.y,
    );
  }

  function getPointerMidpoint(firstPointer, secondPointer) {
    return {
      x: (firstPointer.x + secondPointer.x) / 2,
      y: (firstPointer.y + secondPointer.y) / 2,
    };
  }

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;

    const updateViewport = () => {
      const bounds = viewport.getBoundingClientRect();
      setViewportSize({ width: bounds.width, height: bounds.height });
    };
    updateViewport();
    const observer = new ResizeObserver(updateViewport);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!viewportSize.width || !viewportSize.height) return;
    setMapPan((currentPan) => {
      if (!hasPositionedMapRef.current) {
        hasPositionedMapRef.current = true;
        return constrainPan({
          x: (viewportSize.width - baseMapSize.width * zoom) / 2,
          y: (viewportSize.height - baseMapSize.height * zoom) / 2,
        });
      }
      return constrainPan(currentPan);
    });
  }, [
    baseMapSize.height,
    baseMapSize.width,
    constrainPan,
    viewportSize.height,
    viewportSize.width,
    zoom,
  ]);

  useEffect(() => {
    const previousZoom = previousZoomRef.current;
    previousZoomRef.current = zoom;
    if (!viewportSize.width || previousZoom === zoom) return;
    if (skipNextZoomAdjustmentRef.current) {
      skipNextZoomAdjustmentRef.current = false;
      return;
    }
    const focus = { x: viewportSize.width / 2, y: viewportSize.height / 2 };
    setMapPan((currentPan) => {
      const contentX = (focus.x - currentPan.x) / previousZoom;
      const contentY = (focus.y - currentPan.y) / previousZoom;
      return constrainPan(
        {
          x: focus.x - contentX * zoom,
          y: focus.y - contentY * zoom,
        },
        zoom,
      );
    });
  }, [constrainPan, zoom, viewportSize.height, viewportSize.width]);

  useEffect(() => {
    if (!selectedLocation || !viewportSize.width || !viewportSize.height) return;
    setMapPan(
      constrainPan({
        x:
          viewportSize.width / 2 -
          (Number(selectedLocation.x) / 100) * baseMapSize.width * zoom,
        y:
          viewportSize.height / 2 -
          (Number(selectedLocation.y) / 100) * baseMapSize.height * zoom,
      }),
    );
  }, [
    baseMapSize.height,
    baseMapSize.width,
    constrainPan,
    selectedLocation,
    viewportSize.height,
    viewportSize.width,
    zoom,
  ]);

  function beginNavigation(event) {
    if (!navigationEnabled || (event.pointerType === "mouse" && event.button !== 0)) return;
    const viewport = viewportRef.current;
    const bounds = viewport.getBoundingClientRect();
    navigationPointersRef.current.set(event.pointerId, {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    });
    viewport.setPointerCapture?.(event.pointerId);
    const pointers = [...navigationPointersRef.current.values()];
    if (pointers.length === 1) {
      navigationGestureRef.current = {
        type: "pan",
        startPointer: pointers[0],
        startPan: mapPan,
      };
    } else if (pointers.length === 2) {
      navigationGestureRef.current = {
        type: "pinch",
        startDistance: Math.max(1, getPointerDistance(pointers[0], pointers[1])),
        startMidpoint: getPointerMidpoint(pointers[0], pointers[1]),
        startPan: mapPan,
        startZoom: zoom,
      };
    }
  }

  function updateNavigation(event) {
    if (!navigationEnabled || !navigationPointersRef.current.has(event.pointerId)) return;
    event.preventDefault();
    const bounds = viewportRef.current.getBoundingClientRect();
    navigationPointersRef.current.set(event.pointerId, {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    });
    const pointers = [...navigationPointersRef.current.values()];
    const gesture = navigationGestureRef.current;
    if (!gesture) return;

    if (pointers.length === 1 && gesture.type === "pan") {
      const deltaX = pointers[0].x - gesture.startPointer.x;
      const deltaY = pointers[0].y - gesture.startPointer.y;
      if (Math.abs(deltaX) + Math.abs(deltaY) > 6) {
        suppressLocationClickRef.current = true;
      }
      setMapPan(
        constrainPan({
          x: gesture.startPan.x + deltaX,
          y: gesture.startPan.y + deltaY,
        }),
      );
      return;
    }

    if (pointers.length === 2 && gesture.type === "pinch") {
      suppressLocationClickRef.current = true;
      const midpoint = getPointerMidpoint(pointers[0], pointers[1]);
      const nextZoom = Math.max(
        MIN_MAP_ZOOM,
        Math.min(
          MAX_MAP_ZOOM,
          gesture.startZoom * (getPointerDistance(pointers[0], pointers[1]) / gesture.startDistance),
        ),
      );
      const contentX = (gesture.startMidpoint.x - gesture.startPan.x) / gesture.startZoom;
      const contentY = (gesture.startMidpoint.y - gesture.startPan.y) / gesture.startZoom;
      setMapPan(
        constrainPan(
          {
            x: midpoint.x - contentX * nextZoom,
            y: midpoint.y - contentY * nextZoom,
          },
          nextZoom,
        ),
      );
      skipNextZoomAdjustmentRef.current = true;
      onZoomChange(nextZoom);
    }
  }

  function endNavigation(event) {
    navigationPointersRef.current.delete(event.pointerId);
    const pointers = [...navigationPointersRef.current.values()];
    if (pointers.length === 1) {
      navigationGestureRef.current = {
        type: "pan",
        startPointer: pointers[0],
        startPan: mapPan,
      };
    } else {
      navigationGestureRef.current = null;
    }
    window.setTimeout(() => {
      suppressLocationClickRef.current = false;
    }, 120);
  }

  function zoomAtPoint(nextZoom, focus) {
    const normalizedZoom = Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, nextZoom));
    const contentX = (focus.x - mapPan.x) / zoom;
    const contentY = (focus.y - mapPan.y) / zoom;
    setMapPan(
      constrainPan(
        {
          x: focus.x - contentX * normalizedZoom,
          y: focus.y - contentY * normalizedZoom,
        },
        normalizedZoom,
      ),
    );
    skipNextZoomAdjustmentRef.current = true;
    onZoomChange(normalizedZoom);
  }

  function handleWheel(event) {
    if (!navigationEnabled) return;
    event.preventDefault();
    const bounds = viewportRef.current.getBoundingClientRect();
    const zoomFactor = event.deltaY < 0 ? 1.12 : 0.89;
    zoomAtPoint(zoom * zoomFactor, {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    });
  }

  const instruction = calibrationTapMode
    ? "Tap the exact spot where you are standing"
    : moveLocationId
      ? "Tap the new location for this pin"
      : drawZoneMode
        ? "Click and drag around the material area"
      : editMode
        ? "Select a zone, or choose Draw zone"
        : "";

  const drawPreview =
    drawStart && drawCurrent
      ? {
          left: Math.min(drawStart.x, drawCurrent.x),
          top: Math.min(drawStart.y, drawCurrent.y),
          width: Math.abs(drawCurrent.x - drawStart.x),
          height: Math.abs(drawCurrent.y - drawStart.y),
        }
      : null;

  function beginZoneDraw(event) {
    if (!drawZoneMode || event.button !== 0) return;
    event.preventDefault();
    const position = getMapPosition(event);
    drawPointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrawStart(position);
    setDrawCurrent(position);
  }

  function updateZoneDraw(event) {
    if (!drawZoneMode || drawPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    setDrawCurrent(getMapPosition(event));
  }

  function finishZoneDraw(event) {
    if (!drawZoneMode) {
      if (calibrationTapMode || moveLocationId) {
        event.preventDefault();
        onMapClick(event);
      }
      return;
    }

    if (drawPointerIdRef.current !== event.pointerId || !drawStart) {
      return;
    }
    event.preventDefault();
    const end = getMapPosition(event);
    const rawWidth = Math.abs(end.x - drawStart.x);
    const rawHeight = Math.abs(end.y - drawStart.y);
    const width = Math.max(rawWidth, 3);
    const height = Math.max(rawHeight, 3);
    const x = clampPercentage((drawStart.x + end.x) / 2);
    const y = clampPercentage((drawStart.y + end.y) / 2);
    drawPointerIdRef.current = null;
    setDrawStart(null);
    setDrawCurrent(null);
    onDrawZone({ x, y, width, height, shape: "rectangle" });
  }

  return (
    <div
      ref={viewportRef}
      className={`relative overflow-hidden overscroll-contain rounded-2xl bg-slate-100 ${
        fillViewport
          ? "h-full min-h-0"
          : "h-[58svh] min-h-[420px] sm:h-[62vh] sm:min-h-[560px] lg:h-[68vh] lg:max-h-[780px]"
      }`}
      style={{ touchAction: "none" }}
      onPointerDown={beginNavigation}
      onPointerMove={updateNavigation}
      onPointerUp={endNavigation}
      onPointerCancel={endNavigation}
      onWheel={handleWheel}
    >
      <div className="absolute right-2 top-2 z-50 sm:hidden">
        <div className="m-2 flex overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-lg backdrop-blur">
          <button
            type="button"
            onClick={onZoomOut}
            disabled={zoom <= MIN_MAP_ZOOM}
            className="flex h-11 w-11 items-center justify-center border-r border-slate-200 text-slate-800 disabled:opacity-35"
            aria-label="Zoom yard map out"
          >
            <ZoomOut className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            disabled={zoom >= MAX_MAP_ZOOM}
            className="flex h-11 w-11 items-center justify-center text-slate-800 disabled:opacity-35"
            aria-label="Zoom yard map in"
          >
            <ZoomIn className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div
        className={`absolute left-0 top-0 overflow-hidden border border-slate-300 bg-white shadow-inner ${
          moveLocationId || calibrationTapMode
            ? "cursor-crosshair"
            : navigationEnabled
              ? "cursor-grab active:cursor-grabbing"
              : "cursor-default"
        }`}
        style={{
          width: `${baseMapSize.width}px`,
          height: `${baseMapSize.height}px`,
          transform: `translate3d(${mapPan.x}px, ${mapPan.y}px, 0) scale(${zoom})`,
          transformOrigin: "0 0",
          touchAction:
            drawZoneMode || calibrationTapMode || moveLocationId
              ? "none"
              : "auto",
        }}
        onPointerDown={beginZoneDraw}
        onPointerMove={updateZoneDraw}
        onPointerUp={finishZoneDraw}
        onPointerCancel={() => {
          drawPointerIdRef.current = null;
          setDrawStart(null);
          setDrawCurrent(null);
        }}
      >
        <img
          src={YARD_MAP_URL}
          alt="Capital Lumber yard map"
          className="block h-full w-full select-none"
          draggable="false"
        />
        {instruction ? (
          <div
            className={`pointer-events-none absolute left-1/2 top-4 z-40 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider text-white shadow-xl ${
              calibrationTapMode
                ? "bg-blue-700"
                : moveLocationId
                  ? "bg-red-500"
                  : "bg-slate-950/85"
            }`}
          >
            {instruction}
          </div>
        ) : null}
        {drawPreview ? (
          <div
            className="pointer-events-none absolute z-30 rounded-md border-2 border-dashed border-blue-700 bg-blue-200/45 shadow-inner"
            style={{
              left: `${drawPreview.left}%`,
              top: `${drawPreview.top}%`,
              width: `${Math.max(drawPreview.width, 0.5)}%`,
              height: `${Math.max(drawPreview.height, 0.5)}%`,
            }}
          />
        ) : null}
        {locations.map((location) => (
          <LocationMarker
            key={location.id}
            location={location}
            isSelected={selectedLocationId === location.id}
            onSelect={(location) => {
              if (!suppressLocationClickRef.current) onSelectLocation(location);
            }}
          />
        ))}
        {editMode
          ? calibrationPoints.map((point, index) => (
              <CalibrationPointMarker
                key={point.id || `${point.latitude}-${point.longitude}-${index}`}
                point={point}
                index={index}
              />
            ))
          : null}
      <LivePositionMarker
        gpsPosition={gpsPosition}
        accuracy={gpsAccuracy}
        isPrecise={gpsIsPrecise}
      />
      </div>
    </div>
  );
}

function CalibrationReferencePanel({ points, onRemove, saving }) {
  const isReady = points.length >= 2;
  const preciseCount = points.filter(isCalibrationPointPrecise).length;

  return (
    <section className="rounded-2xl border border-violet-200 bg-violet-50 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-violet-700">
            GPS map alignment
          </p>
          <p className="mt-1 text-sm font-bold text-slate-800">
            Stand at a known spot, choose Match GPS, then tap that exact spot on the drawing.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider ${
            isReady
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-900"
          }`}
        >
          {preciseCount >= 2
            ? `${preciseCount} precise`
            : isReady
              ? `${points.length} saved · approximate`
              : `${points.length}/2 minimum`}
        </span>
      </div>
      <p className="mt-3 text-xs font-semibold leading-relaxed text-slate-600">
        Repeat at a second landmark far away from the first. You can save a
        landmark when desktop GPS is weak, but a phone reading at ±
        {MAX_CALIBRATION_ACCURACY_FEET} ft or better is preferred for precise
        live positioning.
      </p>
      {points.length ? (
        <div className="mt-3 space-y-2">
          {points.map((point, index) => {
            const isPrecise = isCalibrationPointPrecise(point);
            return (
              <div
                key={point.id || `${point.latitude}-${point.longitude}-${index}`}
                className="flex items-center gap-3 rounded-xl border border-violet-200 bg-white px-3 py-2"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-700 text-xs font-black text-white">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-slate-900">
                    {point.label || `Reference ${index + 1}`}
                  </p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Map {Number(point.x).toFixed(1)}%, {Number(point.y).toFixed(1)}%
                    {point.accuracyFeet
                      ? ` · ±${Math.round(point.accuracyFeet)} ft`
                      : ""}
                  </p>
                  <span
                    className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                      isPrecise
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {isPrecise ? "Precise GPS" : "Approximate GPS"}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onRemove(point.id)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-40"
                  aria-label={`Remove ${point.label || `reference ${index + 1}`}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function YardEditToolbar({
  action,
  canCalibrate,
  onAdd,
  onCalibrate,
  onFinish,
  onSelect,
  onZoomIn,
  onZoomOut,
  saving,
  zoom,
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
      <button
        type="button"
        onClick={onSelect}
        className={`inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-black ${
          action === "select"
            ? "bg-slate-950 text-white"
            : "text-slate-700 hover:bg-slate-100"
        }`}
      >
        <MousePointer2 className="h-4 w-4" /> Select
      </button>
      <button
        type="button"
        onClick={onAdd}
        className={`inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-black ${
          action === "add"
            ? "bg-red-500 text-white"
            : "text-slate-700 hover:bg-slate-100"
        }`}
      >
        <Plus className="h-4 w-4" /> Draw zone
      </button>
      <button
        type="button"
        disabled={!canCalibrate || saving}
        onClick={onCalibrate}
        className={`inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-black disabled:cursor-not-allowed disabled:opacity-40 ${
          action === "calibrate"
            ? "bg-blue-700 text-white"
            : "text-slate-700 hover:bg-slate-100"
        }`}
      >
        <Crosshair className="h-4 w-4" /> Match GPS
      </button>
      {action === "move" ? (
        <span className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-black text-red-700">
          Move zone: tap its new center
        </span>
      ) : null}
      <span className="mx-1 hidden h-7 w-px bg-slate-200 sm:block" />
      <div className="flex items-center rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={onZoomOut}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-white"
          aria-label="Zoom out"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="min-w-12 text-center text-xs font-black text-slate-600">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-white"
          aria-label="Zoom in"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
      </div>
      <button
        type="button"
        onClick={onFinish}
        className="ml-auto inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white"
      >
        <Check className="h-4 w-4" /> Done editing
      </button>
    </div>
  );
}

function LocationItemsEditor({ items, locationId, onChange }) {
  const [query, setQuery] = useState("");
  const selectedItems = useMemo(
    () => normalizeYardLocationItems(items),
    [items],
  );
  const selectedNumbers = useMemo(
    () => new Set(selectedItems.map((item) => item.itemNumber.toLowerCase())),
    [selectedItems],
  );
  const matchingItems = useMemo(() => {
    const normalizedQuery = normalizeItemSearch(query);
    if (!normalizedQuery) return [];

    return YARD_ITEM_CATALOG
      .filter((item) => !selectedNumbers.has(String(item.itemNumber).toLowerCase()))
      .filter((item) =>
        [item.itemNumber, item.description, item.groupSection, item.brand].some(
          (value) => normalizeItemSearch(value).includes(normalizedQuery),
        ),
      )
      .sort((firstItem, secondItem) => {
        const firstStarts = normalizeItemSearch(firstItem.itemNumber).startsWith(
          normalizedQuery,
        );
        const secondStarts = normalizeItemSearch(secondItem.itemNumber).startsWith(
          normalizedQuery,
        );
        if (firstStarts !== secondStarts) return firstStarts ? -1 : 1;
        return String(firstItem.itemNumber).localeCompare(
          String(secondItem.itemNumber),
          "en-US",
          { numeric: true, sensitivity: "base" },
        );
      })
      .slice(0, 8);
  }, [query, selectedNumbers]);

  useEffect(() => setQuery(""), [locationId]);

  function addItem(item) {
    onChange(
      normalizeYardLocationItems([
        ...selectedItems,
        {
          itemNumber: item.itemNumber,
          description: item.description,
          groupSection: item.groupSection,
        },
      ]),
    );
    setQuery("");
  }

  function removeItem(itemNumber) {
    onChange(selectedItems.filter((item) => item.itemNumber !== itemNumber));
  }

  return (
    <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-blue-700">
            Items stored here
          </p>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            Search the catalog and select every item assigned to this location.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-blue-600 px-2.5 py-1 text-xs font-black text-white">
          {selectedItems.length}
        </span>
      </div>

      {selectedItems.length ? (
        <div className="mt-3 max-h-52 space-y-2 overflow-y-auto pr-1">
          {selectedItems.map((item) => (
            <div
              key={item.itemNumber}
              className="flex items-start gap-2 rounded-xl border border-blue-100 bg-white p-2.5 shadow-sm"
            >
              <Package className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black text-slate-950">
                  Item {item.itemNumber}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-4 text-slate-500">
                  {item.description || "No description provided"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => removeItem(item.itemNumber)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                aria-label={`Remove item ${item.itemNumber}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-dashed border-blue-200 bg-white/70 px-3 py-4 text-center text-xs font-bold text-slate-500">
          No item numbers assigned yet.
        </div>
      )}

      <div className="relative mt-3">
        <Search
          className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
          aria-hidden="true"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search item # or description..."
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm font-bold text-slate-950 outline-none placeholder:font-semibold placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      </div>

      {query.trim() ? (
        <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {matchingItems.length ? (
            matchingItems.map((item) => (
              <button
                key={item.itemNumber}
                type="button"
                onClick={() => addItem(item)}
                className="flex w-full items-start gap-3 border-b border-slate-100 px-3 py-2.5 text-left last:border-0 hover:bg-blue-50"
              >
                <span className="shrink-0 rounded-lg bg-slate-950 px-2 py-1 text-xs font-black text-white">
                  {item.itemNumber}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-black leading-4 text-slate-900">
                    {item.description || "No description provided"}
                  </span>
                  {item.groupSection ? (
                    <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                      {item.groupSection}
                    </span>
                  ) : null}
                </span>
                <Plus className="ml-auto mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
              </button>
            ))
          ) : (
            <p className="px-3 py-3 text-xs font-bold text-slate-500">
              No unassigned catalog items match “{query.trim()}”.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function LocationEditor({
  canManage,
  location,
  onDelete,
  onMove,
  onSave,
  onUploadPhoto,
  saving,
}) {
  const [draft, setDraft] = useState(location || null);

  useEffect(() => {
    setDraft(location || null);
  }, [location]);

  if (!draft) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
        <MapPinned aria-hidden="true" className="h-10 w-10 text-slate-300" />
        <p className="mt-4 text-sm font-black text-slate-900">Select a yard location</p>
        <p className="mt-1 max-w-xs text-sm font-semibold text-slate-500">
          Select a zone to see its material photo, name, and yard notes.
        </p>
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      {draft.photoUrl ? (
        <img
          src={draft.photoUrl}
          alt={draft.name}
          className="h-48 w-full rounded-xl border border-slate-200 object-cover"
        />
      ) : (
        <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50">
          <ImageIcon aria-hidden="true" className="h-9 w-9 text-slate-300" />
        </div>
      )}

      {canManage ? (
        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">
              Location name
            </span>
            <input
              value={draft.name || ""}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-bold text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="block">
            <span className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">
              Material / category
            </span>
            <input
              value={draft.category || ""}
              onChange={(event) =>
                setDraft({ ...draft, category: event.target.value })
              }
              placeholder="Example: 2x4 lumber"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-bold text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <LocationItemsEditor
            items={draft.items}
            locationId={draft.id}
            onChange={(items) => setDraft({ ...draft, items })}
          />
          <label className="block">
            <span className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">
              Yard notes
            </span>
            <textarea
              value={draft.notes || ""}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              rows={3}
              placeholder="What is stored here, access notes, or replenishment details..."
              className="mt-1.5 w-full resize-none rounded-xl border border-slate-300 px-3 py-2.5 font-semibold text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-50">
              <Camera aria-hidden="true" className="h-4 w-4" />
              {draft.photoUrl ? "Replace photo" : "Take photo"}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onUploadPhoto(draft, file);
                  event.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => onMove(draft)}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-50"
            >
              <Move aria-hidden="true" className="h-4 w-4" /> Move zone
            </button>
          </div>
          <button
            type="button"
            disabled={saving || !draft.name?.trim()}
            onClick={() => onSave(draft)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-sm font-black text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save aria-hidden="true" className="h-4 w-4" />
            {saving ? "Saving..." : "Save yard location"}
          </button>
          <button
            type="button"
            onClick={() => onDelete(draft)}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-black text-red-600 hover:bg-red-50"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" /> Remove location
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-blue-700">
            {draft.category || "Material"}
          </p>
          <h2 className="mt-1 text-xl font-black text-slate-950">{draft.name}</h2>
          {normalizeYardLocationItems(draft.items).length ? (
            <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-3">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-blue-700">
                {normalizeYardLocationItems(draft.items).length} item
                {normalizeYardLocationItems(draft.items).length === 1 ? "" : "s"} stored here
              </p>
              <div className="mt-2 space-y-2">
                {normalizeYardLocationItems(draft.items).map((item) => (
                  <div key={item.itemNumber} className="flex items-start gap-2">
                    <Package className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                    <p className="min-w-0 text-xs font-semibold leading-4 text-slate-600">
                      <strong className="font-black text-slate-950">{item.itemNumber}</strong>
                      {item.description ? ` · ${item.description}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <p className="mt-3 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-600">
            {draft.notes || "No yard notes have been added yet."}
          </p>
        </div>
      )}
    </section>
  );
}

export default function YardMapPage({ canManage = false }) {
  const [locations, setLocations] = useState([]);
  const [draftZone, setDraftZone] = useState(null);
  const [settings, setSettings] = useState({
    north: 43.63395,
    south: 43.63145,
    west: -116.2282,
    east: -116.2243,
  });
  const [draftSettings, setDraftSettings] = useState(settings);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [addLocationMode, setAddLocationMode] = useState(false);
  const [moveLocationId, setMoveLocationId] = useState("");
  const [calibrationTapMode, setCalibrationTapMode] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [mapZoom, setMapZoom] = useState(1);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileMapSearch, setMobileMapSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [gpsState, setGpsState] = useState({
    status: "idle",
    position: null,
    error: "",
  });
  const [message, setMessage] = useState("");
  const watchIdRef = useRef(null);

  useEffect(() =>
    subscribeToYardLocations(setLocations, (error) =>
      setMessage(
        error?.code === "permission-denied"
          ? "Yard locations are waiting for the updated Firestore permissions to be published."
          : error?.message || "Yard locations could not be loaded.",
      ),
    ), []);

  useEffect(() =>
    subscribeToYardMapSettings((nextSettings) => {
      setSettings(nextSettings);
      setDraftSettings(nextSettings);
    }, (error) => setMessage(
      error?.code === "permission-denied"
        ? "Yard-map settings are waiting for the updated Firestore permissions to be published."
        : error?.message || "Yard map settings could not be loaded.",
    )), []);

  useEffect(() => {
    const startTimer = window.setTimeout(() => {
      beginGpsWatch(watchIdRef, setGpsState);
    }, 0);

    return () => {
      window.clearTimeout(startTimer);
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) {
      setFullScreen(true);
    }
  }, []);

  const mapLocations = useMemo(
    () => (draftZone ? [...locations, draftZone] : locations),
    [draftZone, locations],
  );
  const selectedLocation = useMemo(
    () =>
      (draftZone?.id === selectedLocationId ? draftZone : null) ||
      locations.find((location) => location.id === selectedLocationId) ||
      null,
    [draftZone, locations, selectedLocationId],
  );
  const mobileSearchResults = useMemo(() => {
    const query = normalizeItemSearch(mobileMapSearch);
    const searchableLocations = query
      ? mapLocations.filter((location) => {
          const itemText = normalizeYardLocationItems(location.items)
            .map((item) => `${item.itemNumber} ${item.description}`)
            .join(" ");
          return normalizeItemSearch(
            `${location.name} ${location.category} ${location.notes} ${itemText}`,
          ).includes(query);
        })
      : mapLocations;
    return searchableLocations.slice(0, 10);
  }, [mapLocations, mobileMapSearch]);
  const calibrationPoints = useMemo(
    () => normalizeCalibrationPoints(settings),
    [settings],
  );
  const draftCalibrationPoints = useMemo(
    () => normalizeCalibrationPoints(draftSettings),
    [draftSettings],
  );
  const calibrationReady = calibrationPoints.length >= 2;
  const lowAccuracyCalibrationPoints = useMemo(
    () =>
      calibrationPoints.filter((point) => {
        const accuracyFeet = Number(point.accuracyFeet);
        return (
          Number.isFinite(accuracyFeet) &&
          accuracyFeet > MAX_CALIBRATION_ACCURACY_FEET
        );
      }),
    [calibrationPoints],
  );
  const gpsAccuracyFeet = gpsState.position?.coords?.accuracy
    ? gpsState.position.coords.accuracy * 3.28084
    : 0;
  const gpsIsPrecise =
    gpsState.status === "tracking" &&
    gpsAccuracyFeet > 0 &&
    gpsAccuracyFeet <= MAX_PRECISE_GPS_ACCURACY_FEET;
  const gpsMapPosition = useMemo(
    () =>
      gpsState.position
        ? getGpsMapPosition(gpsState.position, settings)
        : null,
    [gpsState.position, settings],
  );
  const editAction = calibrationTapMode
    ? "calibrate"
    : moveLocationId
      ? "move"
      : addLocationMode
        ? "add"
        : "select";
  const gpsIsActive = gpsState.status === "locating" || gpsState.status === "tracking";
  const gpsButtonLabel =
    gpsState.status === "tracking"
      ? "Live GPS tracking"
      : gpsState.status === "locating"
        ? "Finding your location..."
        : "Locate me";

  function clearEditAction() {
    setAddLocationMode(false);
    setMoveLocationId("");
    setCalibrationTapMode(false);
  }

  function beginEditing() {
    clearEditAction();
    setEditMode(true);
    setFullScreen(true);
    setMessage("Edit mode is open. Select an existing pin or add a new material location.");
  }

  function finishEditing() {
    clearEditAction();
    setEditMode(false);
    setMessage("Yard map editing finished.");
  }

  function setMapZoomLevel(nextZoom) {
    setMapZoom(
      Math.max(
        MIN_MAP_ZOOM,
        Math.min(MAX_MAP_ZOOM, Number(Number(nextZoom).toFixed(3)) || 1),
      ),
    );
  }

  function changeMapZoom(amount) {
    setMapZoom((currentZoom) =>
      Math.max(
        MIN_MAP_ZOOM,
        Math.min(MAX_MAP_ZOOM, Number((currentZoom + amount).toFixed(2))),
      ),
    );
  }

  function selectMapLocation(location) {
    setSelectedLocationId(location.id);
    setMobileSheetExpanded(false);
    setMobileSearchOpen(false);
  }

  function startGps() {
    beginGpsWatch(watchIdRef, setGpsState);
  }

  async function handleMapClick(event) {
    if (
      !canManage ||
      (!moveLocationId && !calibrationTapMode)
    ) return;
    const position = getMapPosition(event);

    try {
      setSaving(true);
      if (calibrationTapMode) {
        if (!gpsState.position) {
          setCalibrationTapMode(false);
          setMessage("Turn on GPS before matching your current spot to the map.");
          return;
        }

        const accuracyFeet =
          (gpsState.position.coords.accuracy || 0) * 3.28084;
        const isPreciseReference =
          accuracyFeet > 0 &&
          accuracyFeet <= MAX_CALIBRATION_ACCURACY_FEET;
        if (!isPreciseReference) {
          const saveApproximateReference = window.confirm(
            `GPS is currently ±${Math.round(
              accuracyFeet,
            )} ft. Save this exact map landmark as an approximate GPS reference anyway?\n\nThe point will stay on the yard drawing, but live positioning will prefer a phone reading captured outdoors at ±${MAX_CALIBRATION_ACCURACY_FEET} ft or better.`,
          );
          if (!saveApproximateReference) {
            setMessage(
              `Back Door was not saved yet. GPS sampling is still running; try again when accuracy improves to ±${MAX_CALIBRATION_ACCURACY_FEET} ft or better.`,
            );
            return;
          }
        }

        const currentPoints = normalizeCalibrationPoints(draftSettings);
        const suggestedLabel =
          currentPoints.length === 0
            ? "Retail Store Front"
            : currentPoints.length === 1
              ? "Back Yard Landmark"
              : `Reference ${currentPoints.length + 1}`;
        const label = window.prompt(
          "Name this GPS reference point. Use a landmark everyone can identify.",
          suggestedLabel,
        )?.trim();
        if (!label) {
          setCalibrationTapMode(false);
          setMessage("GPS reference was not saved.");
          return;
        }

        const point = {
          id: `gps-reference-${Date.now()}`,
          label,
          x: Number(position.x.toFixed(4)),
          y: Number(position.y.toFixed(4)),
          latitude: Number(gpsState.position.coords.latitude),
          longitude: Number(gpsState.position.coords.longitude),
          accuracyFeet: Number(accuracyFeet.toFixed(1)),
          quality: isPreciseReference ? "precise" : "approximate",
          capturedAt: new Date().toISOString(),
        };
        const nextPoints = [...currentPoints, point];
        const nextSettings = {
          ...draftSettings,
          calibrationVersion: 2,
          calibrationPoints: nextPoints,
        };
        setSettings(nextSettings);
        setDraftSettings(nextSettings);
        await saveYardMapSettings(nextSettings);
        setCalibrationTapMode(false);
        const accuracyWarning =
          !isPreciseReference
            ? ` This map landmark was saved, but its GPS reading is approximate (±${Math.round(
                accuracyFeet,
              )} ft). Capture the same landmark again from a phone outdoors at ±${MAX_CALIBRATION_ACCURACY_FEET} ft or better for precise live positioning.`
            : "";
        setMessage(
          nextPoints.length === 1
            ? `${label} saved. Move to a distant landmark and add one more GPS reference before using Locate me.${accuracyWarning}`
            : nextPoints.length === 2
              ? `${label} saved. GPS orientation is ready. A third point improves accuracy.${accuracyWarning}`
              : `${label} saved. Yard GPS now uses ${nextPoints.length} reference points.${accuracyWarning}`,
        );
        return;
      }

      if (moveLocationId) {
        await updateYardLocation(moveLocationId, position);
        setMoveLocationId("");
        setMessage("Yard pin moved.");
        return;
      }

    } catch (error) {
      setMessage(error?.message || "The yard location could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function drawYardZone(zone) {
    if (!canManage || !addLocationMode) return;
    setAddLocationMode(false);
    const nextDraftZone = {
      id: `yard-zone-draft-${Date.now()}`,
      name: "",
      category: "",
      notes: "",
      items: [],
      photoUrl: "",
      photoPath: "",
      ...zone,
      isDraft: true,
    };
    setDraftZone(nextDraftZone);
    setSelectedLocationId(nextDraftZone.id);
    setMobileSheetExpanded(true);
    setMessage("Zone drawn. Give it a name, then choose Save yard location.");
  }

  async function saveLocation(location) {
    try {
      setSaving(true);
      if (location.isDraft) {
        const newLocation = await createYardLocation({
          ...location,
          name: location.name.trim(),
          category: location.category?.trim() || "Material",
          notes: location.notes?.trim() || "",
          items: normalizeYardLocationItems(location.items),
        });
        setLocations((currentLocations) =>
          currentLocations.some((candidate) => candidate.id === newLocation.id)
            ? currentLocations
            : [...currentLocations, newLocation],
        );
        setDraftZone(null);
        setSelectedLocationId(newLocation.id);
        setMessage("Yard location saved.");
        return;
      }
      await updateYardLocation(location.id, {
        name: location.name.trim(),
        category: location.category?.trim() || "Material",
        notes: location.notes?.trim() || "",
        items: normalizeYardLocationItems(location.items),
      });
      setMessage("Yard location saved.");
    } catch (error) {
      setMessage(error?.message || "The yard location could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteLocation(location) {
    if (location.isDraft) {
      setDraftZone(null);
      setSelectedLocationId("");
      setMessage("Unsaved yard zone canceled.");
      return;
    }
    if (!window.confirm(`Remove ${location.name} from the yard map?`)) return;
    try {
      setSaving(true);
      await removeYardLocation(location);
      setSelectedLocationId("");
      setMessage("Yard location removed.");
    } catch (error) {
      setMessage(error?.message || "The yard location could not be removed.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadLocationPhoto(location, file) {
    if (location.isDraft) {
      setMessage("Name and save the yard zone before adding its material photo.");
      return;
    }
    try {
      setSaving(true);
      const photo = await uploadYardLocationPhoto(location.id, file);
      await updateYardLocation(location.id, {
        photoUrl: photo.url,
        photoPath: photo.path,
      });
      setMessage("Material photo saved.");
    } catch (error) {
      setMessage(error?.message || "The material photo could not be uploaded.");
    } finally {
      setSaving(false);
    }
  }

  async function removeCalibrationPoint(pointId) {
    try {
      setSaving(true);
      const nextPoints = normalizeCalibrationPoints(draftSettings).filter(
        (point) => point.id !== pointId,
      );
      const nextSettings = {
        ...draftSettings,
        calibrationVersion: 2,
        calibrationPoints: nextPoints,
      };
      setDraftSettings(nextSettings);
      await saveYardMapSettings(nextSettings);
      setMessage(
        nextPoints.length >= 2
          ? `GPS calibration now uses ${nextPoints.length} reference points.`
          : "Reference removed. Add at least two distant GPS references before using Locate me.",
      );
    } catch (error) {
      setMessage(error?.message || "The GPS reference could not be removed.");
    } finally {
      setSaving(false);
    }
  }

  async function saveCalibration() {
    const normalizedSettings = {
      ...draftSettings,
      north: Number(draftSettings.north),
      south: Number(draftSettings.south),
      west: Number(draftSettings.west),
      east: Number(draftSettings.east),
      calibrationVersion: 2,
      calibrationPoints: normalizeCalibrationPoints(draftSettings),
    };
    delete normalizedSettings.updatedAt;
    const boundaries = [
      normalizedSettings.north,
      normalizedSettings.south,
      normalizedSettings.west,
      normalizedSettings.east,
    ];
    if (
      !boundaries.every(Number.isFinite) ||
      normalizedSettings.north <= normalizedSettings.south ||
      normalizedSettings.east <= normalizedSettings.west
    ) {
      setMessage("Enter valid north, south, east, and west GPS boundaries.");
      return;
    }

    try {
      setSaving(true);
      await saveYardMapSettings(normalizedSettings);
      setMessage("GPS calibration saved.");
    } catch (error) {
      setMessage(error?.message || "GPS calibration could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function centerCalibrationOnCurrentPosition() {
    if (!gpsState.position) return;
    const latitudeSpan = Number(draftSettings.north) - Number(draftSettings.south);
    const longitudeSpan = Number(draftSettings.east) - Number(draftSettings.west);
    setDraftSettings({
      ...draftSettings,
      north: gpsState.position.coords.latitude + latitudeSpan / 2,
      south: gpsState.position.coords.latitude - latitudeSpan / 2,
      east: gpsState.position.coords.longitude + longitudeSpan / 2,
      west: gpsState.position.coords.longitude - longitudeSpan / 2,
    });
  }

  function renderMapCanvas({ fillViewport = false } = {}) {
    return (
      <YardMapCanvas
        editMode={editMode}
        calibrationPoints={draftCalibrationPoints}
        drawZoneMode={addLocationMode}
        calibrationTapMode={calibrationTapMode}
        fillViewport={fillViewport}
        gpsPosition={gpsMapPosition}
        gpsAccuracy={gpsAccuracyFeet}
        gpsIsPrecise={gpsIsPrecise}
        locations={mapLocations}
        moveLocationId={moveLocationId}
        onMapClick={handleMapClick}
        onDrawZone={drawYardZone}
        onSelectLocation={selectMapLocation}
        onZoomChange={setMapZoomLevel}
        onZoomIn={() => changeMapZoom(0.25)}
        onZoomOut={() => changeMapZoom(-0.25)}
        selectedLocationId={selectedLocationId}
        zoom={mapZoom}
      />
    );
  }

  const editToolbar = editMode ? (
    <YardEditToolbar
      action={editAction}
      canCalibrate={Boolean(gpsState.position)}
      onAdd={() => {
        setAddLocationMode(true);
        setMoveLocationId("");
        setCalibrationTapMode(false);
        setMessage("Click and drag a rectangle around the material area.");
      }}
      onCalibrate={() => {
        setCalibrationTapMode(true);
        setAddLocationMode(false);
        setMoveLocationId("");
        setMessage(
          "Stand at a known landmark, then tap that exact point on the drawing. Repeat from a distant second landmark; three references gives the best accuracy.",
        );
      }}
      onFinish={finishEditing}
      onSelect={clearEditAction}
      onZoomIn={() => changeMapZoom(0.25)}
      onZoomOut={() => changeMapZoom(-0.25)}
      saving={saving}
      zoom={mapZoom}
    />
  ) : null;

  return (
    <PageContainer className="max-w-[1800px] pb-24 sm:pb-8">
      <div className="hidden sm:block">
        <Breadcrumbs items={["Yard", "Yard Map"]} />
      </div>
      <div className="mt-1 flex flex-col gap-3 sm:mt-4 sm:gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.22em] text-red-500 sm:text-sm sm:tracking-[0.24em]">
            Yard · Material locations
          </p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950 sm:mt-2 sm:text-5xl">
            Walkable Yard Map
          </h1>
          <p className="mt-1 max-w-3xl text-sm font-semibold text-slate-500 sm:mt-3 sm:text-lg">
            See where materials live, open a location photo, and use your device GPS while walking the yard.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={startGps}
            className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-black shadow-sm sm:px-4 ${
              gpsIsActive
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-white text-slate-800"
            }`}
          >
            {gpsIsActive ? (
              <LocateFixed aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Crosshair aria-hidden="true" className="h-4 w-4" />
            )}
            {gpsButtonLabel}
          </button>
          {canManage ? (
            <button
              type="button"
              onClick={editMode ? finishEditing : beginEditing}
              className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-black shadow-sm sm:px-4 ${
                editMode
                  ? "border-red-500 bg-red-500 text-white"
                  : "border-slate-200 bg-white text-slate-800"
              }`}
            >
              {editMode ? <Check className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
              {editMode ? "Finish editing" : "Edit yard map"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setFullScreen(true)}
            className="group col-span-2 inline-flex min-h-12 items-center justify-center gap-3 overflow-hidden rounded-xl bg-slate-950 pr-4 text-sm font-black text-white shadow-lg sm:col-auto sm:justify-start"
          >
            <img src={YARD_MAP_URL} alt="" className="hidden h-12 w-16 object-cover sm:block" />
            <Expand aria-hidden="true" className="h-4 w-4" /> View map
          </button>
        </div>
      </div>

      {message ? (
        <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage("")} aria-label="Dismiss message">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      {gpsState.error ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
          {gpsState.error}
        </div>
      ) : null}
      {gpsState.status === "tracking" && !calibrationReady ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
          GPS is on, but this drawing is not calibrated yet, so no location marker is shown. Open Edit yard map, choose Match GPS, and save two distant reference points.
        </div>
      ) : null}
      {gpsState.status === "tracking" && calibrationReady && !gpsIsPrecise ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
          Live GPS is currently ±{Math.round(gpsAccuracyFeet || 0)} ft. Precise
          yard positioning targets ±{MAX_PRECISE_GPS_ACCURACY_FEET} ft or
          better. You can still save the exact map landmark as approximate,
          then capture it again from a phone outdoors to improve live
          positioning.
        </div>
      ) : null}
      {lowAccuracyCalibrationPoints.length > 0 ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
          {lowAccuracyCalibrationPoints.length} saved GPS reference
          {lowAccuracyCalibrationPoints.length === 1 ? " is" : "s are"}
          {" "}approximate. The map landmarks remain saved, while live yard
          positioning automatically prefers references captured at ±
          {MAX_CALIBRATION_ACCURACY_FEET} ft or better.
        </div>
      ) : null}
      {gpsState.status === "tracking" && gpsMapPosition && !gpsMapPosition.isInside ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
          GPS is working, but your position is outside the calibrated yard drawing. Add another GPS reference near this part of the yard in Edit mode.
        </div>
      ) : null}

      {editMode && !fullScreen ? <div className="mt-5">{editToolbar}</div> : null}

      <div className="mt-3 grid gap-5 sm:mt-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:rounded-3xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3 py-2.5 sm:px-5 sm:py-4">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-red-500 sm:text-xs sm:tracking-[0.2em]">Live yard view</p>
              <h2 className="text-lg font-black text-slate-950 sm:mt-1 sm:text-2xl">Capital Lumber yard</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wider text-slate-600">
              {locations.length} {locations.length === 1 ? "location" : "locations"}
            </span>
          </div>
          {renderMapCanvas()}
        </section>
        <div className="hidden space-y-5 xl:block">
          <LocationEditor
            canManage={canManage && editMode}
            location={selectedLocation}
            onDelete={deleteLocation}
            onMove={(location) => {
              setMoveLocationId(location.id);
              setAddLocationMode(false);
              setCalibrationTapMode(false);
              setMessage("Tap the new center of this yard zone.");
            }}
            onSave={saveLocation}
            onUploadPhoto={uploadLocationPhoto}
            saving={saving}
          />

          {canManage && editMode ? (
            <CalibrationReferencePanel
              points={draftCalibrationPoints}
              onRemove={removeCalibrationPoint}
              saving={saving}
            />
          ) : null}

          {canManage && editMode ? (
            <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
              <summary className="cursor-pointer list-none p-5">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">
                  Advanced GPS settings
                </p>
                <p className="mt-1 text-sm font-bold text-slate-700">
                  Reference points handle rotation. These boundaries are only a fallback.
                </p>
              </summary>
              <div className="border-t border-slate-200 p-5 pt-4">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["north", "North latitude"],
                    ["south", "South latitude"],
                    ["west", "West longitude"],
                    ["east", "East longitude"],
                  ].map(([key, label]) => (
                    <label key={key} className="block">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</span>
                      <input
                        type="number"
                        step="0.00001"
                        value={draftSettings[key] ?? ""}
                        onChange={(event) =>
                          setDraftSettings({ ...draftSettings, [key]: event.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-bold"
                      />
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!gpsState.position}
                  onClick={centerCalibrationOnCurrentPosition}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-black text-slate-700 disabled:opacity-40"
                >
                  <Crosshair className="h-4 w-4" /> Center on my GPS
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={saveCalibration}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-black text-white disabled:opacity-40"
                >
                  <Save className="h-4 w-4" /> Save GPS calibration
                </button>
              </div>
            </details>
          ) : null}
        </div>
      </div>

      {fullScreen ? (
        <div className="fixed inset-0 z-[140] flex flex-col bg-slate-950/95 sm:p-4">
          <header
            className="relative z-[180] flex items-center justify-between gap-2 bg-white px-3 pb-2 shadow-xl sm:mb-3 sm:gap-3 sm:rounded-2xl sm:px-4 sm:py-3"
            style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
          >
            <div className="flex items-center gap-3">
              <img src={YARD_MAP_URL} alt="" className="hidden h-11 w-16 rounded-lg border object-cover sm:block" />
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-red-500 sm:block">Yard map</p>
                <p className="truncate text-xs font-black text-slate-950 sm:text-base">
                  <span className="sm:hidden">Pinch to zoom · drag to move</span>
                  <span className="hidden sm:inline">Tap a zone for material details</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileSearchOpen((isOpen) => !isOpen)}
                className={`flex h-11 w-11 items-center justify-center rounded-xl border sm:hidden ${
                  mobileSearchOpen
                    ? "border-blue-300 bg-blue-50 text-blue-700"
                    : "border-slate-200 text-slate-800"
                }`}
                aria-label="Search yard locations and material"
              >
                <Search className="h-5 w-5" />
              </button>
              {canManage ? (
                <button
                  type="button"
                  onClick={editMode ? finishEditing : beginEditing}
                  className={`flex h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-black ${
                    editMode
                      ? "bg-emerald-600 text-white"
                      : "border border-slate-200 text-slate-800"
                  }`}
                >
                  {editMode ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Edit3 className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">{editMode ? "Finish editing" : "Edit map"}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={startGps}
                className={`flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-black ${
                  gpsIsActive
                    ? "border-blue-200 bg-blue-50 text-blue-700"
                    : "border-slate-200 text-slate-800"
                }`}
                aria-label={gpsButtonLabel}
              >
                {gpsIsActive ? (
                  <LocateFixed className="h-4 w-4" />
                ) : (
                  <Crosshair className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {gpsState.status === "tracking"
                    ? "Live GPS"
                    : gpsState.status === "locating"
                      ? "Locating..."
                      : "Locate me"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFullScreen(false);
                  setMobileSearchOpen(false);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200"
                aria-label="Close full screen yard map"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>
          {mobileSearchOpen ? (
            <div className="absolute inset-x-3 top-[70px] z-[175] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:hidden">
              <label className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5">
                <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <input
                  autoFocus
                  value={mobileMapSearch}
                  onChange={(event) => setMobileMapSearch(event.target.value)}
                  placeholder="Search item # or yard location"
                  className="min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-950 outline-none placeholder:text-slate-400"
                />
                {mobileMapSearch ? (
                  <button
                    type="button"
                    onClick={() => setMobileMapSearch("")}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100"
                    aria-label="Clear yard map search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </label>
              <div className="max-h-[44svh] overflow-y-auto p-1.5">
                {mobileSearchResults.length ? (
                  mobileSearchResults.map((location) => {
                    const storedItems = normalizeYardLocationItems(location.items);
                    return (
                      <button
                        type="button"
                        key={location.id}
                        onClick={() => selectMapLocation(location)}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left hover:bg-slate-50"
                      >
                        {location.photoUrl ? (
                          <img src={location.photoUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                        ) : (
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                            <MapPinned className="h-5 w-5" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-black text-slate-950">
                            {location.name || "New material zone"}
                          </span>
                          <span className="block truncate text-xs font-semibold text-slate-500">
                            {storedItems.length
                              ? storedItems.slice(0, 2).map((item) => item.itemNumber).join(" · ")
                              : location.category || "Yard location"}
                          </span>
                        </span>
                        <Navigation className="h-4 w-4 shrink-0 text-blue-600" />
                      </button>
                    );
                  })
                ) : (
                  <p className="px-3 py-5 text-center text-sm font-bold text-slate-500">
                    No yard location or item matches that search.
                  </p>
                )}
              </div>
            </div>
          ) : null}
          {editMode ? <div className="mb-3">{editToolbar}</div> : null}
          {message ? (
            <div className="mx-2 mb-3 flex items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-900 shadow-lg sm:mx-0">
              <span>{message}</span>
              <button
                type="button"
                onClick={() => setMessage("")}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-blue-100"
                aria-label="Dismiss map message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}
          {gpsState.error ? (
            <div className="mx-2 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950 shadow-lg sm:mx-0">
              {gpsState.error}
            </div>
          ) : null}
          <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-h-0 overflow-hidden bg-white p-0 sm:rounded-2xl sm:p-2">{renderMapCanvas({ fillViewport: true })}</div>
            <div className="hidden min-h-0 space-y-3 overflow-auto rounded-2xl bg-white p-3 xl:block">
              <LocationEditor
                canManage={canManage && editMode}
                location={selectedLocation}
                onDelete={deleteLocation}
                onMove={(location) => {
                  setMoveLocationId(location.id);
                  setAddLocationMode(false);
                  setCalibrationTapMode(false);
                  setMessage("Tap the new center of this yard zone.");
                }}
                onSave={saveLocation}
                onUploadPhoto={uploadLocationPhoto}
                saving={saving}
              />
              {canManage && editMode ? (
                <CalibrationReferencePanel
                  points={draftCalibrationPoints}
                  onRemove={removeCalibrationPoint}
                  saving={saving}
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {selectedLocation ? (
        <div
          className={`fixed inset-x-0 bottom-0 z-[190] rounded-t-3xl border-t border-slate-200 bg-white shadow-[0_-18px_45px_rgba(15,23,42,0.28)] transition-[max-height] duration-200 xl:hidden ${
            mobileSheetExpanded
              ? "max-h-[70svh] overflow-y-auto"
              : "max-h-[102px] overflow-hidden"
          }`}
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="sticky top-0 z-10 bg-white/95 px-3 pb-2 pt-2 backdrop-blur">
            <span className="mx-auto mb-2 block h-1 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center gap-2 rounded-2xl px-1">
              <button
                type="button"
                onClick={() => setMobileSheetExpanded((isExpanded) => !isExpanded)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                aria-expanded={mobileSheetExpanded}
              >
              {selectedLocation.photoUrl ? (
                <img
                  src={selectedLocation.photoUrl}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <MapPinned className="h-5 w-5" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-red-500">
                  {selectedLocation.category || "Yard location"}
                </span>
                <span className="block truncate text-base font-black text-slate-950">
                  {selectedLocation.name || "New material zone"}
                </span>
                <span className="block truncate text-xs font-bold text-slate-500">
                  {normalizeYardLocationItems(selectedLocation.items).length
                    ? `${normalizeYardLocationItems(selectedLocation.items).length} item${normalizeYardLocationItems(selectedLocation.items).length === 1 ? "" : "s"} stored here`
                    : "Tap for location details"}
                </span>
              </span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                {mobileSheetExpanded ? (
                  <ChevronDown className="h-5 w-5" />
                ) : (
                  <ChevronUp className="h-5 w-5" />
                )}
              </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedLocationId("");
                  setMobileSheetExpanded(false);
                }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700"
                aria-label="Close yard location details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          {mobileSheetExpanded ? (
            <div className="px-2 pb-3">
              <LocationEditor
                canManage={canManage && editMode}
                location={selectedLocation}
                onDelete={deleteLocation}
                onMove={(location) => {
                  setMoveLocationId(location.id);
                  setAddLocationMode(false);
                  setCalibrationTapMode(false);
                  setSelectedLocationId("");
                  setMobileSheetExpanded(false);
                  setMessage("Tap the new center of this yard zone.");
                }}
                onSave={saveLocation}
                onUploadPhoto={uploadLocationPhoto}
                saving={saving}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </PageContainer>
  );
}
