import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  LogOut,
  MapPin,
  Package,
  UserRound,
  X,
} from "lucide-react";
import {
  formatYardDepartureTime,
  getDeliveryActivityDetails,
} from "../utils/truckYardActivity";

function getPhotoUrl(photo) {
  if (typeof photo === "string") return photo.trim();
  return String(photo?.url || photo?.dataUrl || "").trim();
}

function getDeliveryPhotos(delivery) {
  const photos = [];
  const seenUrls = new Set();

  const addPhoto = (photo, label) => {
    const url = getPhotoUrl(photo);
    if (!url || seenUrls.has(url)) return;

    seenUrls.add(url);
    photos.push({
      label: String(photo?.label || label).trim(),
      url,
    });
  };

  (Array.isArray(delivery?.deliveryPhotos)
    ? delivery.deliveryPhotos
    : []
  ).forEach((photo) => addPhoto(photo, "Delivery photo"));
  addPhoto(delivery?.deliveryPhoto, "Delivery photo");

  (Array.isArray(delivery?.hardwarePhotos)
    ? delivery.hardwarePhotos
    : []
  ).forEach((photo) => addPhoto(photo, "Hardware photo"));
  addPhoto(delivery?.hardwarePhoto, "Hardware photo");

  return photos;
}

function getDeliveryItems(delivery) {
  return (Array.isArray(delivery?.items) ? delivery.items : [])
    .map((item, index) => {
      const description = String(
        item?.description ||
          item?.itemDescription ||
          item?.name ||
          item?.productName ||
          item?.itemName ||
          "",
      ).trim();
      const quantity = String(item?.quantity || item?.qty || "").trim();

      if (!description && !quantity) return null;

      return {
        description: description || "Material",
        id: String(item?.id || item?.itemNumber || index),
        quantity,
      };
    })
    .filter(Boolean);
}

