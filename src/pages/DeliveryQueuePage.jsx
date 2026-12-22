import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudRain,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  GripVertical,
  Images,
  LoaderCircle,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Navigation,
  Package,
  Phone,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import EmptyState from "../components/EmptyState";
import PageContainer from "../components/PageContainer";
import { getDeliveryScopeSummary } from "../utils/deliveryScope";
import {
  getDeliveryBackAroundLabel,
  getDeliveryBlockSummary,
  getDeliverySiteArrivalLabel,
  getDeliveryTimeRange,
  getDeliveryTimeWindow,
  scheduleWindowsOverlap,
} from "../utils/deliverySchedule";
import { isDeliveryComplete } from "../utils/deliveryStatus";
import { downloadDeliveryPhoto } from "../utils/photoDownload";
import {
  compactDeliveryProofPhotoFields,
  getDeliveryPhotoUploadError,
  uploadDeliveryProofPhoto,
} from "../utils/photoStorage";
import { formatCustomerName } from "../utils/textFormatters";

const DELIVERY_PROOF_PHOTO_SAFETY_LIMIT = 30;
const MIN_REGULAR_DELIVERY_PHOTOS = 3;
const MIN_RETURN_DELIVERY_PHOTOS = 1;
const MIN_HARDWARE_PHOTOS = 1;
const MIN_TARP_PHOTOS = 2;

function waitForNextPaint() {
  return new Promise((resolve) => {
    if (
      typeof window === "undefined" ||
      typeof window.requestAnimationFrame !== "function"
    ) {
      resolve();
      return;
    }

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(resolve);
    });
  });
}

function PhotoUploadOverlay({ fileCount }) {
  const safeFileCount = Math.max(1, Number(fileCount) || 1);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 px-6 backdrop-blur-[2px]"
      role="status"
      aria-live="assertive"
      aria-atomic="true"
      aria-label="Saving delivery photos"
    >
      <div className="w-full max-w-xs rounded-[28px] bg-white p-6 text-center shadow-2xl">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-blue-700">
          <LoaderCircle className="h-9 w-9 animate-spin" aria-hidden="true" />
        </span>
        <p className="mt-4 text-lg font-black text-slate-950">
          {safeFileCount === 1
            ? "Saving photo..."
            : `Saving ${safeFileCount} photos...`}
        </p>
        <p className="mt-2 text-sm font-semibold text-slate-600">
          Keep this screen open while the upload finishes.
        </p>
      </div>
    </div>
  );
}

function getDirectionsUrl(address) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    address,
  )}`;
}

function getRouteDirectionsUrl(originAddress, destinationAddress) {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    originAddress || "",
  )}&destination=${encodeURIComponent(destinationAddress || "")}`;
}

