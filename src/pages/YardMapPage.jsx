import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Crosshair,
  Edit3,
  Expand,
  Image as ImageIcon,
  LocateFixed,
  MapPinned,
  MousePointer2,
  Move,
  Navigation,
  Plus,
  Save,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import PageContainer from "../components/PageContainer";
import {
  createYardLocation,
  removeYardLocation,
  saveYardMapSettings,
  subscribeToYardLocations,
  subscribeToYardMapSettings,
  updateYardLocation,
  uploadYardLocationPhoto,
} from "../utils/yardMapStorage";

const YARD_MAP_URL = "/yard/final-yard.png";

function clampPercentage(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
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
  const calibrationPoints = normalizeCalibrationPoints(settings);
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
        xValues[rowIndex] += row[rowIndex] * reference.x;
        yValues[rowIndex] += row[rowIndex] * reference.y;
        for (let columnIndex = 0; columnIndex < 3; columnIndex += 1) {
          normalMatrix[rowIndex][columnIndex] +=
            row[rowIndex] * row[columnIndex];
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

function LivePositionMarker({ gpsPosition, accuracy }) {
  if (!gpsPosition?.isInside) {
    return null;
  }

  return (
    <div
      className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${gpsPosition.x}%`, top: `${gpsPosition.y}%` }}
    >
      <span className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-blue-500/30" />
      <span className="relative flex h-7 w-7 items-center justify-center rounded-full border-4 border-white bg-blue-600 shadow-xl">
        <Navigation aria-hidden="true" className="h-3.5 w-3.5 fill-white text-white" />
      </span>
      <span className="absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-blue-700 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white shadow-lg">
        You are here{accuracy ? ` · ±${Math.round(accuracy)} ft` : ""}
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
  locations,
  moveLocationId,
  onMapClick,
  onDrawZone,
  onSelectLocation,
  selectedLocationId,
  zoom = 1,
}) {
  const [drawStart, setDrawStart] = useState(null);
  const [drawCurrent, setDrawCurrent] = useState(null);
  const drawPointerIdRef = useRef(null);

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
    if (!drawZoneMode || drawPointerIdRef.current !== event.pointerId || !drawStart) {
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
    <div className="h-full overflow-auto rounded-2xl bg-slate-100 p-2 sm:p-3">
      <div
        className={`relative mx-auto overflow-hidden rounded-xl border border-slate-300 bg-white shadow-inner ${
          moveLocationId || calibrationTapMode
            ? "cursor-crosshair"
            : "cursor-default"
        }`}
        style={{
          width: `${Math.round(zoom * 100)}%`,
          minWidth: `${Math.round(760 * zoom)}px`,
          touchAction: drawZoneMode ? "none" : "auto",
        }}
        onClick={(event) => {
          if (!drawZoneMode) onMapClick(event);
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
          className="block h-auto w-full select-none"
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
            onSelect={onSelectLocation}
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
        />
      </div>
    </div>
  );
}

function CalibrationReferencePanel({ points, onRemove, saving }) {
  const isReady = points.length >= 2;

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
          {isReady ? `${points.length} ready` : `${points.length}/2 minimum`}
        </span>
      </div>
      <p className="mt-3 text-xs font-semibold leading-relaxed text-slate-600">
        Repeat at a second landmark far away from the first. A third reference gives the best accuracy across the whole yard.
      </p>
      {points.length ? (
        <div className="mt-3 space-y-2">
          {points.map((point, index) => (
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
                  {point.accuracyFeet ? ` · ±${Math.round(point.accuracyFeet)} ft` : ""}
                </p>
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
          ))}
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

  useEffect(() => () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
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
  const calibrationPoints = useMemo(
    () => normalizeCalibrationPoints(settings),
    [settings],
  );
  const draftCalibrationPoints = useMemo(
    () => normalizeCalibrationPoints(draftSettings),
    [draftSettings],
  );
  const calibrationReady = calibrationPoints.length >= 2;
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

  function changeMapZoom(amount) {
    setMapZoom((currentZoom) =>
      Math.max(1, Math.min(2.25, Number((currentZoom + amount).toFixed(2)))),
    );
  }

  function startGps() {
    if (!navigator.geolocation) {
      setGpsState({ status: "error", position: null, error: "GPS is not supported on this device." });
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    setGpsState((currentState) => ({ ...currentState, status: "locating", error: "" }));
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) =>
        setGpsState({ status: "tracking", position, error: "" }),
      (error) =>
        setGpsState({
          status: "error",
          position: null,
          error:
            error.code === 1
              ? "Location access is off. Allow location access in your browser to walk the yard map."
              : "Your current yard position could not be found.",
        }),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
    );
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
        if (accuracyFeet > 90) {
          setCalibrationTapMode(false);
          setMessage(
            `GPS accuracy is currently ±${Math.round(
              accuracyFeet,
            )} ft. Move outdoors and wait for it to improve below 90 ft before matching the map.`,
          );
          return;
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
          capturedAt: new Date().toISOString(),
        };
        const nextPoints = [...currentPoints, point];
        const nextSettings = {
          ...draftSettings,
          calibrationVersion: 2,
          calibrationPoints: nextPoints,
        };
        setDraftSettings(nextSettings);
        await saveYardMapSettings(nextSettings);
        setCalibrationTapMode(false);
        setMessage(
          nextPoints.length === 1
            ? `${label} saved. Move to a distant landmark and add one more GPS reference before using Locate me.`
            : nextPoints.length === 2
              ? `${label} saved. GPS orientation is ready. A third point improves accuracy.`
              : `${label} saved. Yard GPS now uses ${nextPoints.length} reference points.`,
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
      photoUrl: "",
      photoPath: "",
      ...zone,
      isDraft: true,
    };
    setDraftZone(nextDraftZone);
    setSelectedLocationId(nextDraftZone.id);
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

  const mapCanvas = (
    <YardMapCanvas
      editMode={editMode}
      calibrationPoints={draftCalibrationPoints}
      drawZoneMode={addLocationMode}
      calibrationTapMode={calibrationTapMode}
      gpsPosition={gpsMapPosition}
      gpsAccuracy={gpsState.position?.coords?.accuracy
        ? gpsState.position.coords.accuracy * 3.28084
        : 0}
      locations={mapLocations}
      moveLocationId={moveLocationId}
      onMapClick={handleMapClick}
      onDrawZone={drawYardZone}
      onSelectLocation={(location) => setSelectedLocationId(location.id)}
      selectedLocationId={selectedLocationId}
      zoom={mapZoom}
    />
  );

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
    <PageContainer className="max-w-[1800px]">
      <Breadcrumbs items={["Yard", "Yard Map"]} />
      <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-black uppercase tracking-[0.24em] text-red-500">
            Yard · Material locations
          </p>
          <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">
            Walkable Yard Map
          </h1>
          <p className="mt-3 max-w-3xl text-lg font-semibold text-slate-500">
            See where materials live, open a location photo, and use your device GPS while walking the yard.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={startGps}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-black shadow-sm ${
              gpsState.status === "tracking"
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-white text-slate-800"
            }`}
          >
            {gpsState.status === "tracking" ? (
              <LocateFixed aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Crosshair aria-hidden="true" className="h-4 w-4" />
            )}
            {gpsState.status === "tracking" ? "GPS tracking on" : "Show my location"}
          </button>
          {canManage ? (
            <button
              type="button"
              onClick={editMode ? finishEditing : beginEditing}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-black shadow-sm ${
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
            className="group inline-flex items-center gap-3 overflow-hidden rounded-xl bg-slate-950 pr-4 text-sm font-black text-white shadow-lg"
          >
            <img src={YARD_MAP_URL} alt="" className="h-12 w-16 object-cover" />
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
      {gpsState.status === "tracking" && gpsMapPosition && !gpsMapPosition.isInside ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
          GPS is working, but your position is outside the calibrated yard drawing. Add another GPS reference near this part of the yard in Edit mode.
        </div>
      ) : null}

      {editMode && !fullScreen ? <div className="mt-5">{editToolbar}</div> : null}

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-red-500">Live yard view</p>
              <h2 className="mt-1 text-2xl font-black text-slate-950">Capital Lumber yard</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-wider text-slate-600">
              {locations.length} {locations.length === 1 ? "location" : "locations"}
            </span>
          </div>
          {mapCanvas}
        </section>
        <div className="space-y-5">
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
        <div className="fixed inset-0 z-[140] flex flex-col bg-slate-950/95 p-2 sm:p-4">
          <header className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-xl">
            <div className="flex items-center gap-3">
              <img src={YARD_MAP_URL} alt="" className="h-11 w-16 rounded-lg border object-cover" />
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-red-500">Walkable yard map</p>
                <p className="font-black text-slate-950">Select a zone for its material details</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canManage ? (
                <button
                  type="button"
                  onClick={editMode ? finishEditing : beginEditing}
                  className={`hidden items-center gap-2 rounded-xl px-3 py-2 text-sm font-black sm:flex ${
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
                  {editMode ? "Finish editing" : "Edit map"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={startGps}
                className="hidden items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-black sm:flex"
              >
                <Crosshair className="h-4 w-4" /> Locate me
              </button>
              <button
                type="button"
                onClick={() => setFullScreen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200"
                aria-label="Close full screen yard map"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>
          {editMode ? <div className="mb-3">{editToolbar}</div> : null}
          <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-h-0 overflow-auto rounded-2xl bg-white p-2">{mapCanvas}</div>
            <div className="min-h-0 space-y-3 overflow-auto rounded-2xl bg-white p-3">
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
    </PageContainer>
  );
}