function formatTimelineDate(value) {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function TimelineStep({ complete, icon: Icon, label, value }) {
  return (
    <div
      className={
        "min-w-[10rem] flex-1 rounded-2xl border px-4 py-3 " +
        (complete
          ? "border-emerald-200 bg-emerald-50"
          : "border-slate-200 bg-slate-50")
      }
    >
      <div
        className={
          "flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.12em] " +
          (complete ? "text-emerald-700" : "text-slate-500")
        }
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {label}
      </div>
      <div className="mt-1.5 text-sm font-black text-slate-950">
        {value || "Not recorded"}
      </div>
    </div>
  );
}

function DeliveryDetailModal({
  departedAt,
  details,
  delivery,
  hasDeparture,
  hasReturned,
  onClose,
  returnedAt,
}) {
  const photos = getDeliveryPhotos(delivery);
  const items = getDeliveryItems(delivery);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [isPhotoViewerOpen, setIsPhotoViewerOpen] = useState(false);
  const activePhoto = photos[activePhotoIndex];
  const orderLabel = details.orderNumber
    ? "Order #" + details.orderNumber
    : "Completed delivery";

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (isPhotoViewerOpen) {
          setIsPhotoViewerOpen(false);
        } else {
          onClose();
        }
      } else if (
        isPhotoViewerOpen &&
        event.key === "ArrowLeft" &&
        photos.length > 1
      ) {
        setActivePhotoIndex((current) =>
          current === 0 ? photos.length - 1 : current - 1,
        );
      } else if (
        isPhotoViewerOpen &&
        event.key === "ArrowRight" &&
        photos.length > 1
      ) {
        setActivePhotoIndex((current) => (current + 1) % photos.length);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPhotoViewerOpen, onClose, photos.length]);

  const selectPreviousPhoto = () => {
    setActivePhotoIndex((current) =>
      current === 0 ? photos.length - 1 : current - 1,
    );
  };

  const selectNextPhoto = () => {
    setActivePhotoIndex((current) => (current + 1) % photos.length);
  };

  return createPortal(
    <div
      className="fixed inset-0 isolate flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-6"
      style={{ zIndex: 2147483646 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-white/50 bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={"Delivery details for " + orderLabel}
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-7 sm:py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-emerald-800">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Delivery complete
              </span>
              {hasReturned ? (
                <span className="rounded-full bg-slate-900 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-white">
                  Back at yard
                </span>
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <h2 className="min-w-0 truncate text-2xl font-black text-slate-950 sm:text-3xl">
                {orderLabel}
              </h2>
              {photos.length > 0 ? (
                <div className="flex items-center gap-1.5" aria-label="Delivery photos">
                  {photos.slice(0, 3).map((photo, index) => (
                    <button
                      key={photo.url}
                      type="button"
                      className="group h-11 w-12 shrink-0 overflow-hidden rounded-lg border-2 border-white bg-slate-200 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md sm:h-12 sm:w-14"
                      onClick={() => {
                        setActivePhotoIndex(index);
                        setIsPhotoViewerOpen(true);
                      }}
                      aria-label={"Open delivery photo " + (index + 1)}
                    >
                      <img
                        src={photo.url}
                        alt={photo.label || "Delivery photo"}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    </button>
                  ))}
                  {photos.length > 3 ? (
                    <button
                      type="button"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 text-xs font-black text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 sm:h-12 sm:w-12"
                      onClick={() => {
                        setActivePhotoIndex(3);
                        setIsPhotoViewerOpen(true);
                      }}
                      aria-label={
                        "View " + (photos.length - 3) + " more delivery photos"
                      }
                    >
                      +{photos.length - 3}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            <p className="mt-1 truncate text-sm font-bold text-slate-500 sm:text-base">
              {details.customer}
            </p>
          </div>
          <button
            type="button"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-slate-950"
            onClick={onClose}
            aria-label="Close delivery details"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          <section>
            <div className="mb-3 text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
              Trip timeline
            </div>
            <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
              <TimelineStep
                complete={hasDeparture}
                icon={LogOut}
                label="Left yard"
                value={
                  hasDeparture ? formatTimelineDate(departedAt) : "Not recorded"
                }
              />
              <ArrowRight
                className="h-5 w-5 shrink-0 self-center text-emerald-400"
                aria-hidden="true"
              />
              <TimelineStep
                complete={Boolean(details.completedAt)}
                icon={CheckCircle2}
                label="Delivered"
                value={formatTimelineDate(details.completedAt)}
              />
              <ArrowRight
                className="h-5 w-5 shrink-0 self-center text-emerald-400"
                aria-hidden="true"
              />
              <TimelineStep
                complete={hasReturned}
                icon={CornerDownLeft}
                label="Back at yard"
                value={
                  hasReturned ? formatTimelineDate(returnedAt) : "Not back yet"
                }
              />
            </div>
          </section>

          <section className="mt-6 grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
                  Delivery details
                </div>
                <div className="mt-3 space-y-3">
                  <div className="flex items-start gap-3">
                    <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-black uppercase tracking-[0.08em] text-slate-500">
                        Customer
                      </div>
                      <div className="mt-0.5 text-sm font-black text-slate-950">
                        {details.customer}
                      </div>
                    </div>
                  </div>
                  {details.address ? (
                    <div className="flex items-start gap-3">
                      <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-black uppercase tracking-[0.08em] text-slate-500">
                          Address
                        </div>
                        <div className="mt-0.5 text-sm font-bold leading-5 text-slate-950">
                          {details.address}
                        </div>
                      </div>
                    </div>
                  ) : null}
                  {details.driver ? (
                    <div className="flex items-start gap-3">
                      <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-black uppercase tracking-[0.08em] text-slate-500">
                          Driver
                        </div>
                        <div className="mt-0.5 text-sm font-black text-slate-950">
                          {details.driver}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
                    <Package className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    Delivered material
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-600">
                    {items.length} {items.length === 1 ? "item" : "items"}
                  </span>
                </div>
                <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                  {items.length > 0 ? (
                    items.map((item) => (
                      <div
                        key={item.id}
                        className="flex gap-3 rounded-xl bg-slate-50 px-3 py-2.5"
                      >
                        <span className="shrink-0 text-xs font-black text-emerald-700">
                          {item.quantity ? "Qty " + item.quantity : "—"}
                        </span>
                        <span className="text-xs font-bold leading-5 text-slate-700">
                          {item.description}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm font-bold text-slate-500">
                      {details.materialSummary}
                    </p>
                  )}
                </div>
              </div>
          </section>
        </div>
      </div>

      {isPhotoViewerOpen && activePhoto ? (
        <div
          className="absolute inset-0 z-20 flex flex-col bg-slate-950/95 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsPhotoViewerOpen(false);
            }
          }}
        >
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 text-white">
            <button
              type="button"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-black transition hover:bg-white/20"
              onClick={() => setIsPhotoViewerOpen(false)}
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              Back to details
            </button>
            <span className="text-sm font-black">
              {activePhotoIndex + 1} of {photos.length}
            </span>
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-full bg-white/10 transition hover:bg-white/20"
              onClick={() => setIsPhotoViewerOpen(false)}
              aria-label="Close photo viewer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative mx-auto mt-3 flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center">
            <img
              src={activePhoto.url}
              alt={activePhoto.label || "Delivery photo"}
              className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
            />
            {photos.length > 1 ? (
              <>
                <button
                  type="button"
                  className="absolute left-1 grid h-12 w-12 place-items-center rounded-full bg-white/95 text-slate-950 shadow-xl transition hover:scale-105 sm:left-4"
                  onClick={selectPreviousPhoto}
                  aria-label="Previous delivery photo"
                >
                  <ChevronLeft className="h-7 w-7" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="absolute right-1 grid h-12 w-12 place-items-center rounded-full bg-white/95 text-slate-950 shadow-xl transition hover:scale-105 sm:right-4"
                  onClick={selectNextPhoto}
                  aria-label="Next delivery photo"
                >
                  <ChevronRight className="h-7 w-7" aria-hidden="true" />
                </button>
              </>
            ) : null}
          </div>
          <p className="mt-3 text-center text-sm font-bold text-slate-300">
            {activePhoto.label}
          </p>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

export default function TruckDeliveryEvent({
  atYard = false,
  compact = false,
  departedAt = "",
  delivery,
  returnedAt = "",
  showAddress = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const details = getDeliveryActivityDetails(delivery);

  if (!details) return null;

  const departedTime = formatYardDepartureTime(departedAt);
  const completedTime = formatYardDepartureTime(details.completedAt);
  const returnedTime = formatYardDepartureTime(returnedAt);
  const departedTimestamp = new Date(departedAt || 0).getTime();
  const completedTimestamp = new Date(details.completedAt || 0).getTime();
  const returnedTimestamp = new Date(returnedAt || 0).getTime();
  const hasDeparture =
    Boolean(departedTime) &&
    Number.isFinite(departedTimestamp) &&
    Number.isFinite(completedTimestamp) &&
    departedTimestamp <= completedTimestamp;
  const hasReturned =
    atYard === true &&
    Boolean(returnedTime) &&
    Number.isFinite(completedTimestamp) &&
    Number.isFinite(returnedTimestamp) &&
    returnedTimestamp >= completedTimestamp;
  const orderLabel = details.orderNumber
    ? "Order #" + details.orderNumber
    : "Delivery";

  const openDetails = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsOpen(true);
  };

  const detailModal = isOpen ? (
    <DeliveryDetailModal
      departedAt={departedAt}
      details={details}
      delivery={delivery}
      hasDeparture={hasDeparture}
      hasReturned={hasReturned}
      onClose={() => setIsOpen(false)}
      returnedAt={returnedAt}
    />
  ) : null;

  if (compact) {
    return (
      <>
        <span
          className="mt-2 flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-emerald-200 bg-white/90 px-2.5 shadow-sm transition hover:border-emerald-400 hover:shadow-md"
          title={`Open ${orderLabel} delivery details and photos`}
          onClick={openDetails}
        >
          <CheckCircle2
            className="h-3.5 w-3.5 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <span className="shrink-0 text-[9px] font-black uppercase tracking-[0.07em] text-emerald-700">
            Delivered
          </span>
          <span className="min-w-0 flex-1 truncate text-[10px] font-black text-slate-950">
            {orderLabel} · {details.customer}
          </span>
          {completedTime ? (
            <span className="shrink-0 text-[9px] font-black text-emerald-700">
              {completedTime}
            </span>
          ) : null}
          {hasReturned ? (
            <CornerDownLeft
              className="h-3.5 w-3.5 shrink-0 text-emerald-600"
              aria-label={`Back at yard ${returnedTime}`}
            />
          ) : null}
        </span>

        {detailModal}
      </>
    );
  }

  return (
    <>
      <span
        className="mt-2.5 block cursor-pointer rounded-xl border border-emerald-200 bg-white/90 px-2.5 py-2 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md"
        title="Open delivery details and photos"
        onClick={openDetails}
      >
        <span className="flex min-w-0 items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1 text-[9px] font-black uppercase tracking-[0.08em] text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="truncate">Delivery complete</span>
          </span>
          {hasReturned ? (
            <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.05em] text-emerald-800">
              Back at yard
            </span>
          ) : null}
        </span>
        {hasDeparture || completedTime || hasReturned ? (
          <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[9px] font-black text-emerald-700">
            {hasDeparture ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <LogOut className="h-3 w-3" aria-hidden="true" />
                Left {departedTime}
              </span>
            ) : null}
            {hasDeparture && completedTime ? (
              <ArrowRight className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
            ) : null}
            {completedTime ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Delivered {completedTime}
              </span>
            ) : null}
            {completedTime && hasReturned ? (
              <ArrowRight className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
            ) : null}
            {hasReturned ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                Back {returnedTime}
              </span>
            ) : null}
          </span>
        ) : null}
        <span className="mt-1 block line-clamp-2 text-[11px] font-black leading-4 text-slate-950">
          {orderLabel} · {details.customer}
        </span>
        <span className="mt-0.5 block line-clamp-2 text-[10px] font-bold leading-4 text-slate-600">
          {details.materialSummary}
        </span>
        {showAddress && details.address ? (
          <span className="mt-1 flex items-start gap-1 text-[9px] font-semibold leading-4 text-slate-500">
            <MapPin className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2">{details.address}</span>
          </span>
        ) : null}
      </span>

      {detailModal}
    </>
  );
}