function formatTimeLabel(value) {
  if (!value) {
    return "";
  }

  const [hours = "0", minutes = "00"] = value.split(":");
  const date = new Date();

  date.setHours(Number(hours), Number(minutes), 0, 0);

  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatDeliveryDateLabel(value) {
  if (!value) {
    return "No date";
  }

  const date = new Date(`${value}T12:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

function getScheduledDeliveryStatusLabel(delivery, isReturn, isVendorReturn) {
  const deliveryDate = String(delivery?.deliveryDate || "").slice(0, 10);
  const stopLabel = isVendorReturn
    ? "VENDOR RETURN"
    : isReturn
      ? "RETURN PICKUP"
      : "DELIVERY";

  if (!deliveryDate) {
    return `SCHEDULED ${stopLabel}`;
  }

  const dateLabel = formatDeliveryDateLabel(deliveryDate).toUpperCase();

  if (deliveryDate === getTodayDateKey()) {
    return `TODAY'S ${stopLabel}`;
  }

  return `UPCOMING ${stopLabel} · ${dateLabel}`;
}

function formatDeliveryTypeLabel(value) {
  if (value === "priority") {
    return "Priority";
  }

  if (value === "hotShot") {
    return "Hot Shot";
  }

  if (value === "return") {
    return "Return";
  }

  if (value === "vendorReturn") {
    return "Vendor Return";
  }

  return "Standard";
}

function isReturnDelivery(delivery) {
  return delivery?.deliveryType === "return" || delivery?.routeStopType === "returnPickup";
}

function isVendorReturnDelivery(delivery) {
  return (
    delivery?.deliveryType === "vendorReturn" ||
    delivery?.routeStopType === "vendorReturn"
  );
}

function getRequiredDeliveryPhotoCount(delivery) {
  return isReturnDelivery(delivery) || isVendorReturnDelivery(delivery)
    ? MIN_RETURN_DELIVERY_PHOTOS
    : MIN_REGULAR_DELIVERY_PHOTOS;
}

function getPhotoRequirementState(
  delivery,
  deliveryPhotos = [],
  hardwarePhotos = [],
  tarpPhotos = [],
) {
  const requiredDeliveryPhotos = getRequiredDeliveryPhotoCount(delivery);

  return {
    requiredDeliveryPhotos,
    hasRequiredDeliveryPhotos:
      deliveryPhotos.length >= requiredDeliveryPhotos,
    hasRequiredHardwarePhotos:
      !delivery?.hasHardware || hardwarePhotos.length >= MIN_HARDWARE_PHOTOS,
    hasRequiredTarpPhotos:
      !delivery?.needsTarp || tarpPhotos.length >= MIN_TARP_PHOTOS,
  };
}

function getMissingPhotoRequirementText(
  delivery,
  deliveryPhotos = [],
  hardwarePhotos = [],
  tarpPhotos = [],
) {
  const requirements = getPhotoRequirementState(
    delivery,
    deliveryPhotos,
    hardwarePhotos,
    tarpPhotos,
  );
  const missing = [];
  const missingDeliveryPhotos = Math.max(
    requirements.requiredDeliveryPhotos - deliveryPhotos.length,
    0,
  );
  const missingHardwarePhotos = delivery?.hasHardware
    ? Math.max(MIN_HARDWARE_PHOTOS - hardwarePhotos.length, 0)
    : 0;
  const missingTarpPhotos = delivery?.needsTarp
    ? Math.max(MIN_TARP_PHOTOS - tarpPhotos.length, 0)
    : 0;

  if (missingDeliveryPhotos > 0) {
    missing.push(
      `${missingDeliveryPhotos} delivery photo${
        missingDeliveryPhotos === 1 ? "" : "s"
      }`,
    );
  }

  if (missingHardwarePhotos > 0) {
    missing.push(
      `${missingHardwarePhotos} hardware photo${
        missingHardwarePhotos === 1 ? "" : "s"
      }`,
    );
  }

  if (missingTarpPhotos > 0) {
    missing.push(
      `${missingTarpPhotos} wrapped view${missingTarpPhotos === 1 ? "" : "s"}`,
    );
  }

  if (missing.length === 0) {
    return "";
  }

  const missingLabel =
    missing.length === 1
      ? missing[0]
      : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`;

  return `Add ${missingLabel}`;
}

function formatForkliftLabel(value) {
  if (value === "donkey") {
    return "Donkey 5000 lbs";
  }

  if (value === "manitou") {
    return "Manitou 4500 lbs";
  }

  if (value === "moffit") {
    return "Moffit 5500 lbs";
  }

  return "";
}

function getDeliveryOrderDocuments(delivery) {
  return Array.isArray(delivery?.deliveryOrderDocuments)
    ? delivery.deliveryOrderDocuments.filter((document) => document?.url)
    : [];
}

function DeliveryOrderDocumentsPanel({ delivery, documents }) {
  if (!Array.isArray(documents) || documents.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-black text-blue-950">
            <FileText className="h-5 w-5" aria-hidden="true" />
            Delivery Order Copy
          </p>
          <p className="mt-1 text-xs font-bold text-blue-700">
            Open the attached photo or PDF for order {delivery.orderNumber}.
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-blue-700 shadow-sm">
          {documents.length}
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {documents.map((document, documentIndex) => (
          <a
            key={
              document.id ||
              document.path ||
              `${delivery.id}-delivery-order-${documentIndex}`
            }
            href={document.url}
            target="_blank"
            rel="noreferrer"
            className="flex min-w-0 items-center justify-between gap-3 rounded-xl bg-white px-3 py-3 text-sm font-black text-slate-900 shadow-sm ring-1 ring-blue-100 transition hover:ring-blue-300"
          >
            <span className="min-w-0 truncate">
              {document.name || `Delivery Order Copy ${documentIndex + 1}`}
            </span>
            <ExternalLink
              className="h-4 w-4 shrink-0 text-blue-700"
              aria-hidden="true"
            />
          </a>
        ))}
      </div>
    </section>
  );
}

function getPhotoList(delivery, photoField, photosField) {
  const photos = Array.isArray(delivery?.[photosField])
    ? delivery[photosField].filter((photo) => photo?.dataUrl)
    : [];
  const legacyPhoto = delivery?.[photoField]?.dataUrl ? delivery[photoField] : null;

  if (!legacyPhoto) {
    return photos;
  }

  if (
    photos.some((photo) => photo.dataUrl === legacyPhoto.dataUrl)
  ) {
    return photos;
  }

  return [legacyPhoto, ...photos];
}

function groupDeliveriesByDriver(deliveries) {
  const sortedDeliveries = sortDeliveriesBySchedule(deliveries);

  return sortedDeliveries.reduce((groups, delivery) => {
    const driver = delivery.driver || "Unassigned Driver";
    const existingGroup = groups.find(
      (group) => group.driver === driver,
    );

    if (existingGroup) {
      existingGroup.deliveries.push(delivery);
      return groups;
    }

    return [
      ...groups,
      {
        driver,
        deliveries: [delivery],
      },
    ];
  }, []);
}

function getTodayDateKey() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function isTodayOrFutureDelivery(delivery) {
  const deliveryDate = String(delivery?.deliveryDate || "").slice(0, 10);

  return !deliveryDate || deliveryDate >= getTodayDateKey();
}

function sortDeliveriesBySchedule(deliveries) {
  return [...deliveries].sort((firstDelivery, secondDelivery) => {
    const firstDate = firstDelivery.deliveryDate || "9999-99-99";
    const secondDate = secondDelivery.deliveryDate || "9999-99-99";
    const dateComparison = firstDate.localeCompare(secondDate);

    if (dateComparison !== 0) {
      return dateComparison;
    }

    const firstRouteOrder = Number(firstDelivery.deliveryRouteOrder);
    const secondRouteOrder = Number(secondDelivery.deliveryRouteOrder);
    const firstHasRouteOrder =
      Number.isFinite(firstRouteOrder) && firstRouteOrder > 0;
    const secondHasRouteOrder =
      Number.isFinite(secondRouteOrder) && secondRouteOrder > 0;

    if (firstHasRouteOrder || secondHasRouteOrder) {
      const routeOrderComparison =
        (firstHasRouteOrder ? firstRouteOrder : Number.POSITIVE_INFINITY) -
        (secondHasRouteOrder ? secondRouteOrder : Number.POSITIVE_INFINITY);

      if (routeOrderComparison !== 0) {
        return routeOrderComparison;
      }
    }

    const firstTime =
      firstDelivery.deliveryTimeSlot ||
      firstDelivery.driverTargetArrivalTime ||
      firstDelivery.scheduledStartTime ||
      "99:99";
    const secondTime =
      secondDelivery.deliveryTimeSlot ||
      secondDelivery.driverTargetArrivalTime ||
      secondDelivery.scheduledStartTime ||
      "99:99";
    const timeComparison = String(firstTime).localeCompare(String(secondTime));

    if (timeComparison !== 0) {
      return timeComparison;
    }

    return String(firstDelivery.orderNumber || "").localeCompare(
      String(secondDelivery.orderNumber || ""),
    );
  });
}

function getDeliveryRouteDateKey(delivery) {
  return String(delivery?.deliveryDate || "").slice(0, 10) || "unscheduled";
}

function getSameDayRouteDeliveries(deliveries, delivery) {
  const routeDateKey = getDeliveryRouteDateKey(delivery);

  return sortDeliveriesBySchedule(deliveries).filter(
    (currentDelivery) =>
      getDeliveryRouteDateKey(currentDelivery) === routeDateKey,
  );
}

function deliveryHasDriver(delivery, driverName) {
  const drivers = Array.isArray(delivery.drivers)
    ? delivery.drivers.filter(Boolean)
    : [];

  return [delivery.driver, ...drivers]
    .filter(Boolean)
    .includes(driverName);
}

function findDriverScheduleConflict(candidateDelivery, deliveries, nextDriver) {
  const candidateWindow = getDeliveryTimeWindow(candidateDelivery);

  if (!nextDriver || !candidateDelivery.deliveryDate || !candidateWindow) {
    return null;
  }

  return deliveries.find(
    (delivery) =>
      delivery.id !== candidateDelivery.id &&
      (!candidateDelivery.deliveryCalendarGroupId ||
        delivery.deliveryCalendarGroupId !==
          candidateDelivery.deliveryCalendarGroupId) &&
      delivery.status !== "complete" &&
      delivery.dispatchStatus !== "needsDispatch" &&
      delivery.deliveryDate === candidateDelivery.deliveryDate &&
      deliveryHasDriver(delivery, nextDriver) &&
      scheduleWindowsOverlap(candidateWindow, getDeliveryTimeWindow(delivery)),
  );
}

function getUniqueOptions(options) {
  const seenOptions = new Set();

  return options
    .map((option) => String(option || "").trim())
    .filter(Boolean)
    .filter((option) => {
      const key = option.toLowerCase();

      if (seenOptions.has(key)) {
        return false;
      }

      seenOptions.add(key);
      return true;
    });
}

function PhotoPreview({ photo, label, onView }) {
  if (!photo?.dataUrl) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-red-200">
      <button
        type="button"
        onClick={() => onView?.({ ...photo, label })}
        className="block w-full text-left"
      >
        <img
          src={photo.previewUrl || photo.dataUrl}
          alt={label}
          className="h-56 w-full bg-slate-100 object-contain sm:h-72"
        />
      </button>

      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => onView?.({ ...photo, label })}
          className="text-sm font-black text-slate-700 hover:text-[#FC2C38]"
        >
          View {label}
        </button>
        <button
          type="button"
          onClick={() => void downloadDeliveryPhoto(photo, label)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-black text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
          aria-label={`Download ${label}`}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download
        </button>
      </div>
    </div>
  );
}

function PhotoPreviewGrid({ photos, label, onView }) {
  if (!photos.length) {
    return null;
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {photos.map((photo, photoIndex) => (
        <PhotoPreview
          key={`${label}-${photo.dataUrl}-${photoIndex}`}
          photo={photo}
          label={`${label} ${photoIndex + 1}`}
          onView={onView}
        />
      ))}
    </div>
  );
}

function PhotoRequirementGuide({ delivery }) {
  const isReturn = isReturnDelivery(delivery) || isVendorReturnDelivery(delivery);
  const examples = isReturn
    ? [
        {
          label: "Pickup proof",
          detail: "Show all material collected from the site.",
          icon: Package,
        },
      ]
    : [
        {
          label: "Wide shot",
          detail: "Show the full delivery and where it was placed.",
          icon: Camera,
        },
        {
          label: "Material detail",
          detail: "Make the material and quantity easy to identify.",
          icon: Package,
        },
        {
          label: "Final placement",
          detail: "Show the completed drop and surrounding area.",
          icon: MapPin,
        },
      ];

  if (delivery?.hasHardware) {
    examples.push({
      label: "Hardware",
      detail: "Show all hardware clearly in one photo.",
      icon: ShieldAlert,
      accent: "red",
    });
  }

  if (delivery?.needsTarp) {
    examples.push(
      {
        label: "Lumber unwrapped",
        detail: "Show the full delivered stack before the tarp is installed.",
        image: "/delivery-examples/lumber-unwrapped.jpg",
        imageAlt: "Delivered lumber stacked at the jobsite before being wrapped",
        accent: "blue",
      },
      {
        label: "Lumber wrapped",
        detail: "Show the full stack completely covered and protected before leaving.",
        image: "/delivery-examples/lumber-wrapped.jpg",
        imageAlt: "Delivered lumber wrapped with Capital Lumber protective covering",
        accent: "blue",
      },
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-white">
            <Images className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-black text-slate-950">Photo examples</p>
            <p className="text-xs font-semibold text-slate-600">
              Swipe through the required views before taking photos.
            </p>
          </div>
        </div>
        <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.08em] text-blue-600 sm:hidden">
          Swipe →
        </span>
      </div>

      <div className="-mx-3 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
        {examples.map((example, index) => {
          const Icon = example.icon;
          const accentClasses =
            example.accent === "red"
              ? "border-red-200 bg-red-50 text-red-700"
              : example.accent === "blue"
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-white text-slate-700";

          if (example.image) {
            return (
              <div
                key={example.label}
                className={`flex w-[16rem] shrink-0 snap-start overflow-hidden rounded-xl border sm:block sm:w-auto sm:shrink ${accentClasses}`}
              >
                <img
                  src={example.image}
                  alt={example.imageAlt}
                  className="h-20 w-24 shrink-0 object-cover sm:h-32 sm:w-full"
                  loading="lazy"
                />
                <div className="min-w-0 p-2.5 sm:p-3">
                  <p className="text-xs font-black uppercase tracking-[0.06em]">
                    {index + 1}. {example.label}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold leading-4 text-slate-600 sm:text-xs sm:leading-5">
                    {example.detail}
                  </p>
                </div>
              </div>
            );
          }

          return (
            <div
              key={example.label}
              className={`flex w-[15rem] shrink-0 snap-start gap-2.5 rounded-xl border p-2.5 sm:w-auto sm:shrink sm:gap-3 sm:p-3 ${accentClasses}`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.06em]">
                  {index + 1}. {example.label}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold leading-4 text-slate-600 sm:mt-1 sm:text-xs sm:leading-5">
                  {example.detail}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function getDeliveryItemsLabel(items, scopeSummary) {
  if (!scopeSummary.usesItems) {
    return "All";
  }

  return `${items.length} ${items.length === 1 ? "item" : "items"}`;
}

function normalizeDeliveryStopValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeDeliveryStopPhone(delivery) {
  return String(
    delivery?.contactPhone ||
      delivery?.phoneNumber ||
      delivery?.customerPhone ||
      delivery?.phone ||
      "",
  ).replace(/\D/g, "");
}

function getDeliveryStopKey(delivery) {
  const customerName = normalizeDeliveryStopValue(
    delivery?.customerName || delivery?.businessName || delivery?.deliveryTitle,
  );
  const deliveryAddress = normalizeDeliveryStopValue(
    delivery?.address || delivery?.deliveryAddress,
  );
  const contactPhone = normalizeDeliveryStopPhone(delivery);
  const deliveryDate = normalizeDeliveryStopValue(delivery?.deliveryDate);
  const driver = normalizeDeliveryStopValue(
    delivery?.driver || delivery?.driverName,
  );

  if (
    delivery?.deliveryCalendarGroupId &&
    customerName &&
    deliveryAddress &&
    contactPhone &&
    deliveryDate &&
    driver
  ) {
    const matchingStop = `${deliveryDate}:${driver}:${customerName}:${deliveryAddress}:${contactPhone}`;
    return `group:${delivery.deliveryCalendarGroupId}:${matchingStop}`;
  }

  return `delivery:${delivery?.id || ""}`;
}

function groupDeliveriesIntoStops(deliveries) {
  const stopMap = new Map();

  deliveries.forEach((delivery) => {
    const stopKey = getDeliveryStopKey(delivery);
    const currentStop = stopMap.get(stopKey);

    if (currentStop) {
      currentStop.deliveries.push(delivery);
      return;
    }

    stopMap.set(stopKey, {
      key: stopKey,
      representative: delivery,
      deliveries: [delivery],
    });
  });

  return [...stopMap.values()];
}

function getRouteOverviewTimeLabel(delivery) {
  if (delivery?.driverTargetArrivalTime) {
    return `Be there ${formatTimeLabel(delivery.driverTargetArrivalTime)}`;
  }

  const deliveryRange = getDeliveryTimeRange(delivery);

  if (deliveryRange && deliveryRange !== "Unscheduled") {
    return deliveryRange;
  }

  return formatDeliveryDateLabel(delivery?.deliveryDate);
}

function getRouteOverviewStatus(delivery, deliveryIndex, activeIndex) {
  if (isDeliveryComplete(delivery)) {
    return "Complete";
  }

  if (deliveryIndex === activeIndex) {
    return "Current";
  }

  if (activeIndex >= 0 && deliveryIndex === activeIndex + 1) {
    return "Next";
  }

  return "Scheduled";
}

function DeliveryRouteOverview({
  deliveries,
  activeDeliveryId,
  onSelectDelivery,
}) {
  if (deliveries.length === 0) {
    return null;
  }

  const deliveryStops = groupDeliveriesIntoStops(deliveries);
  const activeIndex = Math.max(
    deliveryStops.findIndex((stop) =>
      stop.deliveries.some((delivery) => delivery.id === activeDeliveryId),
    ),
    0,
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">
          Daily Route
        </p>

        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">
          {deliveryStops.length} {deliveryStops.length === 1 ? "stop" : "stops"}
        </span>
      </div>

      <div className="-mx-3 mt-2 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
        {deliveryStops.map((stop, deliveryIndex) => {
          const delivery = stop.representative;
          const isActive = stop.deliveries.some(
            (stopDelivery) => stopDelivery.id === activeDeliveryId,
          );
          const status = getRouteOverviewStatus(
            delivery,
            deliveryIndex,
            activeIndex,
          );
          const isComplete = status === "Complete";
          const isNext = status === "Next";

          return (
            <button
              key={stop.key}
              type="button"
              onClick={() => onSelectDelivery(delivery.id)}
              className={`flex min-w-[150px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                isActive
                  ? "border-[#FC2C38] bg-red-50 shadow-sm"
                  : isComplete
                    ? "border-emerald-200 bg-emerald-50"
                    : isNext
                      ? "border-slate-300 bg-white shadow-sm"
                      : "border-slate-200 bg-slate-50"
              }`}
              aria-current={isActive ? "true" : undefined}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                  isActive
                    ? "bg-[#FC2C38] text-white"
                    : isComplete
                      ? "bg-emerald-700 text-white"
                      : "bg-white text-slate-700"
                }`}
              >
                {isComplete ? (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  deliveryIndex + 1
                )}
              </span>

              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-black text-slate-950">
                  {formatCustomerName(delivery.customerName)}
                </span>
                {stop.deliveries.length > 1 ? (
                  <span className="mt-0.5 block text-[10px] font-black uppercase tracking-[0.06em] text-blue-700">
                    {stop.deliveries.length} orders · grouped stop
                  </span>
                ) : null}
                <span
                  className={`mt-1 items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.06em] ${
                    isActive
                      ? "inline-flex rounded-full bg-[#FC2C38] px-2.5 py-1 text-white shadow-sm"
                      : "flex text-slate-500"
                  }`}
                >
                  <span>{getRouteOverviewTimeLabel(delivery)}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      isActive
                        ? "text-white"
                        : isComplete
                          ? "text-emerald-700"
                          : "text-slate-500"
                    }
                  >
                    {status}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function RoutePreviewCard({ delivery }) {
  const originAddress =
    delivery.deliveryOriginAddress || "3105 W State St, Boise, ID 83703";
  const destinationAddress = delivery.address || "";
  const [routeState, setRouteState] = useState({
    status: "idle",
    route: null,
    error: "",
  });
  const [staticMapFailed, setStaticMapFailed] = useState(false);

  const staticMapUrl = useMemo(() => {
    const encodedPolyline = routeState.route?.encodedPolyline;

    if (!encodedPolyline || !destinationAddress) {
      return "";
    }

    const params = new URLSearchParams({
      size: "640x320",
      scale: "2",
      maptype: "roadmap",
    });

    params.append("markers", `color:blue|label:A|${originAddress}`);
    params.append("markers", `color:red|label:B|${destinationAddress}`);
    params.append("path", `color:0xff2a3dff|weight:5|enc:${encodedPolyline}`);

    return `/api/maps/static?${params.toString()}`;
  }, [
    destinationAddress,
    originAddress,
    routeState.route?.encodedPolyline,
  ]);

  useEffect(() => {
    setStaticMapFailed(false);
  }, [staticMapUrl]);

  useEffect(() => {
    if (!originAddress || !destinationAddress) {
      setRouteState({ status: "idle", route: null, error: "" });
      return;
    }

    const controller = new AbortController();

    setRouteState({ status: "loading", route: null, error: "" });

    const params = new URLSearchParams({
      origin: originAddress,
      destination: destinationAddress,
    });

    fetch(`/api/maps/route?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data?.error || "Unable to calculate route.");
        }

        setRouteState({ status: "ready", route: data, error: "" });
      })
      .catch((routeError) => {
        if (controller.signal.aborted) {
          return;
        }

        console.warn("Unable to load delivery route:", routeError);
        setRouteState({
          status: "error",
          route: null,
          error:
            routeError?.message ||
            "Route ETA unavailable. Open maps for live navigation.",
        });
      });

    return () => controller.abort();
  }, [destinationAddress, originAddress]);

  return (
    <section className="rounded-2xl border border-red-100 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-sm font-black text-slate-900">
            <Navigation
              className="h-4 w-4 text-[#FC2C38]"
              aria-hidden="true"
            />
            Route Preview
          </p>

          <p className="mt-1 text-sm font-semibold text-slate-500">
            From {delivery.deliveryOriginName || "Capital Lumber"} to the jobsite.
          </p>
        </div>

        <a
          href={getRouteDirectionsUrl(originAddress, destinationAddress)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FC2C38] px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-red-600"
        >
          Open Maps
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>

      {staticMapUrl && !staticMapFailed ? (
        <img
          src={staticMapUrl}
          alt={`Route map to ${delivery.address}`}
          className="mt-4 h-44 w-full rounded-2xl border border-slate-200 object-cover"
          onError={() => setStaticMapFailed(true)}
        />
      ) : (
        <div className="mt-4 flex h-36 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-sm font-bold text-slate-500">
          {routeState.status === "loading"
            ? "Loading route map..."
            : staticMapFailed
              ? "The map preview could not load. Tap Open Maps for live directions."
              : routeState.error
                ? "Route preview is temporarily unavailable."
                : "Add a delivery address to preview the route."}
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-red-50 px-4 py-3 text-center">
          <p className="text-2xl font-black text-slate-900">
            {routeState.route?.durationText ||
              (routeState.status === "loading" ? "..." : "--")}
          </p>
          <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
            ETA
          </p>
        </div>

        <div className="rounded-2xl bg-slate-50 px-4 py-3 text-center">
          <p className="text-2xl font-black text-slate-900">
            {routeState.route?.distanceText ||
              (routeState.status === "loading" ? "..." : "--")}
          </p>
          <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
            Distance
          </p>
        </div>
      </div>

      {routeState.error ? (
        <p className="mt-3 text-sm font-bold text-amber-700">
          {routeState.error}
        </p>
      ) : null}
    </section>
  );
}

const DRIVER_DELIVERY_STEPS = [
  "Review & Load",
  "En Route",
  "Unload & Photos",
  "Complete",
];

function DriverDeliveryInformation({
  delivery,
  items,
  contactPhone,
  deliveryLocationNotes,
  generalNotes,
}) {
  const isReturn = isReturnDelivery(delivery);
  const isVendorReturn = isVendorReturnDelivery(delivery);
  const notes = [delivery.returnNotes, deliveryLocationNotes, generalNotes]
    .map((note) => String(note || "").trim())
    .filter((note, index, allNotes) => note && allNotes.indexOf(note) === index);

  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
      <div className="flex items-center gap-2">
        <Package className="h-5 w-5 text-blue-700" aria-hidden="true" />
        <h3 className="text-sm font-black uppercase tracking-[0.12em] text-slate-950">
          {isVendorReturn
            ? "Vendor Return Information"
            : isReturn
              ? "Return Pickup Information"
              : "Delivery Information"}
        </h3>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-white px-3 py-3 shadow-sm ring-1 ring-blue-100">
          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.1em] text-slate-500">
            <Phone className="h-4 w-4 text-blue-700" aria-hidden="true" />
            {isVendorReturn
              ? "Vendor Contact"
              : isReturn
                ? "Pickup Contact"
                : "Delivery Contact"}
          </p>
          <p className="mt-1 text-base font-black text-slate-950">
            {delivery.contactName || "No contact name entered"}
          </p>
          {contactPhone ? (
            <a
              href={`tel:${contactPhone}`}
              className="mt-1 block text-sm font-black text-blue-700 underline decoration-blue-200 underline-offset-4"
            >
              {contactPhone}
            </a>
          ) : (
            <p className="mt-1 text-sm font-bold text-slate-500">
              No phone number entered
            </p>
          )}
        </div>

        <div
          className={`rounded-xl px-3 py-3 shadow-sm ring-1 ${
            notes.length > 0
              ? "border border-amber-300 bg-amber-50 ring-amber-200"
              : "bg-white ring-blue-100"
          }`}
        >
          <p
            className={`flex items-center gap-2 text-xs font-black uppercase tracking-[0.1em] ${
              notes.length > 0 ? "text-amber-900" : "text-slate-500"
            }`}
          >
            <MessageSquare
              className={`h-4 w-4 ${
                notes.length > 0 ? "text-amber-700" : "text-blue-700"
              }`}
              aria-hidden="true"
            />
            {isVendorReturn
              ? "Vendor Return Notes"
              : isReturn
                ? "Return Notes"
                : "Delivery Notes"}
          </p>
          {notes.length > 0 ? (
            <div className="mt-1 space-y-1">
              {notes.map((note) => (
                <p key={note} className="text-sm font-bold leading-5 text-amber-950">
                  {note}
                </p>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-sm font-bold text-slate-500">
              {isVendorReturn
                ? "No vendor return notes added"
                : isReturn
                  ? "No return notes added"
                  : "No delivery notes added"}
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-blue-100">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-black uppercase tracking-[0.1em] text-slate-500">
            {isVendorReturn
              ? "Items To Return To Vendor"
              : isReturn
                ? "Items To Pick Up"
                : "Items To Deliver"}
          </p>
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-black text-blue-700">
            {items.length} {items.length === 1 ? "item" : "items"}
          </span>
        </div>

        {items.length > 0 ? (
          <ul className="mt-2 divide-y divide-slate-100">
            {items.map((item, itemIndex) => (
              <li
                key={item.id || `${delivery.id}-driver-item-${itemIndex}`}
                className="flex items-start gap-3 py-2.5 first:pt-1 last:pb-1"
              >
                <span className="flex min-w-10 shrink-0 items-center justify-center rounded-lg bg-[#FC2C38] px-2 py-1 text-xs font-black text-white">
                  {item.quantity || "—"}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-black leading-5 text-slate-900">
                    {item.description || "Item description not entered"}
                  </span>
                  {item.itemNumber ? (
                    <span className="mt-0.5 block text-xs font-bold text-slate-500">
                      Item # {item.itemNumber}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm font-bold text-amber-700">
            No item descriptions were added to this delivery.
          </p>
        )}
      </div>
    </section>
  );
}

function MobileDeliveryFlowCard({
  delivery,
  deliveryIndex,
  deliveryCount,
  deliveryStep,
  setDeliveryStep,
  isUpdating,
  deliveryPhotos = [],
  hardwarePhotos = [],
  tarpPhotos = [],
  scopeSummary,
  contactPhone,
  deliveryLocationNotes,
  generalNotes,
  onPhotoChange,
  onPhotosChange,
  onCompleteDelivery,
  onViewPhoto,
  isFocusedDriverView = false,
  stopDeliveryCount = 1,
}) {
  const deliveryCardRef = useRef(null);
  const isReturn = isReturnDelivery(delivery);
  const isVendorReturn = isVendorReturnDelivery(delivery);
  const hasSpecialDeliveryType = ["priority", "hotShot", "return", "vendorReturn"].includes(
    delivery.deliveryType,
  );
  const items = Array.isArray(delivery.items) ? delivery.items : [];
  const deliveryOrderDocuments = getDeliveryOrderDocuments(delivery);
  const proofPhotoCount =
    deliveryPhotos.length + hardwarePhotos.length + tarpPhotos.length;
  const proofPhotoLimitReached =
    proofPhotoCount >= DELIVERY_PROOF_PHOTO_SAFETY_LIMIT;
  const {
    requiredDeliveryPhotos,
    hasRequiredDeliveryPhotos,
    hasRequiredHardwarePhotos,
    hasRequiredTarpPhotos,
  } = getPhotoRequirementState(
    delivery,
    deliveryPhotos,
    hardwarePhotos,
    tarpPhotos,
  );
  const canCompleteDelivery =
    hasRequiredDeliveryPhotos &&
    hasRequiredHardwarePhotos &&
    hasRequiredTarpPhotos;
  const missingPhotoRequirementText = getMissingPhotoRequirementText(
    delivery,
    deliveryPhotos,
    hardwarePhotos,
    tarpPhotos,
  );
  const isGroupedStop = stopDeliveryCount > 1;
  const originAddress =
    delivery.deliveryOriginAddress || "3105 W State St, Boise, ID 83703";
  const isUpcomingScheduledDelivery =
    deliveryStep === 0 &&
    String(delivery.deliveryDate || "").slice(0, 10) > getTodayDateKey();
  const stepStatus =
    deliveryStep === 1
      ? "EN ROUTE"
      : deliveryStep === 2
        ? isVendorReturn
          ? "COMPLETE VENDOR RETURN"
          : isReturn
            ? "COMPLETE RETURN PICKUP"
            : "COMPLETE DELIVERY"
        : deliveryStep === 3
          ? isVendorReturn
            ? "VENDOR RETURN COMPLETE"
            : isReturn
              ? "RETURN PICKUP COMPLETE"
              : "DELIVERY COMPLETE"
          : getScheduledDeliveryStatusLabel(delivery, isReturn, isVendorReturn);

  function scrollDeliveryCardIntoView() {
    window.requestAnimationFrame(() => {
      const deliveryCard = deliveryCardRef.current;

      if (!deliveryCard) {
        return;
      }

      const topOffset = 16;
      const nextScrollTop =
        deliveryCard.getBoundingClientRect().top + window.scrollY - topOffset;

      window.scrollTo({
        top: Math.max(0, nextScrollTop),
        behavior: "smooth",
      });
    });
  }

  function goToNextStep() {
    setDeliveryStep(delivery.id, deliveryStep + 1);
    scrollDeliveryCardIntoView();
  }

  function goToPreviousStep() {
    setDeliveryStep(delivery.id, deliveryStep - 1);
    scrollDeliveryCardIntoView();
  }

  return (
    <article
      ref={deliveryCardRef}
      className={`rounded-[28px] border border-slate-200 bg-white shadow-sm ${
        isFocusedDriverView ? "" : "lg:hidden"
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <button
          type="button"
          onClick={goToPreviousStep}
          disabled={deliveryStep === 0}
          className="flex h-10 w-10 items-center justify-center rounded-full text-slate-900 transition hover:bg-slate-100 disabled:opacity-30"
          aria-label="Previous delivery step"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="text-center">
          <p className="text-sm font-black text-slate-900">
            {Math.min(deliveryIndex + 1, deliveryCount)} of {deliveryCount}
          </p>
          <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">
            Route Stops
          </p>
        </div>

        <span className="rounded-full bg-slate-100 px-2.5 py-1.5 text-xs font-black text-slate-700">
          {Math.min(deliveryStep + 1, 4)} / 4
        </span>
      </div>

      <div className="space-y-4 p-4">
        {deliveryStep < 3 ? (
          <div>
            <p
              className={`text-xs font-black uppercase tracking-[0.18em] ${
                isUpcomingScheduledDelivery
                  ? "inline-flex rounded-full bg-[#FC2C38] px-3 py-1.5 text-white shadow-sm"
                  : "text-[#FC2C38]"
              }`}
            >
              {stepStatus}
            </p>

            {delivery.hasHardware || delivery.needsTarp ? (
              <div className="mt-2 flex flex-nowrap items-center gap-1.5">
                {delivery.hasHardware ? (
                  <p className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-red-300 bg-red-50 px-2 py-1.5 text-xs font-black uppercase tracking-[0.03em] text-[#FC2C38]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Load Hardware
                  </p>
                ) : null}

                {delivery.needsTarp ? (
                  <p className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-300 bg-blue-50 px-2 py-1.5 text-xs font-black uppercase tracking-[0.03em] text-blue-700">
                    <CloudRain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Grab Tarp(s)
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-2 flex items-start justify-between gap-3">
              <h2 className="text-xl font-black tracking-tight text-slate-950">
                {formatCustomerName(delivery.customerName)}
              </h2>

              {deliveryStep === 0 ? (
                <a
                  href={getRouteDirectionsUrl(originAddress, delivery.address)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-black text-slate-900 shadow-sm"
                >
                  <Navigation
                    className="h-4 w-4 text-[#FC2C38]"
                    aria-hidden="true"
                  />
                  Navigate
                </a>
              ) : null}
            </div>

            <p className="text-base font-semibold text-slate-900">
              Order #{delivery.orderNumber}
            </p>
          </div>
        ) : null}

        {deliveryStep === 0 ? (
          <>
            <div className="flex items-start gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <MapPin
                  className="mt-1 h-5 w-5 shrink-0 text-slate-900"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold leading-5 text-slate-900">
                  {delivery.address}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-slate-200 bg-white text-sm font-black text-slate-900">
              {hasSpecialDeliveryType ? (
                <div className="col-span-2 flex items-center gap-2 border-b border-slate-200 px-3 py-3">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  {formatDeliveryTypeLabel(delivery.deliveryType)}
                </div>
              ) : null}
              <div className="flex items-center gap-2 border-r border-slate-200 px-3 py-3">
                <Truck className="h-4 w-4" aria-hidden="true" />
                {delivery.unloadType}
              </div>
              <div className="flex items-center gap-2 px-3 py-3">
                <Package className="h-4 w-4" aria-hidden="true" />
                {items.length} {items.length === 1 ? "Item" : "Items"}
              </div>
            </div>

            <DriverDeliveryInformation
              delivery={delivery}
              items={items}
              contactPhone={contactPhone}
              deliveryLocationNotes={deliveryLocationNotes}
              generalNotes={generalNotes}
            />

            {deliveryOrderDocuments.length > 0 ? (
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-sm font-black text-blue-900">
                    <FileText className="h-5 w-5" aria-hidden="true" />
                    Delivery Order
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-blue-700">
                    {deliveryOrderDocuments.length}
                  </span>
                </div>

                <div className="mt-3 grid gap-2">
                  {deliveryOrderDocuments.map((document, documentIndex) => (
                    <a
                      key={
                        document.id ||
                        document.path ||
                        `${delivery.id}-delivery-order-${documentIndex}`
                      }
                      href={document.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-w-0 items-center justify-between gap-3 rounded-xl bg-white px-3 py-3 text-sm font-black text-slate-900 shadow-sm ring-1 ring-blue-100"
                    >
                      <span className="min-w-0 truncate">
                        {document.name || "View delivery order"}
                      </span>
                      <ExternalLink
                        className="h-4 w-4 shrink-0 text-blue-700"
                        aria-hidden="true"
                      />
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            {delivery.hasHardware ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
                <p className="flex items-center justify-center gap-2 text-sm font-black uppercase tracking-[0.08em] text-[#FC2C38]">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  Hardware Included
                </p>
                <p className="mt-2 text-sm font-semibold leading-5 text-slate-900">
                  Don&apos;t forget the hardware. A photo of the hardware will
                  be required at delivery.
                </p>
              </div>
            ) : null}

            {delivery.needsTarp ? (
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
                <p className="flex items-center gap-2 text-sm font-black text-blue-800">
                  <CloudRain className="h-5 w-5" aria-hidden="true" />
                  Tarp needed before leaving.
                </p>
              </div>
            ) : null}

            <button
              type="button"
              onClick={goToNextStep}
              disabled={isUpdating}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#FC2C38] px-4 py-4 text-sm font-black uppercase tracking-[0.04em] text-white shadow-sm disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              Ready To Leave
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        ) : null}

        {deliveryStep === 1 ? (
          <>
            <div className="flex items-start gap-3">
              <MapPin className="mt-1 h-5 w-5 text-slate-900" />
              <p className="text-sm font-semibold leading-5 text-slate-900">
                {delivery.address}
              </p>
            </div>

            <RoutePreviewCard delivery={delivery} />

            <section>
              <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-900">
                {isVendorReturn
                  ? "Vendor Return Instructions"
                  : isReturn
                    ? "Return Pickup Instructions"
                    : "Delivery Instructions"}
              </p>
              <p className="mt-2 text-base font-semibold leading-6 text-slate-900">
                {deliveryLocationNotes ||
                  generalNotes ||
                  "No delivery instructions added."}
              </p>
              {contactPhone ? (
                <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  Call {delivery.contactName || "contact"} before arriving.
                </p>
              ) : null}
            </section>

            {delivery.hasHardware ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
                <p className="flex items-center gap-2 text-sm font-black uppercase tracking-[0.08em] text-[#FC2C38]">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  Hardware on this delivery
                </p>
              </div>
            ) : null}

            <button
              type="button"
              onClick={goToNextStep}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#FC2C38] px-4 py-4 text-sm font-black uppercase tracking-[0.04em] text-white shadow-sm"
            >
              I&apos;ve Arrived
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        ) : null}

        {deliveryStep === 2 ? (
          <>
            <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3">
              <p className="text-sm font-black text-blue-900">
                {proofPhotoCount} proof photos saved
              </p>
              <p className="mt-1 text-xs font-bold text-blue-700">
                {isGroupedStop
                  ? `One photo set is saved to all ${stopDeliveryCount} orders at this drop. Minimums are required to complete; extra photos are allowed.`
                  : "Minimums are required to complete; extra delivery, hardware, and wrapped-view photos are allowed."}
              </p>
            </div>
            <PhotoRequirementGuide delivery={delivery} />
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-3 text-sm font-black uppercase tracking-[0.08em] text-slate-900">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FC2C38] text-xs text-white">
                    1
                  </span>
                  {isReturn ? "Pickup Photo" : "Delivery Photos"}
                </p>
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-black uppercase text-[#FC2C38]">
                  {deliveryPhotos.length} saved · {requiredDeliveryPhotos} minimum
                </span>
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-600">
                {isReturn
                  ? "Take a photo of the material being picked up."
                  : "Take a wide shot, a material detail, and a final placement photo."}
              </p>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 text-sm font-black text-[#FC2C38]">
                  <Camera className="h-5 w-5" aria-hidden="true" />
                  Take Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={isUpdating || proofPhotoLimitReached}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      onPhotoChange(
                        delivery,
                        file,
                        "deliveryPhoto",
                        "deliveryPhotos",
                      );
                      event.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-4 text-sm font-black text-slate-700">
                  <Images className="h-5 w-5" aria-hidden="true" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={isUpdating || proofPhotoLimitReached}
                    onChange={(event) => {
                      const files = Array.from(event.target.files || []);
                      onPhotosChange(
                        delivery,
                        files,
                        "deliveryPhoto",
                        "deliveryPhotos",
                      );
                      event.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="mt-3">
                <PhotoPreviewGrid
                  photos={deliveryPhotos}
                  label="delivery photo"
                  onView={onViewPhoto}
                />
              </div>
            </div>

            {delivery.hasHardware ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-3 text-sm font-black uppercase tracking-[0.08em] text-slate-900">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FC2C38] text-xs text-white">
                      2
                    </span>
                    Hardware Photo
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black uppercase text-[#FC2C38]">
                    {hardwarePhotos.length} saved · {MIN_HARDWARE_PHOTOS} minimum
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  Take a photo showing the hardware was delivered.
                </p>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-red-200 bg-white px-4 py-4 text-sm font-black text-[#FC2C38]">
                    <Camera className="h-5 w-5" aria-hidden="true" />
                    Take Photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                        disabled={isUpdating || proofPhotoLimitReached}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        onPhotoChange(
                          delivery,
                          file,
                          "hardwarePhoto",
                          "hardwarePhotos",
                        );
                        event.target.value = "";
                      }}
                      className="sr-only"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-4 text-sm font-black text-slate-700">
                    <Images className="h-5 w-5" aria-hidden="true" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                        disabled={isUpdating || proofPhotoLimitReached}
                      onChange={(event) => {
                        const files = Array.from(event.target.files || []);
                        onPhotosChange(
                          delivery,
                          files,
                          "hardwarePhoto",
                          "hardwarePhotos",
                        );
                        event.target.value = "";
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="mt-3">
                  <PhotoPreviewGrid
                    photos={hardwarePhotos}
                    label="hardware photo"
                    onView={onViewPhoto}
                  />
                </div>
              </div>
            ) : null}

            {delivery.needsTarp ? (
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-3 text-sm font-black uppercase tracking-[0.08em] text-slate-900">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-700 text-xs text-white">
                      {2 + Number(delivery.hasHardware)}
                    </span>
                    Add wrapped views
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black uppercase text-blue-700">
                    {tarpPhotos.length} saved · {MIN_TARP_PHOTOS} minimum
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  Add two wrapped views: one before wrapping and one after the
                  load is fully wrapped and secured.
                </p>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-200 bg-white px-4 py-4 text-sm font-black text-blue-700">
                    <Camera className="h-5 w-5" aria-hidden="true" />
                    Take Photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={isUpdating || proofPhotoLimitReached}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        onPhotoChange(
                          delivery,
                          file,
                          "tarpPhoto",
                          "tarpPhotos",
                        );
                        event.target.value = "";
                      }}
                      className="sr-only"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-4 text-sm font-black text-slate-700">
                    <Images className="h-5 w-5" aria-hidden="true" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={isUpdating || proofPhotoLimitReached}
                      onChange={(event) => {
                        const files = Array.from(event.target.files || []);
                        onPhotosChange(
                          delivery,
                          files,
                          "tarpPhoto",
                          "tarpPhotos",
                        );
                        event.target.value = "";
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="mt-3">
                  <PhotoPreviewGrid
                    photos={tarpPhotos}
                    label="wrapped view"
                    onView={onViewPhoto}
                  />
                </div>
              </div>
            ) : null}

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="flex items-center gap-3 text-sm font-black uppercase tracking-[0.08em] text-slate-900">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FC2C38] text-xs text-white">
                  {2 + Number(delivery.hasHardware) + Number(delivery.needsTarp)}
                </span>
                Condition
              </p>
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {isReturn
                  ? "Was the returned material picked up in the expected condition?"
                  : "Was everything delivered in good condition?"}
              </p>
              <button
                type="button"
                onClick={goToNextStep}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-black text-white"
              >
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                Yes, everything is good
              </button>
              <button
                type="button"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-black text-[#FC2C38]"
              >
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                No, there was an issue
              </button>
            </div>
          </>
        ) : null}

        {deliveryStep === 3 ? (
          <>
            <div className="py-4 text-center">
              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-14 w-14" aria-hidden="true" />
              </div>
              <h2 className="mt-5 text-2xl font-black text-slate-950">
                {isVendorReturn
                  ? "Vendor Return Complete!"
                  : isReturn
                    ? "Return Pickup Complete!"
                    : "Delivery Complete!"}
              </h2>
              <p className="mt-2 text-base font-semibold text-slate-700">
                Thank you. Great job.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-900">
                {isVendorReturn
                  ? "Vendor Return Summary"
                  : isReturn
                    ? "Return Pickup Summary"
                    : "Delivery Summary"}
              </p>
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-slate-500">Order</span>
                  <span className="font-bold text-slate-900">
                    {delivery.orderNumber}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-slate-500">Customer</span>
                  <span className="text-right font-bold text-slate-900">
                    {formatCustomerName(delivery.customerName)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-slate-500">Items</span>
                  <span className="font-bold text-slate-900">
                    {getDeliveryItemsLabel(items, scopeSummary)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-slate-500">
                    {isReturn ? "Pickup photos" : "Delivery photos"}
                  </span>
                  <span
                    className={`font-bold ${
                      hasRequiredDeliveryPhotos
                        ? "text-emerald-700"
                        : "text-red-700"
                    }`}
                  >
                    {deliveryPhotos.length} saved · minimum {requiredDeliveryPhotos}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-slate-500">Hardware</span>
                  <span
                    className={`font-bold ${
                      hasRequiredHardwarePhotos
                        ? "text-emerald-700"
                        : "text-red-700"
                    }`}
                  >
                    {delivery.hasHardware
                      ? `${hardwarePhotos.length} saved · minimum ${MIN_HARDWARE_PHOTOS}`
                      : "None"}
                  </span>
                </div>
                {delivery.needsTarp ? (
                  <div className="flex justify-between gap-4">
                    <span className="font-semibold text-slate-500">
                      Wrapped views
                    </span>
                    <span
                      className={`font-bold ${
                        hasRequiredTarpPhotos
                          ? "text-emerald-700"
                          : "text-red-700"
                      }`}
                    >
                      {tarpPhotos.length} saved · minimum {MIN_TARP_PHOTOS}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onCompleteDelivery(delivery)}
              disabled={isUpdating || !canCompleteDelivery}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#FC2C38] px-4 py-4 text-sm font-black uppercase tracking-[0.04em] text-white shadow-sm disabled:opacity-60"
            >
              {isVendorReturn
                ? "Complete Vendor Return"
                : isReturn
                  ? "Complete Return Pickup"
                  : isGroupedStop
                    ? `Complete All ${stopDeliveryCount} Orders`
                    : "Complete Delivery"}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
            {!canCompleteDelivery ? (
              <p className="text-center text-xs font-black text-red-700">
                {missingPhotoRequirementText} to complete {isGroupedStop ? "this drop" : "this delivery"}.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </article>
  );
}

export default function DeliveryQueuePage({
  deliveries,
  onUpdateDelivery,
  canEditDeliveries = false,
  employeeOptions = /** @type {string[]} */ ([]),
  onEditDelivery,
  onDeleteDelivery,
  onPageChange,
  isDriverView = false,
}) {
  const [error, setError] = useState("");
  const [updatingDeliveryId, setUpdatingDeliveryId] = useState("");
  const [photoUploadStatus, setPhotoUploadStatus] = useState({
    activeBatches: 0,
    fileCount: 0,
  });
  const [reassigningDeliveryId, setReassigningDeliveryId] = useState("");
  const [viewingPhoto, setViewingPhoto] = useState(null);
  const [selectedDriver, setSelectedDriver] = useState("All");
  const [openDriverKeys, setOpenDriverKeys] = useState({});
  const [openDeliveryKeys, setOpenDeliveryKeys] = useState({});
  const [openDeliveryActionMenuId, setOpenDeliveryActionMenuId] =
    useState("");
  const [deliveryStepKeys, setDeliveryStepKeys] = useState({});
  const [pendingDriverSelections, setPendingDriverSelections] = useState({});
  const [activeDriverDeliveryId, setActiveDriverDeliveryId] = useState("");
  const [openDriverGroupKeys, setOpenDriverGroupKeys] = useState({});
  const [draggingDeliveryId, setDraggingDeliveryId] = useState("");
  const [dragOverDeliveryId, setDragOverDeliveryId] = useState("");
  const [reorderingRouteId, setReorderingRouteId] = useState("");

  const openDeliveries = sortDeliveriesBySchedule(
    deliveries.filter(
      (delivery) =>
        !isDeliveryComplete(delivery) &&
        delivery.dispatchStatus !== "needsDispatch" &&
        delivery.driver &&
        isTodayOrFutureDelivery(delivery),
    ),
  );
  const driverNames = [
    ...new Set(
      openDeliveries.map(
        (delivery) => delivery.driver || "Unassigned Driver",
      ),
    ),
  ].sort((firstDriver, secondDriver) =>
    firstDriver.localeCompare(secondDriver),
  );
  const driverOptions = getUniqueOptions([...employeeOptions, ...driverNames]);
  const filteredDeliveries =
    selectedDriver === "All"
      ? openDeliveries
      : openDeliveries.filter(
          (delivery) =>
            (delivery.driver || "Unassigned Driver") === selectedDriver,
        );
  const driverGroups = groupDeliveriesByDriver(filteredDeliveries);
  const activeDriverDelivery = activeDriverDeliveryId
    ? openDeliveries.find((delivery) => delivery.id === activeDriverDeliveryId)
    : null;
  const currentDriverDelivery = isDriverView
    ? activeDriverDelivery || openDeliveries[0] || null
    : null;
  const driverDeliveryStops = groupDeliveriesIntoStops(openDeliveries);
  const currentDriverStop = currentDriverDelivery
    ? driverDeliveryStops.find((stop) =>
        stop.deliveries.some(
          (delivery) => delivery.id === currentDriverDelivery.id,
        ),
      )
    : null;
  const currentDriverStopDeliveries = currentDriverStop?.deliveries || [];
  const currentDriverStopIndex = currentDriverStop
    ? driverDeliveryStops.findIndex((stop) => stop.key === currentDriverStop.key)
    : -1;
  const upNextDriverDeliveries =
    isDriverView && currentDriverStop
      ? driverDeliveryStops
          .filter((stop) => stop.key !== currentDriverStop.key)
          .map((stop) => ({
            ...stop.representative,
            _groupedStopDeliveries: stop.deliveries,
          }))
      : [];

  useEffect(() => {
    if (!isDriverView) {
      return;
    }

    if (!currentDriverDelivery) {
      setActiveDriverDeliveryId("");
      return;
    }

    if (activeDriverDeliveryId !== currentDriverDelivery.id) {
      setActiveDriverDeliveryId(currentDriverDelivery.id);
    }
  }, [activeDriverDeliveryId, currentDriverDelivery, isDriverView]);

  function toggleDriver(driver) {
    setOpenDriverKeys((currentOpenDriverKeys) => ({
      ...currentOpenDriverKeys,
      [driver]: !currentOpenDriverKeys[driver],
    }));
  }

  function isDriverOpen(driver) {
    return openDriverKeys[driver] !== false;
  }

  async function saveRouteOrder(routeDeliveries, activeDeliveryId) {
    setError("");
    setReorderingRouteId(activeDeliveryId);

    try {
      for (const [routeIndex, routeDelivery] of routeDeliveries.entries()) {
        const nextRouteOrder = routeIndex + 1;

        if (Number(routeDelivery.deliveryRouteOrder) === nextRouteOrder) {
          continue;
        }

        await onUpdateDelivery(routeDelivery.id, {
          deliveryRouteOrder: nextRouteOrder,
        });
      }
    } catch (updateError) {
      console.error("Unable to reorder driver deliveries:", updateError);
      setError("Unable to save that delivery order. Try again.");
    } finally {
      setReorderingRouteId("");
      setDraggingDeliveryId("");
      setDragOverDeliveryId("");
    }
  }

  async function handleMoveDelivery(driverDeliveries, delivery, direction) {
    if (!canEditDeliveries || reorderingRouteId) {
      return;
    }

    const routeDeliveries = getSameDayRouteDeliveries(
      driverDeliveries,
      delivery,
    );
    const routeStops = groupDeliveriesIntoStops(routeDeliveries);
    const currentIndex = routeStops.findIndex((stop) =>
      stop.deliveries.some((routeDelivery) => routeDelivery.id === delivery.id),
    );
    const nextIndex = currentIndex + direction;

    if (
      currentIndex < 0 ||
      nextIndex < 0 ||
      nextIndex >= routeStops.length
    ) {
      return;
    }

    const nextRouteStops = [...routeStops];
    const [movedStop] = nextRouteStops.splice(currentIndex, 1);

    nextRouteStops.splice(nextIndex, 0, movedStop);
    const nextRouteDeliveries = nextRouteStops.flatMap(
      (stop) => stop.deliveries,
    );
    await saveRouteOrder(nextRouteDeliveries, delivery.id);
  }

  async function handleDropDelivery(
    driverDeliveries,
    targetDelivery,
  ) {
    if (
      !canEditDeliveries ||
      !draggingDeliveryId ||
      draggingDeliveryId === targetDelivery.id ||
      reorderingRouteId
    ) {
      setDraggingDeliveryId("");
      setDragOverDeliveryId("");
      return;
    }

    const draggedDelivery = driverDeliveries.find(
      (delivery) => delivery.id === draggingDeliveryId,
    );

    if (!draggedDelivery) {
      setDraggingDeliveryId("");
      setDragOverDeliveryId("");
      return;
    }

    if (
      getDeliveryRouteDateKey(draggedDelivery) !==
      getDeliveryRouteDateKey(targetDelivery)
    ) {
      setError("Deliveries can only be reordered within the same delivery date.");
      setDraggingDeliveryId("");
      setDragOverDeliveryId("");
      return;
    }

    const routeDeliveries = getSameDayRouteDeliveries(
      driverDeliveries,
      draggedDelivery,
    );
    const routeStops = groupDeliveriesIntoStops(routeDeliveries);
    const draggedIndex = routeStops.findIndex((stop) =>
      stop.deliveries.some((delivery) => delivery.id === draggedDelivery.id),
    );
    const targetIndex = routeStops.findIndex((stop) =>
      stop.deliveries.some((delivery) => delivery.id === targetDelivery.id),
    );

    if (draggedIndex < 0 || targetIndex < 0 || draggedIndex === targetIndex) {
      setDraggingDeliveryId("");
      setDragOverDeliveryId("");
      return;
    }

    const nextRouteStops = [...routeStops];
    const [movedStop] = nextRouteStops.splice(draggedIndex, 1);

    nextRouteStops.splice(targetIndex, 0, movedStop);
    const nextRouteDeliveries = nextRouteStops.flatMap(
      (stop) => stop.deliveries,
    );
    await saveRouteOrder(nextRouteDeliveries, draggedDelivery.id);
  }

  function renderRouteOrderControls(
    driverDeliveries,
    delivery,
    { allowDrag = false, compact = false } = {},
  ) {
    if (!canEditDeliveries) {
      return null;
    }

    const routeDeliveries = getSameDayRouteDeliveries(
      driverDeliveries,
      delivery,
    );
    const routeStops = groupDeliveriesIntoStops(routeDeliveries);
    const routeIndex = routeStops.findIndex((stop) =>
      stop.deliveries.some((routeDelivery) => routeDelivery.id === delivery.id),
    );
    const isReordering = Boolean(reorderingRouteId);
    const controlClassName = compact
      ? "h-9 w-9 rounded-lg"
      : "h-11 w-11 rounded-xl";

    return (
      <div
        className="flex items-center gap-1.5"
        aria-label={`Route order controls for order ${delivery.orderNumber}`}
      >
        {!compact ? (
          <span className="mr-1 whitespace-nowrap text-xs font-black uppercase tracking-[0.12em] text-slate-500">
            Stop {routeIndex + 1} of {routeStops.length}
          </span>
        ) : null}

        {allowDrag ? (
          <button
            type="button"
            draggable={!isReordering}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", delivery.id);
              setDraggingDeliveryId(delivery.id);
            }}
            onDragEnd={() => {
              setDraggingDeliveryId("");
              setDragOverDeliveryId("");
            }}
            disabled={isReordering}
            className={`hidden ${controlClassName} cursor-grab items-center justify-center border border-slate-300 bg-white text-slate-500 shadow-sm transition hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40 lg:flex`}
            aria-label={`Drag order ${delivery.orderNumber} to a new stop position`}
            title="Drag to reorder"
          >
            <GripVertical className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => handleMoveDelivery(driverDeliveries, delivery, -1)}
          disabled={routeIndex <= 0 || isReordering}
          className={`flex ${controlClassName} items-center justify-center border border-slate-300 bg-white text-slate-600 shadow-sm transition hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30`}
          aria-label={`Move order ${delivery.orderNumber} up one stop`}
          title="Move up"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => handleMoveDelivery(driverDeliveries, delivery, 1)}
          disabled={
            routeIndex < 0 ||
            routeIndex >= routeStops.length - 1 ||
            isReordering
          }
          className={`flex ${controlClassName} items-center justify-center border border-slate-300 bg-white text-slate-600 shadow-sm transition hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30`}
          aria-label={`Move order ${delivery.orderNumber} down one stop`}
          title="Move down"
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  function toggleDelivery(deliveryId) {
    setOpenDeliveryKeys((currentOpenDeliveryKeys) => ({
      ...currentOpenDeliveryKeys,
      [deliveryId]: !currentOpenDeliveryKeys[deliveryId],
    }));
    setOpenDeliveryActionMenuId("");
  }

  function isDeliveryOpen(deliveryId, deliveryIndex) {
    return openDeliveryKeys[deliveryId] ?? deliveryIndex === 0;
  }

  function handleSelectDriverDelivery(deliveryId) {
    setActiveDriverDeliveryId(deliveryId);
    setOpenDeliveryKeys((currentOpenDeliveryKeys) => ({
      ...currentOpenDeliveryKeys,
      [deliveryId]: true,
    }));
    setOpenDeliveryActionMenuId("");

    window.requestAnimationFrame(() => {
      const driverDeliveryCard = document.getElementById(
        `driver-delivery-${deliveryId}`,
      );

      if (!driverDeliveryCard) {
        return;
      }

      driverDeliveryCard.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }

  function getDeliveryStep(deliveryId) {
    return deliveryStepKeys[deliveryId] ?? 0;
  }

  function setDeliveryStep(deliveryId, stepIndex) {
    setDeliveryStepKeys((currentDeliveryStepKeys) => ({
      ...currentDeliveryStepKeys,
      [deliveryId]: Math.max(0, Math.min(stepIndex, 3)),
    }));
  }

  async function handlePhotoChange(delivery, file, photoField, photosField) {
    if (!file) {
      return;
    }

    await handlePhotosChange(delivery, [file], photoField, photosField);
  }

  async function handlePhotosChange(delivery, files, photoField, photosField) {
    const selectedFiles = Array.from(files || []).filter(Boolean);

    if (selectedFiles.length === 0) {
      return;
    }

    const deliveryStopKey = getDeliveryStopKey(delivery);
    const proofTargetDeliveries = isDriverView
      ? deliveries.filter(
          (candidate) =>
            !isDeliveryComplete(candidate) &&
            getDeliveryStopKey(candidate) === deliveryStopKey,
        )
      : [delivery];
    const remainingSlotsByDelivery = proofTargetDeliveries.map(
      (targetDelivery) => {
        const savedDeliveryPhotos = getPhotoList(
          targetDelivery,
          "deliveryPhoto",
          "deliveryPhotos",
        );
        const savedHardwarePhotos = getPhotoList(
          targetDelivery,
          "hardwarePhoto",
          "hardwarePhotos",
        );
        const savedTarpPhotos = getPhotoList(
          targetDelivery,
          "tarpPhoto",
          "tarpPhotos",
        );

        return Math.max(
          0,
          DELIVERY_PROOF_PHOTO_SAFETY_LIMIT -
            savedDeliveryPhotos.length -
            savedHardwarePhotos.length -
            savedTarpPhotos.length,
        );
      },
    );
    const remainingPhotoSlots = Math.max(
      0,
      Math.min(...remainingSlotsByDelivery),
    );

    if (remainingPhotoSlots === 0) {
      setError(
        `This delivery has reached the safety limit of ${DELIVERY_PROOF_PHOTO_SAFETY_LIMIT} proof photos.`,
      );
      return;
    }

    const filesToSave = selectedFiles.slice(0, remainingPhotoSlots);
    const skippedPhotoCount = selectedFiles.length - filesToSave.length;

    setPhotoUploadStatus((currentStatus) => ({
      activeBatches: currentStatus.activeBatches + 1,
      fileCount: currentStatus.fileCount + filesToSave.length,
    }));

    setError("");
    setUpdatingDeliveryId(delivery.id);
    setActiveDriverDeliveryId(delivery.id);
    setDeliveryStep(delivery.id, 2);
    setOpenDeliveryKeys((currentOpenDeliveryKeys) => ({
      ...currentOpenDeliveryKeys,
      [delivery.id]: true,
    }));

    try {
      await waitForNextPaint();

      const category =
        photosField === "hardwarePhotos"
          ? "hardware"
          : photosField === "tarpPhotos"
            ? "tarp"
            : "material";
      const compactedFieldsByDelivery = new Map(
        proofTargetDeliveries.map((targetDelivery) => [
          targetDelivery.id,
          compactDeliveryProofPhotoFields(targetDelivery),
        ]),
      );
      const savedPhotosByDelivery = new Map(
        proofTargetDeliveries.map((targetDelivery) => [
          targetDelivery.id,
          [...compactedFieldsByDelivery.get(targetDelivery.id)[photosField]],
        ]),
      );
      let savedPhotoCount = 0;
      let failedPhotoCount = 0;
      let firstPhotoError = null;

      // Upload and attach each photo before starting the next one. This keeps
      // mobile memory use predictable and preserves successful photos when a
      // later file loses connection or cannot be decoded.
      for (const file of filesToSave) {
        for (const targetDelivery of proofTargetDeliveries) {
          try {
            const photo = await uploadDeliveryProofPhoto({
              deliveryId: targetDelivery.id,
              category,
              file,
            });
            const currentPhotos = savedPhotosByDelivery.get(targetDelivery.id);
            const nextPhotos = [...currentPhotos, photo];

            await onUpdateDelivery(targetDelivery.id, {
              ...compactedFieldsByDelivery.get(targetDelivery.id),
              [photoField]: photo,
              [photosField]: nextPhotos,
            });

            savedPhotosByDelivery.set(targetDelivery.id, nextPhotos);

            if (targetDelivery.id === delivery.id) {
              savedPhotoCount += 1;
            }
          } catch (photoError) {
            console.error("Unable to save delivery photo:", photoError);
            firstPhotoError ||= photoError;

            if (targetDelivery.id === delivery.id) {
              failedPhotoCount += 1;
            }
          }
        }
      }

      if (failedPhotoCount > 0) {
        setError(
          savedPhotoCount > 0
            ? `Saved ${savedPhotoCount} photo${savedPhotoCount === 1 ? "" : "s"}, but ${failedPhotoCount} could not be saved. Check the connection and retry only the missing photo${failedPhotoCount === 1 ? "" : "s"}.`
            : getDeliveryPhotoUploadError(firstPhotoError),
        );
      } else if (skippedPhotoCount > 0) {
        setError(
          `Saved ${savedPhotoCount} photo${savedPhotoCount === 1 ? "" : "s"}. ${skippedPhotoCount} ${skippedPhotoCount === 1 ? "was" : "were"} skipped because this delivery reached its ${DELIVERY_PROOF_PHOTO_SAFETY_LIMIT}-photo safety limit.`,
        );
      }
    } catch (photoError) {
      console.error("Unable to save delivery photo:", photoError);
      setError(getDeliveryPhotoUploadError(photoError));
    } finally {
      setPhotoUploadStatus((currentStatus) => ({
        activeBatches: Math.max(0, currentStatus.activeBatches - 1),
        fileCount: Math.max(0, currentStatus.fileCount - filesToSave.length),
      }));
      setUpdatingDeliveryId("");
    }
  }

  async function handleReassignDriver(delivery, nextDriver) {
    if (!nextDriver || nextDriver === delivery.driver) {
      return;
    }

    const conflict = findDriverScheduleConflict(
      delivery,
      deliveries,
      nextDriver,
    );

    if (conflict) {
      setError(
        `${nextDriver} already has order ${conflict.orderNumber} scheduled ${getDeliveryTimeRange(
          conflict,
        )}.`,
      );
      return;
    }

    const currentAssignments = Array.isArray(delivery.dispatchAssignments)
      ? delivery.dispatchAssignments
      : [];
    const nextAssignments =
      currentAssignments.length > 0
        ? currentAssignments.map((assignment, assignmentIndex) =>
            assignmentIndex === 0
              ? { ...assignment, driver: nextDriver }
              : assignment,
          )
        : [
            {
              id: "truck-1",
              driver: nextDriver,
              vehicleId: delivery.vehicleId || "",
              vehicleTitle: delivery.vehicleTitle || "",
              vehicleBadge: delivery.vehicleBadge || "",
            },
          ];

    setReassigningDeliveryId(delivery.id);
    setError("");

    try {
      const groupedDeliveries = delivery.deliveryCalendarGroupId
        ? deliveries.filter(
            (candidate) =>
              !isDeliveryComplete(candidate) &&
              candidate.deliveryCalendarGroupId ===
                delivery.deliveryCalendarGroupId,
          )
        : [delivery];

      for (const groupedDelivery of groupedDeliveries) {
        await onUpdateDelivery(groupedDelivery.id, {
          driver: nextDriver,
          drivers: nextAssignments
            .map((assignment) => assignment.driver)
            .filter(Boolean),
          dispatchAssignments: nextAssignments,
          updatedAt: new Date().toISOString(),
        });
      }
      setPendingDriverSelections((currentSelections) => {
        const nextSelections = { ...currentSelections };
        delete nextSelections[delivery.id];
        return nextSelections;
      });
    } catch (updateError) {
      console.error("Unable to change delivery driver:", updateError);
      setError("Unable to change that delivery driver. Try again.");
    } finally {
      setReassigningDeliveryId("");
    }
  }

  async function handleSendBackToDispatch(delivery) {
    if (!canEditDeliveries || isDriverView) {
      return;
    }

    setError("");
    setUpdatingDeliveryId(delivery.id);

    try {
      const groupedDeliveries = delivery.deliveryCalendarGroupId
        ? deliveries.filter(
            (candidate) =>
              !isDeliveryComplete(candidate) &&
              candidate.deliveryCalendarGroupId ===
                delivery.deliveryCalendarGroupId,
          )
        : [delivery];

      for (const groupedDelivery of groupedDeliveries) {
        await onUpdateDelivery(groupedDelivery.id, {
          dispatchStatus: "needsDispatch",
          driver: "",
          drivers: [],
          vehicleId: "",
          vehicleTitle: "",
          vehicleBadge: "",
          dispatchAssignments: [],
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (updateError) {
      console.error("Unable to send delivery back to dispatch:", updateError);
      setError("Unable to send that delivery back to dispatch. Try again.");
    } finally {
      setUpdatingDeliveryId("");
    }
  }

  async function handleCompleteDelivery(delivery) {
    const deliveryStopKey = getDeliveryStopKey(delivery);
    const deliveriesAtStop = isDriverView
      ? deliveries.filter(
          (candidate) =>
            !isDeliveryComplete(candidate) &&
            getDeliveryStopKey(candidate) === deliveryStopKey,
        )
      : [delivery];
    const deliveryMissingProof = deliveriesAtStop.find((stopDelivery) => {
      const deliveryPhotos = getPhotoList(
        stopDelivery,
        "deliveryPhoto",
        "deliveryPhotos",
      );
      const hardwarePhotos = getPhotoList(
        stopDelivery,
        "hardwarePhoto",
        "hardwarePhotos",
      );
      const tarpPhotos = getPhotoList(
        stopDelivery,
        "tarpPhoto",
        "tarpPhotos",
      );

      return getMissingPhotoRequirementText(
        stopDelivery,
        deliveryPhotos,
        hardwarePhotos,
        tarpPhotos,
      );
    });

    if (deliveryMissingProof) {
      const deliveryPhotos = getPhotoList(
        deliveryMissingProof,
        "deliveryPhoto",
        "deliveryPhotos",
      );
      const hardwarePhotos = getPhotoList(
        deliveryMissingProof,
        "hardwarePhoto",
        "hardwarePhotos",
      );
      const tarpPhotos = getPhotoList(
        deliveryMissingProof,
        "tarpPhoto",
        "tarpPhotos",
      );
      const missingRequirement = getMissingPhotoRequirementText(
        deliveryMissingProof,
        deliveryPhotos,
        hardwarePhotos,
        tarpPhotos,
      );

      setError(
        `${missingRequirement} before completing order ${deliveryMissingProof.orderNumber}.`,
      );
      return;
    }

    setError("");
    setUpdatingDeliveryId(delivery.id);

    try {
      const deliveredAt = new Date().toISOString();

      await Promise.all(
        deliveriesAtStop.map((stopDelivery) =>
          onUpdateDelivery(stopDelivery.id, {
            status: "complete",
            deliveredAt,
          }),
        ),
      );
    } finally {
      setUpdatingDeliveryId("");
    }
  }

  if (isDriverView) {
    const currentDeliveryPhotos = currentDriverDelivery
      ? getPhotoList(
          currentDriverDelivery,
          "deliveryPhoto",
          "deliveryPhotos",
        )
      : [];
    const currentHardwarePhotos = currentDriverDelivery
      ? getPhotoList(
          currentDriverDelivery,
          "hardwarePhoto",
          "hardwarePhotos",
        )
      : [];
    const currentTarpPhotos = currentDriverDelivery
      ? getPhotoList(currentDriverDelivery, "tarpPhoto", "tarpPhotos")
      : [];
    const currentScopeSummary = currentDriverDelivery
      ? getDeliveryScopeSummary(currentDriverDelivery)
      : null;
    const currentDriverStopHasHardware = currentDriverStopDeliveries.some(
      (stopDelivery) => Boolean(stopDelivery.hasHardware),
    );
    const currentDriverStopNeedsTarp = currentDriverStopDeliveries.some(
      (stopDelivery) => Boolean(stopDelivery.needsTarp),
    );
    const currentDriverStopItemCount = currentDriverStopDeliveries.reduce(
      (itemCount, stopDelivery) =>
        itemCount +
        (Array.isArray(stopDelivery.items) ? stopDelivery.items.length : 0),
      0,
    );
    const isCurrentDriverGroupOpen = currentDriverStop
      ? openDriverGroupKeys[currentDriverStop.key] === true
      : false;
    const currentDriverFlowDelivery = currentDriverDelivery
      ? {
          ...currentDriverDelivery,
          hasHardware: currentDriverStopHasHardware,
          needsTarp: currentDriverStopNeedsTarp,
        }
      : null;
    const currentDeliveryStep = currentDriverDelivery
      ? getDeliveryStep(currentDriverDelivery.id)
      : 0;

    return (
      <PageContainer>
        {photoUploadStatus.activeBatches > 0 ? (
          <PhotoUploadOverlay fileCount={photoUploadStatus.fileCount} />
        ) : null}
        <div className="mb-5">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#FC2C38]">
            Driver
          </p>

          <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">
            My Deliveries
          </h1>

          <p className="mt-2 text-base font-semibold text-slate-500">
            Focus on the current stop. Finish it, then move to the next one.
          </p>
        </div>

        {error ? (
          <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {error}
          </div>
        ) : null}

        {!currentDriverDelivery ? (
          <EmptyState
            title="No deliveries assigned"
            description="Assigned delivery orders will show here when dispatch sends them to you."
          />
        ) : (
          <div className="space-y-5">
            <DeliveryRouteOverview
              deliveries={openDeliveries}
              activeDeliveryId={currentDriverDelivery.id}
              onSelectDelivery={handleSelectDriverDelivery}
            />

            {currentDriverStopDeliveries.length > 1 ? (
              <section className="overflow-hidden rounded-3xl border-2 border-blue-300 bg-blue-50 shadow-sm">
                <button
                  type="button"
                  onClick={() =>
                    setOpenDriverGroupKeys((currentOpenGroupKeys) => ({
                      ...currentOpenGroupKeys,
                      [currentDriverStop.key]: !isCurrentDriverGroupOpen,
                    }))
                  }
                  className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
                  aria-expanded={isCurrentDriverGroupOpen}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">
                        One stop · grouped delivery
                      </p>
                      <span className="rounded-full bg-blue-700 px-2.5 py-1 text-[10px] font-black text-white">
                        {currentDriverStopDeliveries.length} orders
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-black text-blue-950">
                      {formatCustomerName(currentDriverDelivery.customerName)}
                    </p>
                    <p className="mt-1 text-xs font-bold text-blue-700">
                      {currentDriverStopItemCount} material {currentDriverStopItemCount === 1 ? "line" : "lines"} · one photo set
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-white text-blue-700 shadow-sm">
                    <ChevronDown
                      className={`h-5 w-5 transition-transform ${
                        isCurrentDriverGroupOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                {isCurrentDriverGroupOpen ? (
                  <div className="border-t border-blue-200 p-3">
                    <p className="mb-3 text-xs font-bold text-blue-900">
                      Review each order and its material list. The stop shares the same address, driver, truck, and proof photos.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {currentDriverStopDeliveries.map((stopDelivery) => {
                        const stopItems = Array.isArray(stopDelivery.items)
                          ? stopDelivery.items
                          : [];
                        const isCurrentOrder =
                          stopDelivery.id === currentDriverDelivery.id;

                        return (
                          <button
                            key={stopDelivery.id}
                            type="button"
                            onClick={() => handleSelectDriverDelivery(stopDelivery.id)}
                            className={`rounded-2xl border p-3 text-left transition ${
                              isCurrentOrder
                                ? "border-blue-600 bg-white shadow-sm ring-2 ring-blue-100"
                                : "border-blue-200 bg-white/80 hover:border-blue-400"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-xs font-black uppercase tracking-[0.1em] text-blue-700">
                                  Order {stopDelivery.orderNumber || "—"}
                                </p>
                                <p className="mt-1 truncate text-sm font-black text-slate-950">
                                  {formatCustomerName(stopDelivery.customerName)}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-600">
                                {stopItems.length} {stopItems.length === 1 ? "item" : "items"}
                              </span>
                            </div>
                            <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                              {stopItems.slice(0, 4).map((item, itemIndex) => (
                                <p
                                  key={`${stopDelivery.id}-driver-material-${itemIndex}`}
                                  className="truncate text-xs font-bold text-slate-600"
                                >
                                  QTY {item.quantity || item.qty || "—"} · {item.description || item.name || item.itemNumber || "Material"}
                                </p>
                              ))}
                              {stopItems.length > 4 ? (
                                <p className="text-xs font-black text-blue-700">
                                  +{stopItems.length - 4} more material lines
                                </p>
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            <section>
              <p className="mb-3 text-xs font-black uppercase tracking-[0.18em] text-slate-500">
                Current Delivery
              </p>

              <div id={`driver-delivery-${currentDriverDelivery.id}`}>
                <MobileDeliveryFlowCard
                  delivery={currentDriverFlowDelivery}
                  deliveryIndex={Math.max(
                    currentDriverStopIndex,
                    0,
                  )}
                  deliveryCount={driverDeliveryStops.length}
                  deliveryStep={currentDeliveryStep}
                  setDeliveryStep={setDeliveryStep}
                  isUpdating={updatingDeliveryId === currentDriverDelivery.id}
                  deliveryPhotos={currentDeliveryPhotos}
                  hardwarePhotos={currentHardwarePhotos}
                  tarpPhotos={currentTarpPhotos}
                  scopeSummary={currentScopeSummary}
                  contactPhone={
                    currentDriverDelivery.contactPhone ||
                    currentDriverDelivery.phoneNumber ||
                    ""
                  }
                  deliveryLocationNotes={
                    currentDriverDelivery.deliveryLocationNotes ||
                    currentDriverDelivery.returnNotes ||
                    currentDriverDelivery.deliveryNotes ||
                    ""
                  }
                  generalNotes={
                    currentDriverDelivery.generalNotes ||
                    currentDriverDelivery.returnNotes ||
                    ""
                  }
                  onPhotoChange={handlePhotoChange}
                  onPhotosChange={handlePhotosChange}
                  onCompleteDelivery={handleCompleteDelivery}
                  onViewPhoto={setViewingPhoto}
                  isFocusedDriverView
                  stopDeliveryCount={currentDriverStopDeliveries.length}
                />
              </div>
            </section>

            {upNextDriverDeliveries.length > 0 ? (
              <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">
                    Up Next
                  </p>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-600">
                    {upNextDriverDeliveries.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {upNextDriverDeliveries.map((delivery, index) => {
                    const stopDeliveries = Array.isArray(
                      delivery._groupedStopDeliveries,
                    )
                      ? delivery._groupedStopDeliveries
                      : [delivery];
                    const items = stopDeliveries.flatMap((stopDelivery) =>
                      Array.isArray(stopDelivery.items)
                        ? stopDelivery.items
                        : [],
                    );
                    const upNextScopeSummary = getDeliveryScopeSummary(delivery);

                    return (
                      <article
                        key={delivery.id}
                        className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectDriverDelivery(delivery.id)}
                          className="flex w-full items-start justify-between gap-3 text-left"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-400">
                              Stop {index + 2} of {driverDeliveryStops.length}
                            </p>
                            <h2 className="mt-1 truncate text-xl font-black text-slate-900">
                              {formatCustomerName(delivery.customerName)}
                            </h2>
                            <p className="mt-1 text-sm font-bold text-slate-500">
                              {stopDeliveries.length > 1
                                ? `${stopDeliveries.length} grouped orders: ${stopDeliveries
                                    .map(
                                      (stopDelivery) =>
                                        stopDelivery.orderNumber || "—",
                                    )
                                    .join(", ")}`
                                : `Order #${delivery.orderNumber}`}
                            </p>
                          </div>

                          <ChevronDown
                            className="mt-2 h-5 w-5 shrink-0 text-slate-400"
                            aria-hidden="true"
                          />
                        </button>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-slate-700">
                            {getDeliveryTimeRange(delivery)}
                          </span>
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-slate-700">
                            {stopDeliveries.length > 1
                              ? `${items.length} material ${items.length === 1 ? "line" : "lines"}`
                              : getDeliveryItemsLabel(items, upNextScopeSummary)}
                          </span>
                          {stopDeliveries.length > 1 ? (
                            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-black text-blue-800">
                              One shared stop
                            </span>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {photoUploadStatus.activeBatches > 0 ? (
        <PhotoUploadOverlay fileCount={photoUploadStatus.fileCount} />
      ) : null}
      <Breadcrumbs
        items={[
          { label: "Deliveries", onClick: () => onPageChange?.("deliveries") },
          { label: "To Be Delivered" },
        ]}
      />

      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FC2C38]">
          Deliveries
        </p>

        <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-900">
          To Be Delivered
        </h1>

        <p className="mt-2 text-lg text-slate-500">
          Driver orders, delivery photos, and hardware reminders.
        </p>
      </div>

      {error ? (
        <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}

      {driverNames.length > 0 ? (
        <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="mb-3 text-sm font-black text-slate-900">
            Filter by driver
          </p>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {["All", ...driverNames].map((driverName) => {
              const isSelected = selectedDriver === driverName;

              return (
                <button
                  key={driverName}
                  type="button"
                  onClick={() => setSelectedDriver(driverName)}
                  className={`shrink-0 rounded-full px-4 py-2 text-sm font-black transition ${
                    isSelected
                      ? "bg-[#FC2C38] text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                  }`}
                >
                  {driverName}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {driverGroups.length === 0 ? (
        <EmptyState
          title={
            openDeliveries.length === 0
              ? "No deliveries waiting"
              : "No deliveries for this driver"
          }
          description={
            openDeliveries.length === 0
              ? "Open delivery orders will appear here by driver."
              : "Choose another driver or switch back to All."
          }
        />
      ) : (
        <div className="space-y-6">
          {driverGroups.map((driverGroup) => (
            <section
              key={driverGroup.driver}
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <button
                type="button"
                onClick={() => toggleDriver(driverGroup.driver)}
                className="flex w-full items-center justify-between gap-4 border-b border-slate-200 pb-4 text-left transition hover:text-[#FC2C38]"
                aria-expanded={isDriverOpen(driverGroup.driver)}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-[#FC2C38]">
                    <Truck className="h-6 w-6" aria-hidden="true" />
                  </div>

                  <div>
                    <h2 className="text-2xl font-black tracking-tight text-slate-900">
                      {driverGroup.driver}
                    </h2>

                    <p className="text-sm font-bold text-slate-500">
                      {driverGroup.deliveries.length}{" "}
                      {driverGroup.deliveries.length === 1
                        ? "order"
                        : "orders"}
                    </p>
                  </div>
                </div>

                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm">
                  <ChevronDown
                    className={`h-5 w-5 transition-transform ${
                      isDriverOpen(driverGroup.driver)
                        ? "rotate-180"
                        : ""
                    }`}
                    aria-hidden="true"
                    strokeWidth={2.6}
                  />
                </span>
              </button>

              {isDriverOpen(driverGroup.driver) ? (
              <div className="mt-5 space-y-4">
                {driverGroup.deliveries.map((delivery, deliveryIndex) => {
                  const items = Array.isArray(delivery.items)
                    ? delivery.items
                    : [];
                  const isUpdating =
                    updatingDeliveryId === delivery.id;
                  const contactPhone =
                    delivery.contactPhone || delivery.phoneNumber || "";
                  const deliveryLocationNotes =
                    delivery.deliveryLocationNotes ||
                    delivery.returnNotes ||
                    delivery.deliveryNotes ||
                    "";
                  const generalNotes =
                    delivery.generalNotes || delivery.returnNotes || "";
                  const scopeSummary = getDeliveryScopeSummary(delivery);
                  const deliveryIsOpen = isDeliveryOpen(
                    delivery.id,
                    deliveryIndex,
                  );
                  const deliveryStep = getDeliveryStep(delivery.id);
                  const deliveryPhotos = getPhotoList(
                    delivery,
                    "deliveryPhoto",
                    "deliveryPhotos",
                  );
                  const hardwarePhotos = getPhotoList(
                    delivery,
                    "hardwarePhoto",
                    "hardwarePhotos",
                  );
                  const tarpPhotos = getPhotoList(
                    delivery,
                    "tarpPhoto",
                    "tarpPhotos",
                  );
                  const proofPhotoCount =
                    deliveryPhotos.length +
                    hardwarePhotos.length +
                    tarpPhotos.length;
                  const proofPhotoLimitReached =
                    proofPhotoCount >= DELIVERY_PROOF_PHOTO_SAFETY_LIMIT;
                  const {
                    requiredDeliveryPhotos,
                    hasRequiredDeliveryPhotos,
                    hasRequiredHardwarePhotos,
                    hasRequiredTarpPhotos,
                  } = getPhotoRequirementState(
                    delivery,
                    deliveryPhotos,
                    hardwarePhotos,
                    tarpPhotos,
                  );
                  const canCompleteDelivery =
                    hasRequiredDeliveryPhotos &&
                    hasRequiredHardwarePhotos &&
                    hasRequiredTarpPhotos;
                  const missingPhotoRequirementText =
                    getMissingPhotoRequirementText(
                      delivery,
                      deliveryPhotos,
                      hardwarePhotos,
                      tarpPhotos,
                    );
                  const deliveryOrderDocuments =
                    getDeliveryOrderDocuments(delivery);

                  return (
                    <div
                      key={delivery.id}
                      onDragOver={(event) => {
                        if (!canEditDeliveries || !draggingDeliveryId) {
                          return;
                        }

                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        setDragOverDeliveryId(delivery.id);
                      }}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) {
                          setDragOverDeliveryId("");
                        }
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        handleDropDelivery(
                          driverGroup.deliveries,
                          delivery,
                        );
                      }}
                      className={`rounded-2xl transition-all ${
                        dragOverDeliveryId === delivery.id &&
                        draggingDeliveryId !== delivery.id
                          ? "ring-4 ring-blue-200 ring-offset-2"
                          : ""
                      } ${
                        draggingDeliveryId === delivery.id
                          ? "opacity-60"
                          : ""
                      }`}
                    >
                      {canEditDeliveries ? (
                        <div className="mb-2 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 lg:hidden">
                          <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                            Route order
                          </span>
                          {renderRouteOrderControls(
                            driverGroup.deliveries,
                            delivery,
                            { compact: true },
                          )}
                        </div>
                      ) : null}

                      <MobileDeliveryFlowCard
                        delivery={delivery}
                        deliveryIndex={deliveryIndex}
                        deliveryCount={driverGroup.deliveries.length}
                        deliveryStep={deliveryStep}
                        setDeliveryStep={setDeliveryStep}
                        isUpdating={isUpdating}
                        deliveryPhotos={deliveryPhotos}
                        hardwarePhotos={hardwarePhotos}
                        tarpPhotos={tarpPhotos}
                        scopeSummary={scopeSummary}
                        contactPhone={contactPhone}
                        deliveryLocationNotes={deliveryLocationNotes}
                        generalNotes={generalNotes}
                        onPhotoChange={handlePhotoChange}
                        onPhotosChange={handlePhotosChange}
                        onCompleteDelivery={handleCompleteDelivery}
                        onViewPhoto={setViewingPhoto}
                      />

                      {canEditDeliveries ? (
                        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 lg:hidden">
                          <button
                            type="button"
                            onClick={() => handleSendBackToDispatch(delivery)}
                            disabled={isUpdating}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-black text-amber-800 shadow-sm transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <RotateCcw
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            Send back to dispatch
                          </button>
                        </div>
                      ) : null}

                    <article className="hidden rounded-2xl border border-slate-200 bg-slate-50 p-4 lg:block">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <button
                          type="button"
                          onClick={() => toggleDelivery(delivery.id)}
                          className="min-w-0 flex-1 text-left"
                          aria-expanded={deliveryIsOpen}
                        >
                          <span className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                            {deliveryIndex === 0 ? "Next Delivery" : "Queued"} ·
                            Order {delivery.orderNumber}
                          </span>

                          <span className="mt-1 block text-2xl font-black tracking-tight text-slate-900">
                            {formatCustomerName(delivery.customerName)}
                          </span>

                          <span className="mt-2 flex items-start gap-2 text-sm font-bold leading-5 text-slate-600">
                            <MapPin
                              className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                              aria-hidden="true"
                            />
                            <span>
                              {delivery.address || "Delivery address not entered"}
                            </span>
                          </span>

                          <span className="mt-3 flex flex-wrap gap-2">
                            <span className="inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-1.5 text-sm font-black text-[#FC2C38]">
                              <CalendarDays
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              {formatDeliveryDateLabel(delivery.deliveryDate)}
                            </span>

                            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-slate-700">
                              <Clock className="h-4 w-4" aria-hidden="true" />
                              {getDeliveryTimeRange(delivery)}
                            </span>

                            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-black text-emerald-700">
                              Back {getDeliveryBackAroundLabel(delivery)}
                            </span>

                            <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-black text-blue-700">
                              Site around {getDeliverySiteArrivalLabel(delivery)}
                            </span>

                            {delivery.driverTargetArrivalTime ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-violet-50 px-3 py-1.5 text-sm font-black text-violet-700">
                                <Clock
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                                Be there{" "}
                                {formatTimeLabel(
                                  delivery.driverTargetArrivalTime,
                                )}
                              </span>
                            ) : null}

                            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-slate-700">
                              <Truck className="h-4 w-4" aria-hidden="true" />
                              {delivery.unloadType}
                            </span>

                            {delivery.unloadType === "Forklift" &&
                            delivery.forkliftType ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1.5 text-sm font-black text-orange-800">
                                {formatForkliftLabel(delivery.forkliftType)}
                              </span>
                            ) : null}

                            {[
                              "return",
                              "vendorReturn",
                              "hotShot",
                              "priority",
                            ].includes(delivery.deliveryType) ? (
                              <span
                                className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-black ${
                                  delivery.deliveryType === "return"
                                    ? "bg-blue-50 text-blue-700"
                                    : delivery.deliveryType === "vendorReturn"
                                      ? "bg-amber-50 text-amber-800"
                                    : delivery.deliveryType === "hotShot"
                                      ? "bg-red-50 text-[#FC2C38]"
                                      : "bg-amber-50 text-amber-800"
                                }`}
                              >
                                {formatDeliveryTypeLabel(delivery.deliveryType)}
                              </span>
                            ) : null}

                            {delivery.needsTarp ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-black text-blue-700">
                                <CloudRain
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                                Tarp
                              </span>
                            ) : null}
                          </span>
                        </button>

                        <div className="flex flex-col gap-2 sm:flex-row lg:items-start">
                          {renderRouteOrderControls(
                            driverGroup.deliveries,
                            delivery,
                            { allowDrag: true },
                          )}

                          <button
                            type="button"
                            onClick={() => toggleDelivery(delivery.id)}
                            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-100"
                          >
                            {deliveryIsOpen ? "Close" : "Open"}
                            <ChevronDown
                              className={`h-4 w-4 transition-transform ${
                                deliveryIsOpen ? "rotate-180" : ""
                              }`}
                              aria-hidden="true"
                            />
                          </button>

                          {canEditDeliveries ? (
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenDeliveryActionMenuId(
                                    openDeliveryActionMenuId === delivery.id
                                      ? ""
                                      : delivery.id,
                                  )
                                }
                                className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 shadow-sm transition hover:bg-slate-100"
                                aria-label={`More actions for order ${delivery.orderNumber}`}
                                aria-haspopup="menu"
                                aria-expanded={
                                  openDeliveryActionMenuId === delivery.id
                                }
                              >
                                <MoreHorizontal
                                  className="h-5 w-5"
                                  aria-hidden="true"
                                />
                              </button>

                              {openDeliveryActionMenuId === delivery.id ? (
                                <div
                                  className="absolute right-0 top-full z-30 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
                                  role="menu"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenDeliveryActionMenuId("");
                                      onEditDelivery(delivery.id);
                                    }}
                                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-black text-slate-700 transition hover:bg-slate-50"
                                    role="menuitem"
                                  >
                                    <Edit3
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                    Edit delivery
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenDeliveryActionMenuId("");
                                      handleSendBackToDispatch(delivery);
                                    }}
                                    disabled={isUpdating}
                                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-black text-amber-800 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
                                    role="menuitem"
                                  >
                                    <RotateCcw
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                    Send back to dispatch
                                  </button>

                                  {onDeleteDelivery ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenDeliveryActionMenuId("");
                                        onDeleteDelivery(delivery.id);
                                      }}
                                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-black text-[#FC2C38] transition hover:bg-red-50"
                                      role="menuitem"
                                    >
                                      <Trash2
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                      />
                                      Delete delivery
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          ) : null}

                          <a
                            href={getDirectionsUrl(delivery.address)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FC2C38] px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-red-600"
                          >
                            Directions
                            <ExternalLink
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </a>
                        </div>
                      </div>

                      {deliveryIsOpen ? (
                      <>
                      {canEditDeliveries && driverOptions.length > 0 ? (
                        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                            <div>
                              <p className="text-sm font-black text-slate-900">
                                Assigned Driver
                              </p>
                              <p className="mt-1 text-sm font-semibold text-slate-500">
                                Change who sees this delivery in their driver view.
                              </p>
                            </div>

                            {(() => {
                              const selectedReassignDriver =
                                pendingDriverSelections[delivery.id] ??
                                delivery.driver ??
                                "";
                              const reassignConflict =
                                selectedReassignDriver &&
                                selectedReassignDriver !== delivery.driver
                                  ? findDriverScheduleConflict(
                                      delivery,
                                      deliveries,
                                      selectedReassignDriver,
                                    )
                                  : null;
                              const canSaveReassign =
                                Boolean(selectedReassignDriver) &&
                                selectedReassignDriver !== delivery.driver &&
                                !reassignConflict &&
                                reassigningDeliveryId !== delivery.id;

                              return (
                                <div className="w-full space-y-2 lg:max-w-xl">
                                  <div className="flex flex-col gap-2 sm:flex-row">
                                    <label className="block flex-1">
                                      <span className="sr-only">
                                        Change delivery driver
                                      </span>
                                      <select
                                        value={selectedReassignDriver}
                                        onChange={(event) =>
                                          setPendingDriverSelections(
                                            (currentSelections) => ({
                                              ...currentSelections,
                                              [delivery.id]:
                                                event.target.value,
                                            }),
                                          )
                                        }
                                        disabled={
                                          reassigningDeliveryId === delivery.id
                                        }
                                        className="block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-black text-slate-900 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100 disabled:bg-slate-100 disabled:text-slate-400"
                                      >
                                        <option value="">
                                          Select driver...
                                        </option>
                                        {driverOptions.map((driverOption) => (
                                          <option
                                            key={driverOption}
                                            value={driverOption}
                                          >
                                            {driverOption}
                                          </option>
                                        ))}
                                      </select>
                                    </label>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleReassignDriver(
                                          delivery,
                                          selectedReassignDriver,
                                        )
                                      }
                                      disabled={!canSaveReassign}
                                      className="inline-flex items-center justify-center rounded-xl bg-slate-950 px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                                    >
                                      {reassigningDeliveryId === delivery.id
                                        ? "Saving..."
                                        : "Save"}
                                    </button>
                                  </div>

                                  {reassignConflict ? (
                                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
                                      {selectedReassignDriver} already has order{" "}
                                      {reassignConflict.orderNumber} scheduled{" "}
                                      {getDeliveryTimeRange(reassignConflict)}.
                                    </p>
                                  ) : selectedReassignDriver !==
                                    delivery.driver ? (
                                    <p className="text-xs font-bold text-slate-500">
                                      Click Save to confirm the driver change.
                                    </p>
                                  ) : null}
                                </div>
                              );
                            })()}
                          </div>
                        </section>
                      ) : null}

                      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                        <div className="grid grid-cols-4 gap-2">
                          {DRIVER_DELIVERY_STEPS.map((stepLabel, stepIndex) => {
                            const isActiveStep = deliveryStep === stepIndex;
                            const isCompleteStep = deliveryStep > stepIndex;

                            return (
                              <button
                                key={stepLabel}
                                type="button"
                                onClick={() =>
                                  setDeliveryStep(delivery.id, stepIndex)
                                }
                                className={`flex min-w-0 flex-col items-center gap-2 rounded-xl px-2 py-3 text-center transition ${
                                  isActiveStep
                                    ? "bg-slate-950 text-white shadow-sm"
                                    : isCompleteStep
                                      ? "bg-emerald-50 text-emerald-800"
                                      : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                                }`}
                                aria-current={isActiveStep ? "step" : undefined}
                              >
                                <span
                                  className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-black ${
                                    isActiveStep
                                      ? "bg-[#FC2C38] text-white"
                                      : isCompleteStep
                                        ? "bg-emerald-700 text-white"
                                        : "bg-white text-slate-500"
                                  }`}
                                >
                                  {isCompleteStep ? (
                                    <CheckCircle2
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    stepIndex + 1
                                  )}
                                </span>

                                <span className="text-[10px] font-black uppercase leading-4 tracking-[0.08em] sm:text-xs">
                                  {stepLabel}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {deliveryStep === 0 ? (
                      <div className="mt-4 grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
                        <section className="rounded-2xl border border-slate-200 bg-white p-4">
                          <p className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
                            <Clock
                              className="h-4 w-4 text-[#FC2C38]"
                              aria-hidden="true"
                            />
                            Schedule & Route
                          </p>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="rounded-xl bg-slate-50 px-4 py-3">
                              <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                                Window
                              </p>
                              <p className="mt-1 text-sm font-black text-slate-900">
                                {delivery.deliveryDate || "No date"} ·{" "}
                                {getDeliveryTimeRange(delivery)}
                              </p>
                            </div>

                            <div className="rounded-xl bg-emerald-50 px-4 py-3">
                              <p className="text-xs font-black uppercase tracking-[0.12em] text-emerald-700">
                                Back Around
                              </p>
                              <p className="mt-1 text-lg font-black text-emerald-800">
                                {getDeliveryBackAroundLabel(delivery)}
                              </p>
                            </div>
                          </div>

                          <p className="mt-3 text-sm font-bold text-slate-500">
                            Site arrival around{" "}
                            {getDeliverySiteArrivalLabel(delivery)}.
                          </p>

                          <p className="mt-2 text-sm font-bold text-slate-500">
                            {getDeliveryBlockSummary(delivery)}
                          </p>

                          <p className="mt-3 text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
                            Leaving From
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-600">
                            {delivery.deliveryOriginName || "Capital Lumber"}
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-500">
                            {delivery.deliveryOriginAddress ||
                              "3105 W State St, Boise, ID 83703"}
                          </p>
                        </section>

                        <section className="rounded-2xl border border-slate-200 bg-white p-4">
                        <p className="mb-2 flex items-center gap-2 text-sm font-black text-slate-900">
                          <MapPin
                            className="h-4 w-4 text-[#FC2C38]"
                            aria-hidden="true"
                          />
                          Delivery Address
                        </p>

                        <p className="text-sm font-semibold text-slate-600">
                          {delivery.address}
                        </p>

                          <a
                            href={getDirectionsUrl(delivery.address)}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-flex items-center gap-2 text-sm font-black text-[#FC2C38] transition hover:text-red-700"
                          >
                            Directions
                            <ExternalLink
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </a>
                        </section>
                      </div>
                      ) : null}

                      {deliveryStep === 1 ? (
                      <div className="mt-4">
                        <RoutePreviewCard delivery={delivery} />
                      </div>
                      ) : null}

                      {deliveryStep === 0 ? (
                        <div className="mt-4">
                          <DriverDeliveryInformation
                            delivery={delivery}
                            items={items}
                            contactPhone={contactPhone}
                            deliveryLocationNotes={deliveryLocationNotes}
                            generalNotes={generalNotes}
                          />
                        </div>
                      ) : null}

                      {deliveryStep === 0 &&
                      deliveryOrderDocuments.length > 0 ? (
                        <div className="mt-4">
                          <DeliveryOrderDocumentsPanel
                            delivery={delivery}
                            documents={deliveryOrderDocuments}
                          />
                        </div>
                      ) : null}

                      {deliveryStep === 2 && delivery.hasHardware ? (
                        <section className="mt-4 rounded-2xl border-2 border-[#FC2C38] bg-red-50 p-4">
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-3">
                              <ShieldAlert
                                className="mt-0.5 h-7 w-7 text-[#FC2C38]"
                                aria-hidden="true"
                              />

                              <div>
                                <p className="text-xl font-black text-slate-900">
                                  Hardware on this delivery
                                </p>

                                <p className="mt-1 text-sm font-bold text-red-700">
                                  At least one hardware photo is required before
                                  completing this order.
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 flex min-w-0 flex-col gap-3 rounded-2xl border border-red-200 bg-white p-4">
                            <span className="flex items-center gap-2 text-sm font-black text-slate-900">
                              <Camera
                                className="h-4 w-4 text-[#FC2C38]"
                                aria-hidden="true"
                              />
                              Hardware photo
                            </span>

                            <div className="grid gap-2 sm:grid-cols-2">
                              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FC2C38] px-4 py-2.5 text-sm font-black text-white">
                                <Camera className="h-4 w-4" aria-hidden="true" />
                                Take Photo
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  disabled={isUpdating || proofPhotoLimitReached}
                                  onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    handlePhotoChange(
                                      delivery,
                                      file,
                                      "hardwarePhoto",
                                      "hardwarePhotos",
                                    );
                                    event.target.value = "";
                                  }}
                                  className="sr-only"
                                />
                              </label>

                              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-700">
                                <Images className="h-4 w-4" aria-hidden="true" />
                                Upload Photo
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  disabled={isUpdating || proofPhotoLimitReached}
                                  onChange={(event) => {
                                    const files = Array.from(
                                      event.target.files || [],
                                    );
                                    handlePhotosChange(
                                      delivery,
                                      files,
                                      "hardwarePhoto",
                                      "hardwarePhotos",
                                    );
                                    event.target.value = "";
                                  }}
                                  className="sr-only"
                                />
                              </label>
                            </div>

                            {hardwarePhotos.length > 0 ? (
                              <span className="text-sm font-bold text-emerald-700">
                                {hardwarePhotos.length} hardware{" "}
                                {hardwarePhotos.length === 1
                                  ? "photo"
                                  : "photos"}{" "}
                                saved
                              </span>
                            ) : (
                              <span className="text-sm font-bold text-red-700">
                                Required when hardware is on the delivery.
                              </span>
                            )}
                          </div>

                          <div className="mt-4">
                            <PhotoPreviewGrid
                              photos={hardwarePhotos}
                              label="hardware photo"
                              onView={setViewingPhoto}
                            />
                          </div>
                        </section>
                      ) : null}

                      {deliveryStep === 2 && delivery.needsTarp ? (
                        <section className="mt-4 rounded-2xl border-2 border-blue-300 bg-blue-50 p-4">
                          <div className="flex items-start gap-3">
                            <CloudRain
                              className="mt-0.5 h-7 w-7 text-blue-700"
                              aria-hidden="true"
                            />

                            <div>
                              <p className="text-xl font-black text-slate-900">
                                Add wrapped views
                              </p>

                              <p className="mt-1 text-sm font-bold text-blue-700">
                                Add two wrapped views: one before wrapping and one
                                after the load is fully wrapped and secured.
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 rounded-2xl border border-blue-200 bg-white p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="flex items-center gap-2 text-sm font-black text-slate-900">
                                <Camera
                                  className="h-4 w-4 text-blue-700"
                                  aria-hidden="true"
                                />
                                Wrapped views
                              </span>

                              <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-black text-blue-800">
                                {tarpPhotos.length} saved · {MIN_TARP_PHOTOS} minimum
                              </span>
                            </div>

                            <div className="mt-3 grid gap-2 sm:grid-cols-2">
                              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-black text-white">
                                <Camera className="h-4 w-4" aria-hidden="true" />
                                Take Photo
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  disabled={isUpdating || proofPhotoLimitReached}
                                  onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    handlePhotoChange(
                                      delivery,
                                      file,
                                      "tarpPhoto",
                                      "tarpPhotos",
                                    );
                                    event.target.value = "";
                                  }}
                                  className="sr-only"
                                />
                              </label>

                              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2.5 text-sm font-black text-blue-800">
                                <Images className="h-4 w-4" aria-hidden="true" />
                                Upload Photos
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  disabled={isUpdating || proofPhotoLimitReached}
                                  onChange={(event) => {
                                    const files = Array.from(
                                      event.target.files || [],
                                    );
                                    handlePhotosChange(
                                      delivery,
                                      files,
                                      "tarpPhoto",
                                      "tarpPhotos",
                                    );
                                    event.target.value = "";
                                  }}
                                  className="sr-only"
                                />
                              </label>
                            </div>

                            <div className="mt-4">
                              <PhotoPreviewGrid
                                photos={tarpPhotos}
                                label="wrapped view"
                                onView={setViewingPhoto}
                              />
                            </div>
                          </div>
                        </section>
                      ) : null}

                      {deliveryStep === 0 && delivery.needsTarp ? (
                        <section className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
                          <p className="flex items-center gap-2 text-lg font-black text-slate-900">
                            <CloudRain
                              className="h-5 w-5 text-blue-700"
                              aria-hidden="true"
                            />
                            Tarp needed
                          </p>

                          <p className="mt-1 text-sm font-bold text-blue-700">
                            Make sure the load is tarped before leaving.
                          </p>
                        </section>
                      ) : null}

                      {deliveryStep === 0 &&
                      (scopeSummary.value !== "customItems" ||
                        scopeSummary.detail) ? (
                      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
                        <p className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
                          <Package
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                          Delivery Scope
                        </p>

                        <div className="rounded-xl bg-slate-50 px-4 py-3">
                          <p className="text-sm font-black uppercase tracking-[0.12em] text-[#FC2C38]">
                            {scopeSummary.value === "customItems"
                              ? "Delivery Notes"
                              : scopeSummary.label}
                          </p>

                          {scopeSummary.detail ? (
                            <p className="mt-1 text-base font-black text-slate-900">
                              {scopeSummary.detail}
                            </p>
                          ) : null}
                        </div>

                      </section>
                      ) : null}

                      {deliveryStep === 2 ? (
                      <>
                      <div className="mt-4">
                        <PhotoRequirementGuide delivery={delivery} />
                      </div>

                      <section className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex items-center gap-2 text-sm font-black text-slate-900">
                            <Camera
                              className="h-4 w-4 text-[#FC2C38]"
                              aria-hidden="true"
                            />
                            Completion
                          </p>
                          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-black text-blue-700">
                            {proofPhotoCount} photos saved · extras allowed
                          </span>
                        </div>

                        <div className="grid gap-3 lg:grid-cols-2">
                        <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                          <span className="flex items-center gap-2 text-sm font-black text-slate-900">
                            <Camera
                              className="h-4 w-4 text-[#FC2C38]"
                              aria-hidden="true"
                            />
                            {isReturnDelivery(delivery) ||
                            isVendorReturnDelivery(delivery)
                              ? "Pickup Photo"
                              : "Delivery Photos"}
                          </span>

                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">
                            {deliveryPhotos.length} saved · {requiredDeliveryPhotos} minimum
                          </span>

                          <div className="grid gap-2 sm:grid-cols-2">
                            <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white">
                              <Camera className="h-4 w-4" aria-hidden="true" />
                              Take Photo
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                disabled={isUpdating || proofPhotoLimitReached}
                                onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  handlePhotoChange(
                                    delivery,
                                    file,
                                    "deliveryPhoto",
                                    "deliveryPhotos",
                                  );
                                  event.target.value = "";
                                }}
                                className="sr-only"
                              />
                            </label>

                            <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-700">
                              <Images className="h-4 w-4" aria-hidden="true" />
                              Upload Photo
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                disabled={isUpdating || proofPhotoLimitReached}
                                onChange={(event) => {
                                  const files = Array.from(
                                    event.target.files || [],
                                  );
                                  handlePhotosChange(
                                    delivery,
                                    files,
                                    "deliveryPhoto",
                                    "deliveryPhotos",
                                  );
                                  event.target.value = "";
                                }}
                                className="sr-only"
                              />
                            </label>
                          </div>

                          {hasRequiredDeliveryPhotos ? (
                            <span className="text-sm font-bold text-emerald-700">
                              {deliveryPhotos.length} delivery{" "}
                              {deliveryPhotos.length === 1
                                ? "photo"
                                : "photos"}{" "}
                              saved
                            </span>
                          ) : (
                            <span className="max-w-full text-wrap text-xs font-semibold leading-5 text-slate-500">
                              {deliveryPhotos.length} of {requiredDeliveryPhotos}{" "}
                              required. Show the load, material detail, and final
                              placement clearly.
                            </span>
                          )}
                        </div>

                        <PhotoPreviewGrid
                          photos={deliveryPhotos}
                          label="delivery photo"
                          onView={setViewingPhoto}
                        />
                        </div>

                      </section>
                      </>
                      ) : null}

                      {deliveryStep === 3 ? (
                        <section className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                            <div>
                              <p className="text-xl font-black text-slate-900">
                                Complete this delivery
                              </p>

                              <p className="mt-1 text-sm font-bold text-emerald-800">
                                Confirm the required photos and condition before
                                closing order {delivery.orderNumber}.
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleCompleteDelivery(delivery)}
                              disabled={isUpdating || !canCompleteDelivery}
                              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-4 py-3.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 sm:px-5 sm:py-4 lg:w-auto"
                            >
                              <CheckCircle2
                                className="h-5 w-5"
                                aria-hidden="true"
                              />
                              Complete Delivery
                            </button>
                          </div>

                          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <div className="rounded-2xl bg-white px-4 py-3">
                              <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                                Delivery Photos
                              </p>
                              <p className="mt-1 text-2xl font-black text-slate-900">
                                {deliveryPhotos.length} saved · min {requiredDeliveryPhotos}
                              </p>
                            </div>

                            <div className="rounded-2xl bg-white px-4 py-3">
                              <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                                Hardware
                              </p>
                              <p className="mt-1 text-base font-black text-slate-900">
                                {delivery.hasHardware
                                  ? `${hardwarePhotos.length} saved · min ${MIN_HARDWARE_PHOTOS}`
                                  : "None"}
                              </p>
                            </div>

                            <div className="rounded-2xl bg-white px-4 py-3">
                              <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                                Wrapped views
                              </p>
                              <p className="mt-1 text-base font-black text-slate-900">
                                {delivery.needsTarp
                                  ? `${tarpPhotos.length} saved · min ${MIN_TARP_PHOTOS}`
                                  : "None"}
                              </p>
                            </div>

                            <div className="rounded-2xl bg-white px-4 py-3">
                              <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                                Back Around
                              </p>
                              <p className="mt-1 text-base font-black text-slate-900">
                                {getDeliveryBackAroundLabel(delivery)}
                              </p>
                            </div>
                          </div>

                          {!canCompleteDelivery ? (
                            <p className="mt-3 text-sm font-black text-red-700">
                              {missingPhotoRequirementText} before completing
                              this delivery.
                            </p>
                          ) : null}

                          {deliveryPhotos.length ||
                          hardwarePhotos.length ||
                          tarpPhotos.length ? (
                            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                              <PhotoPreviewGrid
                                photos={deliveryPhotos}
                                label="delivery photo"
                                onView={setViewingPhoto}
                              />

                              <PhotoPreviewGrid
                                photos={hardwarePhotos}
                                label="hardware photo"
                                onView={setViewingPhoto}
                              />

                              <PhotoPreviewGrid
                                photos={tarpPhotos}
                                label="wrapped view"
                                onView={setViewingPhoto}
                              />
                            </div>
                          ) : null}
                        </section>
                      ) : null}

                      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            setDeliveryStep(delivery.id, deliveryStep - 1)
                          }
                          disabled={deliveryStep === 0}
                          className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Back
                        </button>

                        {deliveryStep < DRIVER_DELIVERY_STEPS.length - 1 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDeliveryStep(delivery.id, deliveryStep + 1)
                            }
                            className="rounded-xl bg-[#FC2C38] px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-red-600"
                          >
                            Next:{" "}
                            {DRIVER_DELIVERY_STEPS[deliveryStep + 1]}
                          </button>
                        ) : null}
                      </div>
                      </>
                      ) : null}
                    </article>
                    </div>
                  );
                })}
              </div>
              ) : null}
            </section>
          ))}
        </div>
      )}

      {viewingPhoto?.dataUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={viewingPhoto.label || "Delivery photo"}
        >
          <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <p className="truncate text-sm font-black uppercase tracking-[0.12em] text-slate-700">
                {viewingPhoto.label || "Delivery Photo"}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void downloadDeliveryPhoto(
                      viewingPhoto,
                      viewingPhoto.label || "delivery-photo",
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setViewingPhoto(null)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-100"
                  aria-label="Close photo"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-950 p-3">
              <img
                src={viewingPhoto.dataUrl}
                alt={viewingPhoto.label || "Delivery photo"}
                className="max-h-[78vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </PageContainer>
  );
}
