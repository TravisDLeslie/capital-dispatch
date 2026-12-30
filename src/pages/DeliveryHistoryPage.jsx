import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudRain,
  Download,
  Images,
  Mail,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import EmptyState from "../components/EmptyState";
import MarkDeliveredModal from "../components/MarkDeliveredModal";
import PageContainer from "../components/PageContainer";
import cashAccounts from "../data/cashAccounts.json";
import chargeAccounts from "../data/chargeAccounts.json";
import { getDeliveryScopeSummary } from "../utils/deliveryScope";
import {
  getDeliveryPhotoEmailHistory,
  sendDeliveryPhotoEmail,
} from "../utils/deliveryPhotoEmail";
import { isDeliveryComplete } from "../utils/deliveryStatus";
import { downloadDeliveryPhoto } from "../utils/photoDownload";
import {
  compactDeliveryProofPhotoFields,
  getDeliveryPhotoUploadError,
  uploadDeliveryProofPhoto,
} from "../utils/photoStorage";
import { formatCustomerName } from "../utils/textFormatters";

const MAX_DELIVERY_PROOF_PHOTOS = 10;
const DELIVERY_PHOTO_MESSAGE_TEMPLATES = [
  {
    id: "proof",
    label: "Delivery proof",
    message: "Here are the photos from today’s delivery. Please let us know if you have any questions.",
  },
  {
    id: "completed",
    label: "Delivery complete",
    message: "Your delivery has been completed. Photos are included for your records.",
  },
  {
    id: "thank-you",
    label: "Thank you",
    message: "Thank you for working with Capital Lumber. Here are the photos from today’s delivery.",
  },
];
const DELIVERY_PHOTO_DUPLICATE_WINDOW_MS = 3 * 60 * 1000;

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function normalizeNumber(value) {
  return String(value || "").replace(/\D/g, "");
}

function normalizeAccountName(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, "");
}

function getContractorName(delivery) {
  return String(
    delivery?.businessName || delivery?.customerName || "",
  ).trim();
}

function formatEmailPhotoHistoryTime(value) {
  const date = new Date(Number(value));

  if (Number.isNaN(date.getTime())) {
    return "Recently";
  }

  const elapsedMs = Math.max(0, Date.now() - date.getTime());

  if (elapsedMs < 60 * 1000) {
    return "Just now";
  }

  if (elapsedMs < 60 * 60 * 1000) {
    return `${Math.floor(elapsedMs / (60 * 1000))}m ago`;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getDeliveryClientEmailOptions(delivery, customers = []) {
  const emails = [
    delivery?.contactEmail,
    delivery?.customerEmail,
    delivery?.email,
    delivery?.contact?.email,
  ];
  const contractorName = normalizeAccountName(getContractorName(delivery));
  const deliveryAccountNumber = normalizeText(getAccountNumber(delivery));
  const customer = (customers || []).find(
    (candidate) => {
      const candidateName = normalizeAccountName(
        candidate?.companyName || candidate?.name,
      );
      const candidateAccountNumber = normalizeText(candidate?.accountNumber);

      return (
        (contractorName && candidateName === contractorName) ||
        (deliveryAccountNumber && candidateAccountNumber === deliveryAccountNumber)
      );
    },
  );

  if (customer) {
    emails.push(customer.email);
    (customer.contacts || []).forEach((contact) => {
      emails.push(contact?.email);
    });
  }

  const seen = new Set();
  return emails.reduce((options, value) => {
    const email = String(value || "").trim();
    const key = email.toLowerCase();

    if (email && /^\S+@\S+\.\S+$/.test(email) && !seen.has(key)) {
      seen.add(key);
      options.push(email);
    }

    return options;
  }, []);
}

function getAccountNumber(delivery) {
  return String(
    delivery?.accountNumber ||
      delivery?.customerAccountNumber ||
      delivery?.accountJobNumber ||
      "",
  ).trim();
}

function getResolvedAccountNumber(delivery, accountNumberByContractor) {
  const contractorName = getContractorName(delivery);

  return String(
    getAccountNumber(delivery) ||
      accountNumberByContractor.get(normalizeAccountName(contractorName)) ||
      "",
  ).trim();
}

function getContractorIdentity(delivery, accountNumberByContractor) {
  const accountNumber = getResolvedAccountNumber(
    delivery,
    accountNumberByContractor,
  );

  if (accountNumber) {
    return `account:${normalizeText(accountNumber)}`;
  }

  const contractorName = getContractorName(delivery);
  return contractorName
    ? `name:${normalizeAccountName(contractorName)}`
    : "";
}

function deliveryMatchesContractorFilter(
  delivery,
  contractorFilter,
  accountNumberByContractor,
) {
  if (!contractorFilter) {
    return true;
  }

  const contractorIdentity = getContractorIdentity(
    delivery,
    accountNumberByContractor,
  );

  if (
    contractorFilter.startsWith("account:") ||
    contractorFilter.startsWith("name:")
  ) {
    return contractorIdentity === contractorFilter;
  }

  // Keep an already-selected contractor working during a hot reload.
  return (
    normalizeText(getContractorName(delivery)) ===
    normalizeText(contractorFilter)
  );
}

function getJobNumber(delivery) {
  return String(delivery?.jobNumber || delivery?.job || "").trim();
}

function compareNatural(firstValue, secondValue) {
  return firstValue.localeCompare(secondValue, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function getDateValue(value) {
  if (!value) {
    return null;
  }

  if (typeof value?.toDate === "function") {
    return value.toDate();
  }

  if (Number.isFinite(Number(value?.seconds))) {
    return new Date(Number(value.seconds) * 1000);
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getDateKey(value) {
  const date = getDateValue(value);

  if (!date) {
    return "";
  }

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getCompletedDateKey(delivery) {
  return getDateKey(
    delivery?.deliveredAt || delivery?.deliveryDate || delivery?.updatedAt,
  );
}

function getCalendarMonthDays(monthDate) {
  const monthStart = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const gridStart = new Date(monthStart);
  gridStart.setDate(monthStart.getDate() - monthStart.getDay());

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);

    return {
      date,
      dateKey: getDateKey(date),
      isCurrentMonth: date.getMonth() === monthDate.getMonth(),
    };
  });
}

function getCalendarMonthLabel(monthDate) {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(monthDate);
}

function formatDayHeading(dateKey) {
  if (!dateKey || dateKey === "all") {
    return "All completed deliveries";
  }

  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${dateKey}T12:00:00`));
}

function formatCompletedAt(value) {
  if (!value) {
    return "No completed time";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(getDateValue(value));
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

function getDeliveryDriverLabel(delivery) {
  const assignmentDrivers = Array.isArray(delivery?.dispatchAssignments)
    ? delivery.dispatchAssignments.map((assignment) => assignment?.driver)
    : [];
  const savedDrivers = Array.isArray(delivery?.drivers)
    ? delivery.drivers
    : [];
  const driverNames = [
    delivery?.driver,
    delivery?.assignedDriverName,
    delivery?.driverName,
    ...savedDrivers,
    ...assignmentDrivers,
  ]
    .map((driverName) => String(driverName || "").trim())
    .filter(Boolean);

  return [...new Set(driverNames)].join(", ") || "Driver not recorded";
}

function getAdjacentPhotoState(currentPhoto, offset) {
  if (!currentPhoto) {
    return currentPhoto;
  }

  const gallery = Array.isArray(currentPhoto.gallery)
    ? currentPhoto.gallery.filter((photo) => photo?.dataUrl)
    : [];

  if (gallery.length < 2) {
    return currentPhoto;
  }

  const currentIndex = Number.isInteger(currentPhoto.galleryIndex)
    ? currentPhoto.galleryIndex
    : 0;
  const nextIndex = (currentIndex + offset + gallery.length) % gallery.length;
  const nextPhoto = gallery[nextIndex];
  const galleryLabel = currentPhoto.galleryLabel || "Delivery photo";

  return {
    ...currentPhoto,
    ...nextPhoto,
    gallery,
    galleryIndex: nextIndex,
    galleryLabel,
    label: `${galleryLabel} ${nextIndex + 1}`,
  };
}

function PhotoPreview({
  photo,
  photos,
  photoIndex = 0,
  label,
  isHardware = false,
  isTarp = false,
  onView,
  deliveryId,
  photoField,
  photosField,
}) {
  if (!photo?.dataUrl) {
    return null;
  }

  const handleView = () =>
    onView?.({
      ...photo,
      label,
      deliveryId,
      photoField,
      photosField,
      gallery: photos,
      galleryIndex: photoIndex,
      galleryLabel: label.replace(/\s+\d+$/, ""),
    });

  return (
    <div
      className={`overflow-hidden rounded-2xl border bg-white transition ${
        isHardware
          ? "border-red-200 hover:bg-red-50"
          : isTarp
            ? "border-blue-200 hover:bg-blue-50"
            : "border-slate-200 hover:bg-slate-50"
      }`}
    >
      <button type="button" onClick={handleView} className="block w-full text-left">
        <img
          src={photo.previewUrl || photo.dataUrl}
          alt={label}
          className="h-48 w-full bg-slate-100 object-contain sm:h-64"
        />
      </button>

      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={handleView}
          className={`flex items-center gap-2 text-sm font-black ${
            isHardware
              ? "text-[#FC2C38]"
              : isTarp
                ? "text-blue-700"
                : "text-slate-700"
          }`}
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          View {label}
        </button>
        <button
          type="button"
          onClick={() => void downloadDeliveryPhoto(photo, label)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-black text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
          aria-label={`Download ${label}`}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download
        </button>
      </div>
    </div>
  );
}

function getPhotoList(delivery, photoField, photosField) {
  const photos = Array.isArray(delivery?.[photosField])
    ? delivery[photosField].filter((photo) => photo?.dataUrl)
    : [];
  const legacyPhoto = delivery?.[photoField]?.dataUrl
    ? delivery[photoField]
    : null;

  if (!legacyPhoto) {
    return photos;
  }

  if (photos.some((photo) => photo.dataUrl === legacyPhoto.dataUrl)) {
    return photos;
  }

  return [legacyPhoto, ...photos];
}

function getHistoryGroupKey(delivery) {
  const groupId = String(delivery?.deliveryCalendarGroupId || "").trim();

  return groupId ? `group:${groupId}` : `delivery:${delivery?.id || ""}`;
}

function getSharedHistoryPhotos(groupDeliveries, photoField, photosField) {
  return groupDeliveries
    .map((delivery) => getPhotoList(delivery, photoField, photosField))
    .sort((firstPhotos, secondPhotos) => secondPhotos.length - firstPhotos.length)[0] || [];
}

function groupCompletedDeliveryHistory(deliveries) {
  const groups = new Map();

  deliveries.forEach((delivery) => {
    const key = getHistoryGroupKey(delivery);
    const currentGroup = groups.get(key) || [];
    currentGroup.push(delivery);
    groups.set(key, currentGroup);
  });

  return Array.from(groups.values()).map((groupDeliveries) => {
    if (groupDeliveries.length < 2) {
      return groupDeliveries[0];
    }

    const representative = groupDeliveries[0];
    const deliveryPhotos = getSharedHistoryPhotos(groupDeliveries, "deliveryPhoto", "deliveryPhotos");
    const hardwarePhotos = getSharedHistoryPhotos(groupDeliveries, "hardwarePhoto", "hardwarePhotos");
    const tarpPhotos = getSharedHistoryPhotos(groupDeliveries, "tarpPhoto", "tarpPhotos");

    return {
      ...representative,
      _historyGroupDeliveries: groupDeliveries,
      _isHistoryGroup: true,
      hasHardware: groupDeliveries.some((delivery) => Boolean(delivery.hasHardware)),
      needsTarp: groupDeliveries.some((delivery) => Boolean(delivery.needsTarp)),
      deliveryPhotos,
      deliveryPhoto: deliveryPhotos[0] || null,
      hardwarePhotos,
      hardwarePhoto: hardwarePhotos[0] || null,
      tarpPhotos,
      tarpPhoto: tarpPhotos[0] || null,
    };
  });
}

function CompletedPhotoUpload({
  title,
  detail,
  isHardware = false,
  isTarp = false,
  isUpdating = false,
  disabled = false,
  onTakePhoto,
  onUploadPhotos,
}) {
  const toneClasses = isHardware
    ? "border-red-200 bg-red-50"
    : isTarp
      ? "border-sky-200 bg-sky-50"
      : "border-blue-200 bg-blue-50";
  const iconClasses = isHardware
    ? "text-[#FC2C38]"
    : isTarp
      ? "text-sky-700"
      : "text-blue-700";

  return (
    <section className={`rounded-2xl border p-4 ${toneClasses}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm">
          {isTarp ? (
            <CloudRain className={`h-5 w-5 ${iconClasses}`} aria-hidden="true" />
          ) : (
            <Camera className={`h-5 w-5 ${iconClasses}`} aria-hidden="true" />
          )}
        </span>
        <div>
          <p className="text-sm font-black text-slate-950">{title}</p>
          <p className="mt-1 text-xs font-bold leading-5 text-slate-600">
            {detail}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-950 px-3 text-sm font-black text-white transition hover:bg-slate-800 has-[:disabled]:cursor-wait has-[:disabled]:opacity-60">
          <Camera className="h-4 w-4" aria-hidden="true" />
          {isUpdating ? "Saving..." : "Take Photo"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={isUpdating || disabled}
            onChange={(event) => {
              const file = event.target.files?.[0];
              onTakePhoto?.(file);
              event.target.value = "";
            }}
            className="sr-only"
          />
        </label>

        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-black text-slate-700 transition hover:bg-slate-50 has-[:disabled]:cursor-wait has-[:disabled]:opacity-60">
          <Images className="h-4 w-4" aria-hidden="true" />
          Upload Photos
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={isUpdating || disabled}
            onChange={(event) => {
              onUploadPhotos?.(Array.from(event.target.files || []));
              event.target.value = "";
            }}
            className="sr-only"
          />
        </label>
      </div>
    </section>
  );
}

function PhotoPreviewGrid({
  photos,
  label,
  isHardware = false,
  isTarp = false,
  onView,
  deliveryId,
  photoField,
  photosField,
}) {
  if (!photos.length) {
    return null;
  }

  return (
    <section
      className={`sm:col-span-2 rounded-2xl border p-4 ${
        isHardware
          ? "border-red-200 bg-red-50/60"
          : isTarp
            ? "border-sky-200 bg-sky-50/60"
            : "border-slate-200 bg-slate-50"
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <p
          className={`flex items-center gap-2 text-sm font-black ${
            isHardware
              ? "text-[#FC2C38]"
              : isTarp
                ? "text-sky-700"
                : "text-slate-900"
          }`}
        >
          {isHardware ? (
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          ) : isTarp ? (
            <CloudRain className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Images className="h-4 w-4" aria-hidden="true" />
          )}
          {isHardware
            ? "Hardware photos"
            : isTarp
              ? "Tarp photos"
              : "Delivery photos"}
        </p>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-slate-600 shadow-sm ring-1 ring-slate-200">
          {photos.length} {photos.length === 1 ? "photo" : "photos"}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {photos.map((photo, photoIndex) => (
          <PhotoPreview
            key={`${label}-${photo.dataUrl}-${photoIndex}`}
            photo={photo}
            photos={photos}
            photoIndex={photoIndex}
            label={`${label} ${photoIndex + 1}`}
            isHardware={isHardware}
            isTarp={isTarp}
            onView={onView}
            deliveryId={deliveryId}
            photoField={photoField}
            photosField={photosField}
          />
        ))}
      </div>
    </section>
  );
}

function CompactPhotoGroup({
  photos,
  title,
  isHardware = false,
  isTarp = false,
  deliveryId,
  photoField,
  photosField,
  onView,
}) {
  if (!photos.length) {
    return null;
  }

  const label = isHardware
    ? "Hardware photo"
    : isTarp
      ? "Tarp photo"
      : "Delivery photo";

  return (
    <div
      className={`flex min-w-0 flex-col gap-3 rounded-2xl border p-3 sm:flex-row sm:items-center ${
        isHardware
          ? "border-red-100 bg-red-50/70"
          : isTarp
            ? "border-sky-100 bg-sky-50/70"
            : "border-slate-200 bg-slate-50"
      }`}
    >
      <div
        className={`flex min-w-36 items-center gap-2 text-xs font-black uppercase tracking-[0.12em] ${
          isHardware
            ? "text-[#FC2C38]"
            : isTarp
              ? "text-sky-700"
              : "text-slate-600"
        }`}
      >
        {isHardware ? (
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        ) : isTarp ? (
          <CloudRain className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Images className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{title}</span>
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200">
          {photos.length}
        </span>
      </div>

      <div className="flex min-w-0 items-center gap-2">
        {photos.slice(0, 2).map((photo, photoIndex) => (
          <button
            key={`${deliveryId}-${photosField}-preview-${photo.dataUrl}-${photoIndex}`}
            type="button"
            onClick={() =>
              onView?.({
                ...photo,
                label: `${label} ${photoIndex + 1}`,
                deliveryId,
                photoField,
                photosField,
                gallery: photos,
                galleryIndex: photoIndex,
                galleryLabel: label,
              })
            }
            className={`group relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-offset-2 ${
              isHardware
                ? "border-red-200 hover:border-[#FC2C38] focus:ring-[#FC2C38]"
                : isTarp
                  ? "border-sky-200 hover:border-sky-600 focus:ring-sky-600"
                  : "border-slate-200 hover:border-blue-500 focus:ring-blue-500"
            }`}
            aria-label={`Open ${label.toLowerCase()} ${photoIndex + 1} of ${photos.length}`}
          >
            <img
              src={photo.previewUrl || photo.dataUrl}
              alt={`${label} ${photoIndex + 1}`}
              className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
            />
            {photoIndex === 1 && photos.length > 2 ? (
              <span className="absolute inset-0 flex items-center justify-center bg-slate-950/65 text-xs font-black text-white">
                +{photos.length - 2} more
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function DeliveryHistoryPage({
  deliveries,
  customers,
  onPageChange,
  onUpdateDelivery,
  onUpdateDeliveredAt,
  onRestoreDelivery,
  onDeleteDelivery,
  isSuperAdmin = false,
}) {
  const [searchValue, setSearchValue] = useState("");
  const [contractorFilter, setContractorFilter] = useState("");
  const [jobFilter, setJobFilter] = useState("");
  const [openDeliveryKeys, setOpenDeliveryKeys] = useState({});
  const [viewingPhoto, setViewingPhoto] = useState(null);
  const [updatingPhotoKey, setUpdatingPhotoKey] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [emailPhotosDeliveryIds, setEmailPhotosDeliveryIds] = useState([]);
  const [emailPhotosOptions, setEmailPhotosOptions] = useState([]);
  const [emailPhotosAddress, setEmailPhotosAddress] = useState("");
  const [emailPhotosMessage, setEmailPhotosMessage] = useState("");
  const [emailPhotosTemplateId, setEmailPhotosTemplateId] = useState("proof");
  const [emailPhotosHistory, setEmailPhotosHistory] = useState([]);
  const [emailPhotosHistoryError, setEmailPhotosHistoryError] = useState("");
  const [isLoadingEmailPhotosHistory, setIsLoadingEmailPhotosHistory] = useState(false);
  const [emailPhotosSuccess, setEmailPhotosSuccess] = useState("");
  const [emailPhotosClock, setEmailPhotosClock] = useState(() => Date.now());
  const [emailPhotosError, setEmailPhotosError] = useState("");
  const [isEmailingPhotos, setIsEmailingPhotos] = useState(false);
  const [editingDeliveryDate, setEditingDeliveryDate] = useState(null);
  const [updatingDeliveredAt, setUpdatingDeliveredAt] = useState(false);
  const [deliveryToRestore, setDeliveryToRestore] = useState(null);
  const [restoringDeliveryId, setRestoringDeliveryId] = useState("");
  const [restoreError, setRestoreError] = useState("");
  const [deletingDeliveryId, setDeletingDeliveryId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const resultsRef = useRef(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });

  useEffect(() => {
    if (!emailPhotosDeliveryIds.length) {
      return undefined;
    }

    const timer = window.setInterval(() => setEmailPhotosClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [emailPhotosDeliveryIds.length]);

  const completedDeliveries = useMemo(
    () =>
      deliveries
        .filter((delivery) => isDeliveryComplete(delivery))
        .sort(
          (firstDelivery, secondDelivery) =>
            new Date(
              secondDelivery.deliveredAt || secondDelivery.updatedAt,
            ) -
            new Date(
              firstDelivery.deliveredAt || firstDelivery.updatedAt,
            ),
        ),
    [deliveries],
  );

  const accountNumberByContractor = useMemo(() => {
    const accountLookup = new Map();
    const accountRecords = [
      ...(customers || []).map((customer) => ({
        name: customer.companyName || customer.name,
        accountNumber: customer.accountNumber,
      })),
      ...chargeAccounts.map((account) => ({
        name: account.name,
        accountNumber: account.accountJobNumber,
      })),
      ...cashAccounts.map((account) => ({
        name: account.name,
        accountNumber: account.accountJobNumber,
      })),
    ];

    accountRecords.forEach((account) => {
      const accountName = normalizeAccountName(account.name);
      const accountNumber = String(account.accountNumber || "").trim();

      if (accountName && accountNumber && !accountLookup.has(accountName)) {
        accountLookup.set(accountName, accountNumber);
      }
    });

    return accountLookup;
  }, [customers]);

  const contractorOptions = useMemo(() => {
    const contractorsByIdentity = new Map();

    completedDeliveries.forEach((delivery) => {
      const name = getContractorName(delivery);

      if (!name) {
        return;
      }

      const identity = getContractorIdentity(
        delivery,
        accountNumberByContractor,
      );
      const accountNumber = getResolvedAccountNumber(
        delivery,
        accountNumberByContractor,
      );
      const existingContractor = contractorsByIdentity.get(identity) || {
        identity,
        accountNumber,
        names: new Map(),
      };

      existingContractor.names.set(
        name,
        (existingContractor.names.get(name) || 0) + 1,
      );
      contractorsByIdentity.set(identity, existingContractor);
    });

    return Array.from(contractorsByIdentity.values())
      .map((contractor) => {
        const name = Array.from(contractor.names.entries()).sort(
          ([firstName, firstCount], [secondName, secondCount]) =>
            secondCount - firstCount || compareNatural(firstName, secondName),
        )[0][0];

        return {
          identity: contractor.identity,
          name,
          accountNumber: contractor.accountNumber,
        };
      })
      .sort((first, second) => compareNatural(first.name, second.name));
  }, [accountNumberByContractor, completedDeliveries]);

  const jobOptions = useMemo(
    () =>
      Array.from(
        new Set(
          completedDeliveries
            .filter((delivery) =>
              deliveryMatchesContractorFilter(
                delivery,
                contractorFilter,
                accountNumberByContractor,
              ),
            )
            .map(getJobNumber)
            .filter(Boolean),
        ),
      ).sort(compareNatural),
    [accountNumberByContractor, completedDeliveries, contractorFilter],
  );

  const scopedCompletedDeliveries = useMemo(
    () =>
      completedDeliveries.filter((delivery) => {
        const contractorMatches = deliveryMatchesContractorFilter(
          delivery,
          contractorFilter,
          accountNumberByContractor,
        );
        const jobMatches =
          !jobFilter ||
          normalizeText(getJobNumber(delivery)) === normalizeText(jobFilter);

        return contractorMatches && jobMatches;
      }),
    [
      accountNumberByContractor,
      completedDeliveries,
      contractorFilter,
      jobFilter,
    ],
  );

  const completedDeliveriesByDate = useMemo(() => {
    const groupedDeliveries = new Map();

    scopedCompletedDeliveries.forEach((delivery) => {
      const dateKey = getCompletedDateKey(delivery);

      if (!dateKey) {
        return;
      }

      groupedDeliveries.set(dateKey, [
        ...(groupedDeliveries.get(dateKey) || []),
        delivery,
      ]);
    });

    return groupedDeliveries;
  }, [scopedCompletedDeliveries]);

  const latestCompletedDateKey = getCompletedDateKey(completedDeliveries[0]);
  const calendarDays = useMemo(
    () => getCalendarMonthDays(calendarMonth),
    [calendarMonth],
  );
  const displayedMonthCount = useMemo(
    () =>
      scopedCompletedDeliveries.filter((delivery) => {
        const date = getDateValue(
          delivery.deliveredAt || delivery.deliveryDate || delivery.updatedAt,
        );

        return (
          date &&
          date.getFullYear() === calendarMonth.getFullYear() &&
          date.getMonth() === calendarMonth.getMonth()
        );
      }).length,
    [calendarMonth, scopedCompletedDeliveries],
  );

  useEffect(() => {
    if (selectedDate || !latestCompletedDateKey) {
      return;
    }

    const latestCompletedDate = new Date(`${latestCompletedDateKey}T12:00:00`);
    setSelectedDate(latestCompletedDateKey);
    setCalendarMonth(
      new Date(
        latestCompletedDate.getFullYear(),
        latestCompletedDate.getMonth(),
        1,
      ),
    );
  }, [latestCompletedDateKey, selectedDate]);

  useEffect(() => {
    if (!viewingPhoto?.dataUrl) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;

    function handlePhotoKeyDown(event) {
      if (event.key === "Escape") {
        setViewingPhoto(null);
      } else if (event.key === "ArrowLeft") {
        setViewingPhoto((currentPhoto) =>
          getAdjacentPhotoState(currentPhoto, -1),
        );
      } else if (event.key === "ArrowRight") {
        setViewingPhoto((currentPhoto) =>
          getAdjacentPhotoState(currentPhoto, 1),
        );
      }
    }

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handlePhotoKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handlePhotoKeyDown);
    };
  }, [viewingPhoto?.dataUrl]);

  const matchingDeliveries = useMemo(() => {
    const textSearch = normalizeText(searchValue);
    const numberSearch = normalizeNumber(searchValue);

    const deliveriesToFilter = textSearch
      ? scopedCompletedDeliveries
      : selectedDate && selectedDate !== "all"
        ? completedDeliveriesByDate.get(selectedDate) || []
        : scopedCompletedDeliveries;

    if (!textSearch) {
      return deliveriesToFilter;
    }

    return deliveriesToFilter.filter((delivery) => {
      const orderMatches =
        numberSearch.length > 0 &&
        normalizeNumber(delivery.orderNumber).includes(numberSearch);
      const contractorMatches = normalizeText(
        `${delivery.businessName || ""} ${delivery.customerName || ""}`,
      ).includes(textSearch);
      const jobMatches = normalizeText(getJobNumber(delivery)).includes(
        textSearch,
      );
      const addressMatches = normalizeText(delivery.address).includes(
        textSearch,
      );
      const scopeMatches = normalizeText(
        `${delivery.deliveryScope || ""} ${delivery.deliveryScopeNotes || ""}`,
      ).includes(textSearch);

      return (
        orderMatches ||
        contractorMatches ||
        jobMatches ||
        addressMatches ||
        scopeMatches
      );
    });
  }, [
    completedDeliveriesByDate,
    scopedCompletedDeliveries,
    searchValue,
    selectedDate,
  ]);

  const historyEntries = useMemo(
    () => groupCompletedDeliveryHistory(matchingDeliveries),
    [matchingDeliveries],
  );

  const hasHistory = completedDeliveries.length > 0;
  const hasSearch = searchValue.trim().length > 0;
  const hasScopedFilters = Boolean(contractorFilter || jobFilter);
  const hasSearchOrFilters = hasSearch || hasScopedFilters;
  const selectedContractor = contractorOptions.find(
    (contractor) => contractor.identity === contractorFilter,
  );
  const selectedContractorLabel = selectedContractor
    ? `${selectedContractor.name}${
        selectedContractor.accountNumber
          ? ` · Account # ${selectedContractor.accountNumber}`
          : ""
      }`
    : contractorFilter;
  const filterSummary = [
    selectedContractorLabel,
    jobFilter ? `Job # ${jobFilter}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const viewingGalleryCount = Array.isArray(viewingPhoto?.gallery)
    ? viewingPhoto.gallery.filter((photo) => photo?.dataUrl).length
    : viewingPhoto?.dataUrl
      ? 1
      : 0;

  function openEmailPhotos(delivery, historyGroupDeliveries = [delivery]) {
    const deliveryIds = historyGroupDeliveries
      .map((groupDelivery) => groupDelivery.id)
      .filter(Boolean);
    const emailOptions = historyGroupDeliveries.reduce(
      (options, groupDelivery) => [
        ...options,
        ...getDeliveryClientEmailOptions(groupDelivery, customers),
      ],
      [],
    ).filter((email, index, options) =>
      options.findIndex((candidate) => candidate.toLowerCase() === email.toLowerCase()) === index,
    );

    setEmailPhotosDeliveryIds(deliveryIds);
    setEmailPhotosOptions(emailOptions);
    setEmailPhotosAddress(emailOptions[0] || "");
    setEmailPhotosTemplateId("proof");
    setEmailPhotosMessage(DELIVERY_PHOTO_MESSAGE_TEMPLATES[0].message);
    setEmailPhotosHistory([]);
    setEmailPhotosHistoryError("");
    setEmailPhotosSuccess("");
    setEmailPhotosError("");
    setIsLoadingEmailPhotosHistory(true);

    getDeliveryPhotoEmailHistory(deliveryIds)
      .then((history) => setEmailPhotosHistory(history))
      .catch((error) =>
        setEmailPhotosHistoryError(
          error?.message || "Send history could not be loaded.",
        ),
      )
      .finally(() => setIsLoadingEmailPhotosHistory(false));
  }

  const emailPhotosRecentSend = useMemo(() => {
    const normalizedAddress = normalizeText(emailPhotosAddress);
    const selectedIds = [...emailPhotosDeliveryIds].sort().join("|");

    if (!normalizedAddress || !selectedIds) {
      return null;
    }

    return (
      emailPhotosHistory.find((historyEntry) => {
        const historyIds = Array.isArray(historyEntry.deliveryIds)
          ? [...historyEntry.deliveryIds].sort().join("|")
          : "";
        const sentAtMs = Number(historyEntry.sentAtMs) || 0;

        return (
          normalizeText(historyEntry.toEmail) === normalizedAddress &&
          historyIds === selectedIds &&
          emailPhotosClock - sentAtMs < DELIVERY_PHOTO_DUPLICATE_WINDOW_MS
        );
      }) || null
    );
  }, [emailPhotosAddress, emailPhotosClock, emailPhotosDeliveryIds, emailPhotosHistory]);

  async function submitEmailPhotos(event) {
    event.preventDefault();
    const address = emailPhotosAddress.trim();

    if (!address || !/^\S+@\S+\.\S+$/.test(address)) {
      setEmailPhotosError("Enter a valid email address.");
      return;
    }
    if (!emailPhotosDeliveryIds.length) {
      setEmailPhotosError("Choose a delivery before sending photos.");
      return;
    }

    setIsEmailingPhotos(true);
    setEmailPhotosError("");

    try {
      const result = await sendDeliveryPhotoEmail({
        deliveryIds: emailPhotosDeliveryIds,
        toEmail: address,
        message: emailPhotosMessage,
      });
      const sentAtMs = result?.sentAtMs || Date.now();
      setEmailPhotosHistory((currentHistory) => [
        {
          id: `local-${sentAtMs}`,
          toEmail: address,
          deliveryIds: emailPhotosDeliveryIds,
          deliveryCount: emailPhotosDeliveryIds.length,
          photoCount: result?.photoCount || 0,
          sentAtMs,
          requestedByName: "You",
        },
        ...currentHistory,
      ]);
      setEmailPhotosSuccess(
        `Sent ${result?.photoCount || 0} photo link${result?.photoCount === 1 ? "" : "s"} to ${address}.`,
      );
    } catch (error) {
      setEmailPhotosError(error?.message || "The delivery photo email could not be sent.");
    } finally {
      setIsEmailingPhotos(false);
    }
  }

  function toggleDelivery(deliveryId) {
    setOpenDeliveryKeys((currentOpenDeliveryKeys) => ({
      ...currentOpenDeliveryKeys,
      [deliveryId]: !currentOpenDeliveryKeys[deliveryId],
    }));
  }

  function changeCalendarMonth(offset) {
    setCalendarMonth(
      (currentMonth) =>
        new Date(
          currentMonth.getFullYear(),
          currentMonth.getMonth() + offset,
          1,
        ),
    );
  }

  function chooseCalendarDay(day) {
    setSelectedDate(day.dateKey);
    setSearchValue("");

    if (!day.isCurrentMonth) {
      setCalendarMonth(
        new Date(day.date.getFullYear(), day.date.getMonth(), 1),
      );
    }

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    });
  }

  async function handleDeletePhoto() {
    if (!isSuperAdmin || !viewingPhoto?.deliveryId || !viewingPhoto?.dataUrl) {
      return;
    }

    const delivery = deliveries.find(
      (currentDelivery) => currentDelivery.id === viewingPhoto.deliveryId,
    );

    if (!delivery || !onUpdateDelivery) {
      return;
    }

    const photosField = viewingPhoto.photosField;
    const photoField = viewingPhoto.photoField;
    const nextPhotos = Array.isArray(delivery[photosField])
      ? delivery[photosField].filter(
          (photo) => photo?.dataUrl && photo.dataUrl !== viewingPhoto.dataUrl,
        )
      : [];
    const nextUpdates = {
      [photosField]: nextPhotos,
      updatedAt: new Date().toISOString(),
    };

    if (delivery[photoField]?.dataUrl === viewingPhoto.dataUrl) {
      nextUpdates[photoField] = nextPhotos[0] || null;
    }

    await onUpdateDelivery(delivery.id, nextUpdates);
    setViewingPhoto(null);
  }

  async function handleCompletedDeliveryPhotos(
    delivery,
    files,
    photoField,
    photosField,
  ) {
    const selectedFiles = Array.from(files || []).filter(Boolean);

    if (!delivery?.id || !onUpdateDelivery || selectedFiles.length === 0) {
      return;
    }

    const savedDeliveryPhotos = getPhotoList(
      delivery,
      "deliveryPhoto",
      "deliveryPhotos",
    );
    const savedHardwarePhotos = getPhotoList(
      delivery,
      "hardwarePhoto",
      "hardwarePhotos",
    );
    const savedTarpPhotos = getPhotoList(
      delivery,
      "tarpPhoto",
      "tarpPhotos",
    );
    const remainingPhotoSlots = Math.max(
      0,
      MAX_DELIVERY_PROOF_PHOTOS -
        savedDeliveryPhotos.length -
        savedHardwarePhotos.length -
        savedTarpPhotos.length,
    );

    if (remainingPhotoSlots === 0) {
      setPhotoError(
        `This delivery already has the maximum of ${MAX_DELIVERY_PROOF_PHOTOS} proof photos.`,
      );
      return;
    }

    const filesToSave = selectedFiles.slice(0, remainingPhotoSlots);
    const skippedPhotoCount = selectedFiles.length - filesToSave.length;

    const updateKey = `${delivery.id}:${photosField}`;
    setPhotoError("");
    setUpdatingPhotoKey(updateKey);

    try {
      const category =
        photosField === "hardwarePhotos"
          ? "hardware"
          : photosField === "tarpPhotos"
            ? "tarp"
            : "material";
      const compactedPhotoFields = compactDeliveryProofPhotoFields(delivery);
      let nextPhotos = [...compactedPhotoFields[photosField]];
      let savedPhotoCount = 0;
      let failedPhotoCount = 0;
      let firstPhotoError = null;

      for (const file of filesToSave) {
        try {
          const photo = await uploadDeliveryProofPhoto({
            deliveryId: delivery.id,
            category,
            file,
          });
          const candidatePhotos = [...nextPhotos, photo];

          await onUpdateDelivery(delivery.id, {
            ...compactedPhotoFields,
            [photoField]: photo,
            [photosField]: candidatePhotos,
            updatedAt: new Date().toISOString(),
          });

          nextPhotos = candidatePhotos;
          savedPhotoCount += 1;
        } catch (uploadError) {
          console.error("Unable to add completed delivery photo:", uploadError);
          firstPhotoError ||= uploadError;
          failedPhotoCount += 1;
        }
      }

      if (failedPhotoCount > 0) {
        setPhotoError(
          savedPhotoCount > 0
            ? `Saved ${savedPhotoCount} photo${savedPhotoCount === 1 ? "" : "s"}, but ${failedPhotoCount} could not be saved. Retry only the missing photo${failedPhotoCount === 1 ? "" : "s"}.`
            : getDeliveryPhotoUploadError(firstPhotoError),
        );
      } else if (skippedPhotoCount > 0) {
        setPhotoError(
          `Saved ${savedPhotoCount} photo${savedPhotoCount === 1 ? "" : "s"}. A delivery can have up to ${MAX_DELIVERY_PROOF_PHOTOS} proof photos total.`,
        );
      }
    } catch (uploadError) {
      console.error("Unable to add completed delivery photos:", uploadError);
      setPhotoError(getDeliveryPhotoUploadError(uploadError));
    } finally {
      setUpdatingPhotoKey("");
    }
  }

  async function handleUpdateDeliveredAt(deliveredAt) {
    if (!editingDeliveryDate?.id || !onUpdateDeliveredAt) {
      return;
    }

    setUpdatingDeliveredAt(true);

    try {
      const didUpdate = await onUpdateDeliveredAt(
        editingDeliveryDate.id,
        deliveredAt,
      );

      if (didUpdate !== false) {
        const correctedDateKey = getDateKey(deliveredAt);

        if (correctedDateKey) {
          const correctedDate = new Date(`${correctedDateKey}T12:00:00`);
          setSelectedDate(correctedDateKey);
          setCalendarMonth(
            new Date(
              correctedDate.getFullYear(),
              correctedDate.getMonth(),
              1,
            ),
          );
          setSearchValue("");
          setOpenDeliveryKeys((currentOpenDeliveryKeys) => ({
            ...currentOpenDeliveryKeys,
            [editingDeliveryDate.id]: true,
          }));
        }

        setEditingDeliveryDate(null);
      }
    } finally {
      setUpdatingDeliveredAt(false);
    }
  }

  async function handleDeleteCompletedDelivery(delivery) {
    if (!delivery?.id || !onDeleteDelivery || deletingDeliveryId) {
      return;
    }

    const orderLabel = delivery.orderNumber
      ? `order ${delivery.orderNumber}`
      : "this completed delivery";

    if (
      !window.confirm(
        `Permanently delete ${orderLabel} from delivery history? This removes its delivery photos, uploaded Delivery Order Copies, and delivery record. The linked customer order will remain.`,
      )
    ) {
      return;
    }

    setPhotoError("");
    setDeletingDeliveryId(delivery.id);

    try {
      await onDeleteDelivery(delivery.id);
      setOpenDeliveryKeys((currentOpenDeliveryKeys) => {
        const nextOpenDeliveryKeys = { ...currentOpenDeliveryKeys };
        delete nextOpenDeliveryKeys[delivery.id];
        return nextOpenDeliveryKeys;
      });
    } catch (deleteError) {
      console.error("Unable to delete completed delivery:", deleteError);
      setPhotoError(
        "Unable to delete that delivery and its attachments. Nothing else was changed.",
      );
    } finally {
      setDeletingDeliveryId("");
    }
  }

  async function handleRestoreCompletedDelivery() {
    if (
      !deliveryToRestore?.id ||
      !onRestoreDelivery ||
      restoringDeliveryId
    ) {
      return;
    }

    setRestoreError("");
    setRestoringDeliveryId(deliveryToRestore.id);

    try {
      const didRestore = await onRestoreDelivery(deliveryToRestore.id);

      if (didRestore !== false) {
        setOpenDeliveryKeys((currentOpenDeliveryKeys) => {
          const nextOpenDeliveryKeys = { ...currentOpenDeliveryKeys };
          delete nextOpenDeliveryKeys[deliveryToRestore.id];
          return nextOpenDeliveryKeys;
        });
        setDeliveryToRestore(null);
      }
    } catch (restoreDeliveryError) {
      console.error(
        "Unable to return completed delivery to dispatch:",
        restoreDeliveryError,
      );
      setRestoreError(
        "Unable to return that delivery to dispatch. Check your connection and try again.",
      );
    } finally {
      setRestoringDeliveryId("");
    }
  }

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Deliveries", onClick: () => onPageChange?.("deliveries") },
          { label: "Delivery History" },
        ]}
      />

      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FC2C38]">
          Delivery History
        </p>

        <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-900">
          Past Deliveries
        </h1>

        <p className="mt-2 text-lg text-slate-500">
          Search a contractor, narrow to a job, and review every completed stop
          and photo.
        </p>
      </div>

      {hasHistory ? (
        <section className="mb-6 rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(220px,0.8fr)_minmax(160px,0.55fr)]">
            <label htmlFor="delivery-history-search" className="relative block">
              <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                Search past deliveries
              </span>
              <Search
                className="pointer-events-none absolute bottom-4 left-4 h-5 w-5 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="delivery-history-search"
                type="search"
                autoComplete="off"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Search order, contractor, job, or address..."
                className="w-full rounded-2xl border border-slate-300 bg-white py-3.5 pl-12 pr-4 text-base font-bold text-slate-900 shadow-sm outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
              />
            </label>

            <label className="block">
              <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                Contractor
              </span>
              <select
                value={contractorFilter}
                onChange={(event) => {
                  setContractorFilter(event.target.value);
                  setJobFilter("");
                  setSelectedDate("all");
                }}
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3.5 text-base font-bold text-slate-900 shadow-sm outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
              >
                <option value="">All contractors</option>
                {contractorOptions.map((contractor) => (
                  <option
                    key={contractor.identity}
                    value={contractor.identity}
                  >
                    {contractor.name}
                    {contractor.accountNumber
                      ? ` · Account # ${contractor.accountNumber}`
                      : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-2 block text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                Job
              </span>
              <select
                value={jobFilter}
                disabled={!jobOptions.length}
                onChange={(event) => {
                  setJobFilter(event.target.value);
                  setSelectedDate("all");
                }}
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3.5 text-base font-bold text-slate-900 shadow-sm outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="">All jobs</option>
                {jobOptions.map((job) => (
                  <option key={job} value={job}>
                    Job # {job}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {hasScopedFilters ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-50 px-4 py-3">
              <p className="text-sm font-black text-blue-900">
                Showing {filterSummary}
              </p>
              <button
                type="button"
                onClick={() => {
                  setContractorFilter("");
                  setJobFilter("");
                  setSelectedDate("all");
                }}
                className="rounded-xl bg-white px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-blue-700 shadow-sm transition hover:bg-blue-100"
              >
                Clear filters
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {hasHistory ? (
        <section className="mb-6 overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Completed delivery calendar
              </p>
              <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-950">
                {getCalendarMonthLabel(calendarMonth)}
              </h2>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                {displayedMonthCount}{" "}
                {displayedMonthCount === 1 ? "delivery" : "deliveries"} completed this month
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => changeCalendarMonth(-1)}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-slate-400 hover:bg-slate-50 hover:text-slate-950"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedDate("all");
                  setSearchValue("");
                }}
                className={`h-11 rounded-xl border px-4 text-sm font-black transition ${
                  selectedDate !== "all"
                    ? "border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                    : "border-slate-950 bg-slate-950 text-white"
                }`}
              >
                All history
              </button>
              <button
                type="button"
                onClick={() => changeCalendarMonth(1)}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-slate-400 hover:bg-slate-50 hover:text-slate-950"
                aria-label="Next month"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 px-3">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                  (weekday) => (
                    <span
                      key={weekday}
                      className="px-2 py-3 text-center text-[10px] font-black uppercase tracking-[0.14em] text-slate-400"
                    >
                      {weekday}
                    </span>
                  ),
                )}
              </div>

              <div className="grid grid-cols-7 bg-slate-200/80 gap-px">
                {calendarDays.map((day) => {
                  const dayDeliveries =
                    completedDeliveriesByDate.get(day.dateKey) || [];
                  const isSelected = day.dateKey === selectedDate;

                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      onClick={() => chooseCalendarDay(day)}
                      className={`min-h-28 bg-white p-3 text-left transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-red-300 ${
                        isSelected
                          ? "relative z-10 bg-red-50 ring-2 ring-inset ring-[#FC2C38]"
                          : day.isCurrentMonth
                            ? "hover:bg-slate-50"
                            : "bg-slate-50/70 hover:bg-slate-100"
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-black ${
                            isSelected
                              ? "bg-[#FC2C38] text-white"
                              : day.isCurrentMonth
                                ? "text-slate-800"
                                : "text-slate-300"
                          }`}
                        >
                          {day.date.getDate()}
                        </span>
                        {dayDeliveries.length > 0 ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-emerald-800">
                            {dayDeliveries.length}
                          </span>
                        ) : null}
                      </span>

                      <span className="mt-2 block space-y-1">
                        {dayDeliveries.slice(0, 2).map((delivery) => (
                          <span
                            key={delivery.id}
                            className="block truncate rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-black text-emerald-900"
                          >
                            {delivery.orderNumber || "Delivery"} ·{" "}
                            {formatCustomerName(delivery.customerName)}
                            {getJobNumber(delivery)
                              ? ` · Job ${getJobNumber(delivery)}`
                              : ""}
                          </span>
                        ))}
                        {dayDeliveries.length > 2 ? (
                          <span className="block px-2 text-[10px] font-black text-slate-500">
                            +{dayDeliveries.length - 2} more
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            ref={resultsRef}
            className="scroll-mt-24 border-t border-slate-200 bg-slate-50 p-4"
          >
            <div>
              <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                {hasSearch
                  ? "Searching filtered history"
                  : hasScopedFilters
                    ? "Contractor history"
                    : "Showing"}
              </p>
              <p className="mt-1 text-lg font-black text-slate-950">
                {hasSearch
                  ? "Matching completed deliveries"
                  : hasScopedFilters
                    ? filterSummary
                    : formatDayHeading(selectedDate)}
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                {historyEntries.length}{" "}
                {historyEntries.length === 1 ? "delivery" : "deliveries"}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {!hasHistory ? (
        <EmptyState
          title="No delivery history yet"
          description="Completed deliveries will appear here."
        />
      ) : null}

      {hasHistory && hasSearchOrFilters && matchingDeliveries.length === 0 ? (
        <EmptyState
          title="No matching deliveries found"
          description="Try searching with fewer words or just the order number."
        />
      ) : null}

      {photoError ? (
        <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-black text-red-700">
          {photoError}
        </div>
      ) : null}

      {hasHistory &&
      !hasSearchOrFilters &&
      selectedDate &&
      selectedDate !== "all" &&
      matchingDeliveries.length === 0 ? (
        <EmptyState
          title="No completed deliveries on this day"
          description="Choose another highlighted date or select All history."
        />
      ) : null}

      {matchingDeliveries.length > 0 ? (
        <div className="space-y-4">
          {historyEntries.map((delivery) => {
            const deliveryJobNumber = getJobNumber(delivery);
            const historyGroupDeliveries = Array.isArray(
              delivery._historyGroupDeliveries,
            )
              ? delivery._historyGroupDeliveries
              : [delivery];
            const isHistoryGroup = historyGroupDeliveries.length > 1;
            const items = Array.isArray(delivery.items)
              ? delivery.items
              : [];
            const contactPhone =
              delivery.contactPhone || delivery.phoneNumber || "";
            const deliveryLocationNotes =
              delivery.deliveryLocationNotes ||
              delivery.deliveryNotes ||
              "";
            const generalNotes = delivery.generalNotes || "";
            const deliveryIsOpen = Boolean(
              openDeliveryKeys[delivery.id],
            );
            const scopeSummary = getDeliveryScopeSummary(delivery);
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
              proofPhotoCount >= MAX_DELIVERY_PROOF_PHOTOS;
            const deliveryDriverLabel = getDeliveryDriverLabel(delivery);
            const deliveryAccountNumber =
              getAccountNumber(delivery) ||
              accountNumberByContractor.get(
                normalizeAccountName(getContractorName(delivery)),
              ) ||
              "";

            return (
              <article
                key={delivery.id}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => toggleDelivery(delivery.id)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-4 text-left transition hover:text-[#FC2C38] lg:grid-cols-[minmax(260px,0.42fr)_minmax(0,1fr)_auto] lg:items-start"
                  aria-expanded={deliveryIsOpen}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                        {isHistoryGroup
                          ? `Grouped stop · ${historyGroupDeliveries.length} orders`
                          : `Order ${delivery.orderNumber}`}
                      </p>
                      {isHistoryGroup ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-emerald-700 ring-1 ring-emerald-200">
                          Completed together
                        </span>
                      ) : null}
                      {deliveryJobNumber ? (
                        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-blue-700">
                          Job # {deliveryJobNumber}
                        </span>
                      ) : null}
                    </div>

                    <h2 className="mt-2 truncate text-2xl font-black tracking-tight text-slate-900">
                      {formatCustomerName(delivery.customerName)}
                    </h2>

                    <p className="mt-1 text-sm font-bold text-slate-500">
                      Delivered {formatCompletedAt(delivery.deliveredAt)}
                    </p>
                    {isHistoryGroup ? (
                      <div className="mt-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-700">
                          Orders in this stop
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {historyGroupDeliveries.map((groupDelivery) => (
                            <span
                              key={groupDelivery.id}
                              className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-black text-slate-700 ring-1 ring-blue-100"
                            >
                              {groupDelivery.orderNumber || "Delivery"}
                            </span>
                          ))}
                        </div>
                        <p className="mt-2 text-xs font-semibold text-blue-900">
                          One shared photo set and one completion for this stop.
                        </p>
                      </div>
                    ) : null}
                  </div>

                  <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-2 lg:col-span-1">
                    <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700">
                      <UserRound className="h-4 w-4" aria-hidden="true" />
                      {deliveryDriverLabel}
                    </span>

                    <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700">
                      <Truck className="h-4 w-4" aria-hidden="true" />
                      {delivery.unloadType}
                    </span>

                    {delivery.unloadType === "Forklift" &&
                    delivery.forkliftType ? (
                      <span className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1.5 text-sm font-black text-orange-800">
                        {formatForkliftLabel(delivery.forkliftType)}
                      </span>
                    ) : null}

                    <span
                      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-black ${
                        delivery.deliveryType === "return"
                          ? "bg-blue-50 text-blue-700"
                          : delivery.deliveryType === "vendorReturn"
                            ? "bg-amber-50 text-amber-800"
                          : delivery.deliveryType === "hotShot"
                          ? "bg-red-50 text-[#FC2C38]"
                          : delivery.deliveryType === "priority"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {formatDeliveryTypeLabel(delivery.deliveryType)}
                    </span>

                    {delivery.hasHardware ? (
                      <span className="inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-1.5 text-sm font-black text-[#FC2C38]">
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        Hardware delivered
                      </span>
                    ) : null}

                    {delivery.needsTarp ? (
                      <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-black text-blue-700">
                        <CloudRain className="h-4 w-4" aria-hidden="true" />
                        Tarp
                      </span>
                    ) : null}

                    {delivery.driverTargetArrivalTime ? (
                      <span className="inline-flex items-center gap-2 rounded-full bg-violet-50 px-3 py-1.5 text-sm font-black text-violet-700">
                        <Clock className="h-4 w-4" aria-hidden="true" />
                        Driver there{" "}
                        {formatTimeLabel(delivery.driverTargetArrivalTime)}
                      </span>
                    ) : null}

                  </div>

                  <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 self-start justify-self-end lg:col-start-auto lg:row-start-auto">
                    {deliveryAccountNumber ? (
                      <span
                        className="whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-black uppercase tracking-[0.1em] text-slate-600"
                        title={`Account # ${deliveryAccountNumber}`}
                      >
                        Acct # {deliveryAccountNumber}
                      </span>
                    ) : null}

                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm">
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-5 w-5 transition-transform ${
                          deliveryIsOpen ? "rotate-180" : ""
                        }`}
                        strokeWidth={2.6}
                      />
                    </span>
                  </div>
                </button>

                {deliveryPhotos.length > 0 ||
                hardwarePhotos.length > 0 ||
                tarpPhotos.length > 0 ? (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <div className="grid gap-3 xl:grid-cols-3">
                      <CompactPhotoGroup
                        photos={deliveryPhotos}
                        title="Delivery photos"
                        deliveryId={delivery.id}
                        photoField="deliveryPhoto"
                        photosField="deliveryPhotos"
                        onView={setViewingPhoto}
                      />
                      <CompactPhotoGroup
                        photos={hardwarePhotos}
                        title="Hardware photos"
                        isHardware
                        deliveryId={delivery.id}
                        photoField="hardwarePhoto"
                        photosField="hardwarePhotos"
                        onView={setViewingPhoto}
                      />
                      <CompactPhotoGroup
                        photos={tarpPhotos}
                        title="Tarp photos"
                        isTarp
                        deliveryId={delivery.id}
                        photoField="tarpPhoto"
                        photosField="tarpPhotos"
                        onView={setViewingPhoto}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openEmailPhotos(delivery, historyGroupDeliveries)}
                      className="mt-3 inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-black text-blue-800 transition hover:border-blue-300 hover:bg-blue-100"
                    >
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      Send photo to client
                    </button>
                  </div>
                ) : null}

                {deliveryIsOpen ? (
                <>
                {onUpdateDeliveredAt ||
                onRestoreDelivery ||
                onDeleteDelivery ? (
                  <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.14em] text-emerald-700">
                        Delivered date and time
                      </p>
                      <p className="mt-1 text-base font-black text-slate-950">
                        {formatCompletedAt(delivery.deliveredAt)}
                      </p>
                      <p className="mt-1 text-xs font-bold text-slate-500">
                        The internal app code is required to change this record.
                      </p>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      {onRestoreDelivery ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRestoreError("");
                            setDeliveryToRestore(delivery);
                          }}
                          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-4 text-sm font-black text-amber-800 shadow-sm transition hover:bg-amber-50"
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          Wasn&apos;t Delivered
                        </button>
                      ) : null}

                      {onUpdateDeliveredAt ? (
                        <button
                          type="button"
                          onClick={() => setEditingDeliveryDate(delivery)}
                          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 text-sm font-black text-emerald-800 shadow-sm transition hover:bg-emerald-100"
                        >
                          <CalendarDays className="h-4 w-4" aria-hidden="true" />
                          Edit date &amp; time
                        </button>
                      ) : null}

                      {onDeleteDelivery ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleDeleteCompletedDelivery(delivery)
                          }
                          disabled={Boolean(deletingDeliveryId)}
                          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-black text-[#FC2C38] shadow-sm transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          {deletingDeliveryId === delivery.id
                            ? "Deleting..."
                            : "Delete delivery"}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="mt-5 grid gap-4 lg:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="mb-2 flex items-center gap-2 text-sm font-black text-slate-900">
                      <MapPin
                        className="h-4 w-4 text-[#FC2C38]"
                        aria-hidden="true"
                      />
                      Address
                    </p>

                    <p className="text-sm font-semibold text-slate-600">
                      {delivery.address}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="mb-2 flex items-center gap-2 text-sm font-black text-slate-900">
                      <UserRound
                        className="h-4 w-4 text-[#FC2C38]"
                        aria-hidden="true"
                      />
                      Contact
                    </p>

                    <p className="text-sm font-semibold text-slate-600">
                      {delivery.contactName || "No contact name added"}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="mb-2 flex items-center gap-2 text-sm font-black text-slate-900">
                      <Phone
                        className="h-4 w-4 text-[#FC2C38]"
                        aria-hidden="true"
                      />
                      Contact Phone
                    </p>

                    <p className="text-sm font-semibold text-slate-600">
                      {contactPhone || "No contact phone added"}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {deliveryLocationNotes ? (
                  <div className="rounded-2xl border border-red-100 bg-red-50 p-4">
                    <p className="text-sm font-black text-slate-900">
                      Delivery Location Notes
                    </p>

                    <p className="mt-1 text-sm font-semibold text-slate-700">
                      {deliveryLocationNotes}
                    </p>
                  </div>
                ) : null}

                {generalNotes ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-sm font-black text-slate-900">
                      General Notes
                    </p>

                    <p className="mt-1 text-sm font-semibold text-slate-700">
                      {generalNotes}
                    </p>
                  </div>
                ) : null}
                </div>

                <div className="mt-5">
                  <p className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
                    <Package className="h-4 w-4" aria-hidden="true" />
                    Delivery Scope
                  </p>

                  <div className="rounded-xl bg-slate-50 px-4 py-3">
                    <p className="text-sm font-black uppercase tracking-[0.12em] text-[#FC2C38]">
                      {scopeSummary.label}
                    </p>

                    {scopeSummary.detail ? (
                      <p className="mt-1 text-sm font-semibold text-slate-700">
                        {scopeSummary.detail}
                      </p>
                    ) : null}
                  </div>

                  {scopeSummary.usesItems ? (
                    <ul className="mt-3 space-y-2">
                      {items.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700"
                        >
                          {item.quantity ? (
                            <span className="mr-2 font-black text-[#FC2C38]">
                              {item.quantity}
                            </span>
                          ) : null}
                          {item.description}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
	                  {onUpdateDelivery ? (
	                    <CompletedPhotoUpload
	                      title={
	                        deliveryPhotos.length > 0
	                          ? "Add more delivery photos"
	                          : "Add delivery photos"
	                      }
	                      detail="Use the camera now or choose one or more photos the driver shares later."
	                      disabled={proofPhotoLimitReached}
	                      isUpdating={
	                        updatingPhotoKey ===
	                        `${delivery.id}:deliveryPhotos`
	                      }
	                      onTakePhoto={(file) =>
	                        handleCompletedDeliveryPhotos(
	                          delivery,
	                          [file],
	                          "deliveryPhoto",
	                          "deliveryPhotos",
	                        )
	                      }
	                      onUploadPhotos={(files) =>
	                        handleCompletedDeliveryPhotos(
	                          delivery,
	                          files,
	                          "deliveryPhoto",
	                          "deliveryPhotos",
	                        )
	                      }
	                    />
	                  ) : null}

	                  {onUpdateDelivery &&
	                  (delivery.hasHardware || hardwarePhotos.length > 0) ? (
	                    <CompletedPhotoUpload
	                      title={
	                        hardwarePhotos.length > 0
	                          ? "Add more hardware photos"
	                          : "Add hardware photos"
	                      }
	                      detail={`Attach proof of the hardware that went with this completed delivery. ${proofPhotoCount} of ${MAX_DELIVERY_PROOF_PHOTOS} total photos saved.`}
	                      isHardware
	                      disabled={proofPhotoLimitReached}
	                      isUpdating={
	                        updatingPhotoKey ===
	                        `${delivery.id}:hardwarePhotos`
	                      }
	                      onTakePhoto={(file) =>
	                        handleCompletedDeliveryPhotos(
	                          delivery,
	                          [file],
	                          "hardwarePhoto",
	                          "hardwarePhotos",
	                        )
	                      }
	                      onUploadPhotos={(files) =>
	                        handleCompletedDeliveryPhotos(
	                          delivery,
	                          files,
	                          "hardwarePhoto",
	                          "hardwarePhotos",
	                        )
	                      }
	                    />
	                  ) : null}

	                  {onUpdateDelivery &&
	                  (delivery.needsTarp || tarpPhotos.length > 0) ? (
	                    <CompletedPhotoUpload
	                      title={
	                        tarpPhotos.length > 0
	                          ? "Add more tarp photos"
	                          : "Add tarp photos"
	                      }
	                      detail={`Attach proof of the wrapped load for this completed delivery. ${proofPhotoCount} of ${MAX_DELIVERY_PROOF_PHOTOS} total photos saved.`}
	                      isTarp
	                      disabled={proofPhotoLimitReached}
	                      isUpdating={
	                        updatingPhotoKey ===
	                        `${delivery.id}:tarpPhotos`
	                      }
	                      onTakePhoto={(file) =>
	                        handleCompletedDeliveryPhotos(
	                          delivery,
	                          [file],
	                          "tarpPhoto",
	                          "tarpPhotos",
	                        )
	                      }
	                      onUploadPhotos={(files) =>
	                        handleCompletedDeliveryPhotos(
	                          delivery,
	                          files,
	                          "tarpPhoto",
	                          "tarpPhotos",
	                        )
	                      }
	                    />
	                  ) : null}

	                  <PhotoPreviewGrid
	                    photos={deliveryPhotos}
	                    label="delivery photo"
	                    onView={setViewingPhoto}
	                    deliveryId={delivery.id}
	                    photoField="deliveryPhoto"
	                    photosField="deliveryPhotos"
	                  />

	                  <PhotoPreviewGrid
	                    photos={hardwarePhotos}
	                    label="hardware photo"
	                    isHardware
	                    onView={setViewingPhoto}
	                    deliveryId={delivery.id}
	                    photoField="hardwarePhoto"
	                    photosField="hardwarePhotos"
	                  />

	                  <PhotoPreviewGrid
	                    photos={tarpPhotos}
	                    label="tarp photo"
	                    isTarp
	                    onView={setViewingPhoto}
	                    deliveryId={delivery.id}
	                    photoField="tarpPhoto"
	                    photosField="tarpPhotos"
	                  />
                </div>
                </>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
      {viewingPhoto?.dataUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={viewingPhoto.label || "Delivery photo"}
          onClick={() => setViewingPhoto(null)}
        >
          <div
            className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-black uppercase tracking-[0.12em] text-slate-700">
                  {viewingPhoto.label || "Delivery Photo"}
                </p>
                {viewingGalleryCount > 1 ? (
                  <p className="mt-0.5 text-xs font-bold text-slate-500">
                    {(viewingPhoto.galleryIndex || 0) + 1} of {viewingGalleryCount}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void downloadDeliveryPhoto(
                      viewingPhoto,
                      viewingPhoto.label || "delivery-photo",
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download
                </button>
                {isSuperAdmin ? (
                  <button
                    type="button"
                    onClick={handleDeletePhoto}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-black text-[#FC2C38] shadow-sm transition hover:bg-red-100"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => setViewingPhoto(null)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-100"
                  aria-label="Close photo"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-0 flex-1 items-center justify-center bg-slate-950 p-3 sm:p-6">
              {viewingGalleryCount > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setViewingPhoto((currentPhoto) =>
                      getAdjacentPhotoState(currentPhoto, -1),
                    )
                  }
                  className="absolute left-3 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-slate-950 shadow-lg transition hover:scale-105 hover:bg-white sm:left-5"
                  aria-label="Previous photo"
                >
                  <ChevronLeft className="h-7 w-7" aria-hidden="true" />
                </button>
              ) : null}

              <img
                src={viewingPhoto.dataUrl}
                alt={viewingPhoto.label || "Delivery photo"}
                className="max-h-[78vh] w-auto max-w-full object-contain"
              />

              {viewingGalleryCount > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setViewingPhoto((currentPhoto) =>
                      getAdjacentPhotoState(currentPhoto, 1),
                    )
                  }
                  className="absolute right-3 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-slate-950 shadow-lg transition hover:scale-105 hover:bg-white sm:right-5"
                  aria-label="Next photo"
                >
                  <ChevronRight className="h-7 w-7" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {emailPhotosDeliveryIds.length > 0 ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="email-delivery-photos-title"
        >
          <form
            onSubmit={submitEmailPhotos}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-7"
          >
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
                <Mail className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">
                  Send photo to client
                </p>
                <h2
                  id="email-delivery-photos-title"
                  className="mt-1 text-2xl font-black tracking-tight text-slate-950"
                >
                  Choose the client email
                </h2>
              </div>
            </div>
            <p className="mt-4 text-sm font-semibold leading-6 text-slate-600">
              Select a saved email or add a different one. We&apos;ll send secure
              links for the delivery, hardware, and tarp photos. The recipient
              can open or download the images without logging into the app.
            </p>
            {emailPhotosSuccess ? (
              <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-700">
                {emailPhotosSuccess}
              </p>
            ) : null}
            {isLoadingEmailPhotosHistory ? (
              <p className="mt-4 text-xs font-bold text-slate-500">
                Loading recent sends…
              </p>
            ) : null}
            {emailPhotosHistory.length > 0 ? (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                    Recent sends
                  </p>
                  <span className="text-[11px] font-bold text-slate-400">
                    {emailPhotosHistory.length} logged
                  </span>
                </div>
                <div className="mt-2 space-y-2">
                  {emailPhotosHistory.slice(0, 4).map((historyEntry) => (
                    <div
                      key={historyEntry.id}
                      className="flex items-start justify-between gap-3 rounded-xl bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-black text-slate-800">
                          {historyEntry.toEmail || "Unknown email"}
                        </p>
                        <p className="mt-0.5 font-semibold text-slate-500">
                          {historyEntry.photoCount || 0} photo link{historyEntry.photoCount === 1 ? "" : "s"}
                          {historyEntry.requestedByName
                            ? " · by " + historyEntry.requestedByName
                            : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-bold text-slate-400">
                        {formatEmailPhotoHistoryTime(historyEntry.sentAtMs)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {emailPhotosHistoryError ? (
              <p className="mt-3 text-xs font-bold text-amber-700">
                Recent send history is unavailable right now.
              </p>
            ) : null}
            {emailPhotosOptions.length > 0 ? (
              <label className="mt-5 block">
                <span className="mb-1.5 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                  Saved client emails
                </span>
                <select
                  value={emailPhotosOptions.some(
                    (email) => email.toLowerCase() === emailPhotosAddress.toLowerCase(),
                  ) ? emailPhotosAddress : "__custom__"}
                  onChange={(event) =>
                    setEmailPhotosAddress(
                      event.target.value === "__custom__" ? "" : event.target.value,
                    )
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
                >
                  {emailPhotosOptions.map((email) => (
                    <option key={email} value={email}>
                      {email}
                    </option>
                  ))}
                  <option value="__custom__">Add a different email…</option>
                </select>
              </label>
            ) : null}
            <label className="mt-5 block">
              <span className="mb-1.5 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                Message template
              </span>
              <select
                value={emailPhotosTemplateId}
                onChange={(event) => {
                  const nextTemplateId = event.target.value;
                  const nextTemplate = DELIVERY_PHOTO_MESSAGE_TEMPLATES.find(
                    (template) => template.id === nextTemplateId,
                  );
                  setEmailPhotosTemplateId(nextTemplateId);
                  setEmailPhotosMessage(nextTemplate?.message || "");
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              >
                {DELIVERY_PHOTO_MESSAGE_TEMPLATES.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.label}
                  </option>
                ))}
                <option value="custom">Write my own</option>
              </select>
            </label>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                Client email address
              </span>
              <input
                type="email"
                value={emailPhotosAddress}
                onChange={(event) => setEmailPhotosAddress(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
                placeholder="customer@example.com"
                autoFocus
              />
            </label>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-black uppercase tracking-[0.12em] text-slate-500">
                Optional message
              </span>
              <textarea
                value={emailPhotosMessage}
                onChange={(event) => {
                  setEmailPhotosTemplateId("custom");
                  setEmailPhotosMessage(event.target.value);
                }}
                className="min-h-24 w-full resize-y rounded-xl border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
                placeholder="Here are the photos from today’s delivery."
              />
            </label>
            {emailPhotosRecentSend ? (
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
                This delivery was already sent to {emailPhotosRecentSend.toEmail}{" "}
                {formatEmailPhotoHistoryTime(emailPhotosRecentSend.sentAtMs)}. Try again in a few minutes.
              </p>
            ) : null}
            {emailPhotosError ? (
              <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
                {emailPhotosError}
              </p>
            ) : null}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setEmailPhotosDeliveryIds([]);
                  setEmailPhotosOptions([]);
                  setEmailPhotosHistory([]);
                  setEmailPhotosSuccess("");
                }}
                disabled={isEmailingPhotos}
                className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-black text-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isEmailingPhotos || Boolean(emailPhotosRecentSend)}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-black text-white disabled:opacity-50"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                {isEmailingPhotos ? "Sending..." : "Send photo to client"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <MarkDeliveredModal
        delivery={editingDeliveryDate}
        initialDeliveredAt={editingDeliveryDate?.deliveredAt || ""}
        eyebrow="Completed delivery"
        title="Change delivered date & time"
        helperText="Save the corrected completion time. You will be asked for the internal app code before the record changes."
        submitLabel="Save Delivered Time"
        isSaving={updatingDeliveredAt}
        onClose={() => {
          if (!updatingDeliveredAt) {
            setEditingDeliveryDate(null);
          }
        }}
        onConfirm={handleUpdateDeliveredAt}
      />

      {deliveryToRestore ? (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-delivery-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
                <RotateCcw className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-black uppercase tracking-[0.16em] text-amber-700">
                  Return to dispatch
                </p>
                <h2
                  id="restore-delivery-title"
                  className="mt-1 text-2xl font-black tracking-tight text-slate-950"
                >
                  Wasn&apos;t this delivered?
                </h2>
              </div>
            </div>

            <p className="mt-5 text-sm font-bold leading-6 text-slate-600">
              Order {deliveryToRestore.orderNumber || "—"} will be removed
              from Past Deliveries and returned to the dispatch queue. Its
              order details, schedule, attachments, and existing assignment
              will stay saved.
            </p>

            {restoreError ? (
              <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-black text-red-700">
                {restoreError}
              </p>
            ) : null}

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  if (!restoringDeliveryId) {
                    setDeliveryToRestore(null);
                    setRestoreError("");
                  }
                }}
                disabled={Boolean(restoringDeliveryId)}
                className="min-h-12 rounded-2xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                No
              </button>
              <button
                type="button"
                onClick={handleRestoreCompletedDelivery}
                disabled={Boolean(restoringDeliveryId)}
                className="min-h-12 rounded-2xl bg-amber-500 px-4 text-sm font-black text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60"
              >
                {restoringDeliveryId ? "Returning..." : "Yes"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </PageContainer>
  );
}
