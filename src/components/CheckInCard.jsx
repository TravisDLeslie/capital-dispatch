import { useState } from "react";
import {
  Building2,
  Camera,
  ChevronRight,
  CircleCheckBig,
  Clock3,
  MapPin,
  Package,
  Pencil,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";
import {
  formatFullDate,
  formatShortDate,
  formatTime,
} from "../utils/dateHelpers";
import { formatCustomerName } from "../utils/textFormatters";
import {
  getReceivingPhotoUploadError,
  uploadReceivingPhoto,
} from "../utils/photoStorage";

const MAX_RECEIVING_PHOTOS_PER_MATERIAL = 15;
const RECEIVING_PHOTO_UPLOAD_BATCH_SIZE = 2;

function getSavedAssignment(checkIn) {
  if (checkIn.orderAssignment?.type) {
    return checkIn.orderAssignment;
  }

  if (checkIn.customer?.businessName) {
    return {
      type: "customer",
      customerId: checkIn.customer.customerId || "",
      customerAccountNumber:
        checkIn.customer.customerAccountNumber || "",
      businessName: checkIn.customer.businessName || "",
      orderedBy: checkIn.customer.orderedBy || "",
      jobName: checkIn.customer.jobName || "",
      internalReference: checkIn.customer.internalReference || "",
    };
  }

  return null;
}

function normalizePoNumber(value) {
  return String(value || "").replace(/\D/g, "");
}

function getSourceItemDescription(item, index) {
  return (
    [item?.quantity, item?.description].filter(Boolean).join(" ") ||
    item?.description ||
    `Item ${index + 1}`
  );
}

function getPhotoPreviewUrl(photo) {
  return String(photo?.dataUrl || photo?.url || "").trim();
}

function getPhotoFullUrl(photo) {
  return String(photo?.url || photo?.dataUrl || "").trim();
}

function getMaterialLocationPhotos(material) {
  if (Array.isArray(material.locationPhotos)) {
    return material.locationPhotos.filter((photo) => getPhotoPreviewUrl(photo));
  }

  return getPhotoPreviewUrl(material.locationPhoto)
    ? [material.locationPhoto]
    : [];
}

function getMaterialDamagePhotos(material) {
  if (Array.isArray(material.damagePhotos)) {
    return material.damagePhotos.filter((photo) => getPhotoPreviewUrl(photo));
  }

  return getPhotoPreviewUrl(material.damagePhoto)
    ? [material.damagePhoto]
    : [];
}

export default function CheckInCard({
  checkIn,
  customers = [],
  supplierRuns = /** @type {any[]} */ ([]),
  theirTruckPOs = /** @type {any[]} */ ([]),
  showFullDate = false,
  onDelete,
  onUpdateAssignment,
  onUpdateReceivingDetails,
}) {
  const savedAssignment = getSavedAssignment(checkIn);

  const savedMaterials = Array.isArray(checkIn.materials)
    ? checkIn.materials
    : [];
  const sourcePO =
    checkIn.sourceType === "south"
      ? supplierRuns.find(
          (supplierRun) =>
            supplierRun.id === checkIn.sourceSupplierRunId ||
            normalizePoNumber(supplierRun.poNumber) ===
              normalizePoNumber(checkIn.poNumber),
        )
      : checkIn.sourceType === "theirTruck"
        ? theirTruckPOs.find(
            (theirTruckPO) =>
              theirTruckPO.id === checkIn.sourceTheirTruckPOId ||
              normalizePoNumber(theirTruckPO.poNumber) ===
                normalizePoNumber(checkIn.poNumber),
          )
        : null;
  const sourceMaterials = Array.isArray(sourcePO?.items)
    ? sourcePO.items.map((item, index) => ({
        id: `source-${item.id || index}`,
        description: getSourceItemDescription(item, index),
        location: "",
        locationPhoto: null,
        damagePhoto: null,
        notes: "",
        conditionGood: true,
      }))
    : [];
  const materials =
    sourceMaterials.length > 0
      ? [
          ...savedMaterials.map((material, index) => {
            const sourceMaterial = sourceMaterials[index];

            if (material.description?.trim() || !sourceMaterial) {
              return material;
            }

            return {
              ...material,
              description: sourceMaterial.description,
            };
          }),
          ...sourceMaterials.slice(savedMaterials.length),
        ]
      : savedMaterials;

  const [isEditing, setIsEditing] = useState(false);
  const [assignmentType, setAssignmentType] = useState(
    savedAssignment?.type || "",
  );

  const [businessName, setBusinessName] = useState(
    savedAssignment?.businessName || "",
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    savedAssignment?.customerId || "",
  );

  const [orderedBy, setOrderedBy] = useState(
    savedAssignment?.orderedBy || "",
  );

  const [jobName, setJobName] = useState(
    savedAssignment?.jobName || "",
  );
  const [internalReference, setInternalReference] = useState(
    savedAssignment?.internalReference || "",
  );

  const [assignmentError, setAssignmentError] = useState("");
  const [isViewingMaterials, setIsViewingMaterials] =
    useState(false);
  const [viewingPhoto, setViewingPhoto] = useState(null);
  const [editingMaterialIndex, setEditingMaterialIndex] = useState(null);
  const [materialLocationDraft, setMaterialLocationDraft] = useState("");
  const [materialPhotosDraft, setMaterialPhotosDraft] = useState([]);
  const [materialEditError, setMaterialEditError] = useState("");
  const [isUploadingMaterialPhotos, setIsUploadingMaterialPhotos] =
    useState(false);
  const [isSavingMaterial, setIsSavingMaterial] = useState(false);

  function openEditor() {
    const currentAssignment = getSavedAssignment(checkIn);

    setAssignmentType(currentAssignment?.type || "");
    setBusinessName(currentAssignment?.businessName || "");
    setSelectedCustomerId(currentAssignment?.customerId || "");
    setOrderedBy(currentAssignment?.orderedBy || "");
    setJobName(currentAssignment?.jobName || "");
    setInternalReference(currentAssignment?.internalReference || "");
    setAssignmentError("");
    setIsEditing(true);
  }

  function closeEditor() {
    setIsEditing(false);
    setAssignmentError("");
  }

  function openMaterialEditor(material, index) {
    setEditingMaterialIndex(index);
    setMaterialLocationDraft(
      material.location ||
        (materials.length === 1 ? checkIn.poLocation || "" : ""),
    );
    setMaterialPhotosDraft(getMaterialLocationPhotos(material));
    setMaterialEditError("");
  }

  function resetMaterialEditor() {
    setEditingMaterialIndex(null);
    setMaterialLocationDraft("");
    setMaterialPhotosDraft([]);
    setMaterialEditError("");
  }

  function closeMaterialEditor() {
    if (isUploadingMaterialPhotos || isSavingMaterial) {
      return;
    }

    resetMaterialEditor();
  }

  async function handleMaterialPhotoFiles(event) {
    const files = Array.from(event.target.files || []).filter((file) =>
      String(file?.type || "").startsWith("image/"),
    );
    event.target.value = "";

    if (files.length === 0 || editingMaterialIndex === null) {
      return;
    }

    const availableSlots = Math.max(
      MAX_RECEIVING_PHOTOS_PER_MATERIAL - materialPhotosDraft.length,
      0,
    );

    if (files.length > availableSlots) {
      setMaterialEditError(
        `You can add ${availableSlots} more ${availableSlots === 1 ? "photo" : "photos"} to this item (${MAX_RECEIVING_PHOTOS_PER_MATERIAL} maximum).`,
      );
      return;
    }

    const material = materials[editingMaterialIndex];
    const materialId =
      material?.id || `${checkIn.id}-material-${editingMaterialIndex + 1}`;

    setIsUploadingMaterialPhotos(true);
    setMaterialEditError("");

    try {
      const uploadedPhotos = [];

      for (
        let fileIndex = 0;
        fileIndex < files.length;
        fileIndex += RECEIVING_PHOTO_UPLOAD_BATCH_SIZE
      ) {
        const uploadedBatch = await Promise.all(
          files
            .slice(
              fileIndex,
              fileIndex + RECEIVING_PHOTO_UPLOAD_BATCH_SIZE,
            )
            .map((file) =>
              uploadReceivingPhoto({
                materialId,
                category: "location",
                file,
              }),
            ),
        );

        uploadedPhotos.push(...uploadedBatch);
      }

      setMaterialPhotosDraft((currentPhotos) => [
        ...currentPhotos,
        ...uploadedPhotos,
      ]);
    } catch (error) {
      console.error("Unable to update receiving photo:", error);
      setMaterialEditError(getReceivingPhotoUploadError(error));
    } finally {
      setIsUploadingMaterialPhotos(false);
    }
  }

  function removeMaterialLocationPhoto(photoIndex) {
    setMaterialPhotosDraft((currentPhotos) =>
      currentPhotos.filter((_photo, index) => index !== photoIndex),
    );
    setMaterialEditError("");
  }

  async function handleMaterialDetailsSave(event) {
    event.preventDefault();

    if (editingMaterialIndex === null || !onUpdateReceivingDetails) {
      return;
    }

    const updatedMaterials = materials.map((material, index) =>
      index === editingMaterialIndex
        ? {
            ...material,
            location: materialLocationDraft.trim(),
            locationPhoto: materialPhotosDraft[0] || null,
            locationPhotos: materialPhotosDraft,
          }
        : material,
    );
    const uniqueLocations = [
      ...new Set(
        updatedMaterials
          .map((material) => String(material.location || "").trim())
          .filter(Boolean),
      ),
    ];
    const poLocation =
      uniqueLocations.length === 0
        ? ""
        : uniqueLocations.length === 1
          ? uniqueLocations[0]
          : `${uniqueLocations.length} material locations`;

    setIsSavingMaterial(true);
    setMaterialEditError("");

    try {
      await onUpdateReceivingDetails(checkIn.id, {
        materials: updatedMaterials,
        poLocation,
        ...(updatedMaterials.length === 1
          ? { locationPhoto: materialPhotosDraft[0] || null }
          : {}),
      });
      resetMaterialEditor();
    } catch (error) {
      console.error("Unable to update received item:", error);
      setMaterialEditError(
        "The item could not be updated. Check the connection and try again.",
      );
    } finally {
      setIsSavingMaterial(false);
    }
  }

  function selectAssignmentType(type) {
    setAssignmentType(type);
    setAssignmentError("");

    if (type === "stock") {
      setBusinessName("");
      setSelectedCustomerId("");
      setOrderedBy("");
      setJobName("");
    }
  }

  function findMatchingCustomer(value) {
    const normalizedValue = value.trim().toLowerCase();

    if (!normalizedValue) {
      return null;
    }

    return (
      customers.find((customer) =>
        [
          customer.companyName,
          customer.name,
          customer.accountNumber,
        ]
          .filter(Boolean)
          .some(
            (customerValue) =>
              String(customerValue).trim().toLowerCase() ===
              normalizedValue,
          ),
      ) || null
    );
  }

  function handleBusinessNameChange(value) {
    const matchedCustomer = findMatchingCustomer(value);

    setBusinessName(value);
    setSelectedCustomerId(matchedCustomer?.id || "");
    setAssignmentError("");
  }

  function handleAssignmentSave(event) {
    event.preventDefault();

    if (!assignmentType) {
      setAssignmentError("Choose Customer Order or Stock.");
      return;
    }

    if (
      assignmentType === "customer" &&
      !businessName.trim()
    ) {
      setAssignmentError(
        "Enter the business or customer name.",
      );
      return;
    }

    const orderAssignment =
      assignmentType === "stock"
        ? {
            type: "stock",
            internalReference: internalReference.trim(),
            businessName: "",
            orderedBy: "",
            jobName: "",
          }
        : {
            type: "customer",
            internalReference: internalReference.trim(),
            businessName: formatCustomerName(businessName),
            customerId:
              selectedCustomerId ||
              findMatchingCustomer(businessName)?.id ||
              "",
            customerAccountNumber:
              findMatchingCustomer(businessName)?.accountNumber || "",
            orderedBy: orderedBy.trim(),
            jobName: jobName.trim(),
          };

    onUpdateAssignment(checkIn.id, orderAssignment);
    setAssignmentError("");
    setIsEditing(false);
  }

  function getAssignmentHeading() {
    if (savedAssignment?.type === "stock") {
      return "Stock";
    }

    if (savedAssignment?.type === "customer") {
      return formatCustomerName(savedAssignment.businessName);
    }

    return "Not assigned";
  }

  function getAssignmentSubheading() {
    if (savedAssignment?.type === "stock") {
      return "Capital Lumber inventory";
    }

    if (savedAssignment?.type === "customer") {
      return [
        savedAssignment.orderedBy
          ? `Ordered by ${savedAssignment.orderedBy}`
          : "",
        savedAssignment.jobName || "",
      ]
        .filter(Boolean)
        .join(" • ");
    }

    return "Link a customer or mark as stock";
  }

  function getAssignmentReferenceText() {
    if (!savedAssignment?.internalReference) {
      return "";
    }

    if (savedAssignment.type === "customer") {
      return `Order #: ${savedAssignment.internalReference}`;
    }

    return `SKU / Item # / SO#: ${savedAssignment.internalReference}`;
  }

  const visibleMaterials = materials.slice(0, 3);
  const mobileVisibleMaterials = materials.slice(0, 2);
  const hiddenMaterialCount = Math.max(
    materials.length - visibleMaterials.length,
    0,
  );
  const mobileHiddenMaterialCount = Math.max(
    materials.length - mobileVisibleMaterials.length,
    0,
  );
  const firstLocationPhotoMaterial = materials.find(
    (material) => getMaterialLocationPhotos(material).length > 0,
  );
  const firstLocationPhoto =
    firstLocationPhotoMaterial
      ? getMaterialLocationPhotos(firstLocationPhotoMaterial)[0]
      : null;
  const firstLocationPhotoUrl = getPhotoFullUrl(firstLocationPhoto);
  const legacyLocationPhotoUrl = getPhotoFullUrl(checkIn.locationPhoto);
  const locationPhoto = firstLocationPhotoUrl
    ? {
        dataUrl: firstLocationPhotoUrl,
        title: "Location Photo",
        subtitle:
          firstLocationPhotoMaterial.description ||
          "Material location",
      }
    : legacyLocationPhotoUrl
      ? {
          dataUrl: legacyLocationPhotoUrl,
          title: "Location Photo",
          subtitle:
            "Wide photo of where the material was placed",
      }
    : null;
  const isFromSouth = checkIn.sourceType === "south";
  const isFromTheirTruck = checkIn.sourceType === "theirTruck";
  const receivingTruckLabel =
    checkIn.receivingTruckLabel ||
    (checkIn.receivingTruckType === "ourTruck"
      ? "Our Truck"
      : checkIn.receivingTruckType === "theirTruck"
        ? "Their Truck"
        : "");
  const southSourceText = [
    isFromSouth ? "From South" : isFromTheirTruck ? "Their Truck PO" : "",
    isFromSouth
      ? checkIn.sourceSupplierRunVendor || ""
      : checkIn.sourceTheirTruckVendor || "",
    isFromSouth && checkIn.sourceSupplierRunDriver
      ? `Driver: ${checkIn.sourceSupplierRunDriver}`
      : "",
    isFromTheirTruck && checkIn.sourceTheirTruckOrderNumber
      ? `Order: ${checkIn.sourceTheirTruckOrderNumber}`
      : "",
  ]
    .filter(Boolean)
    .join(" • ");
  const sourceBadgeClass = isFromSouth
    ? "bg-red-50 text-[#FC2C38]"
    : "bg-blue-50 text-blue-700";
  const receivingTruckBadgeClass =
    checkIn.receivingTruckType === "ourTruck"
      ? "bg-red-50 text-[#FC2C38]"
      : checkIn.receivingTruckType === "theirTruck"
        ? "bg-blue-50 text-blue-700"
        : "bg-slate-100 text-slate-600";
  const hasMaterialDetails = materials.some(
    (material) =>
      material.location ||
      material.notes ||
      material.conditionGood === false ||
      getMaterialLocationPhotos(material).length > 0 ||
      getMaterialDamagePhotos(material).length > 0,
  );
  const materialPhotoCount = materials.reduce(
    (count, material) =>
      count +
      getMaterialLocationPhotos(material).length +
      getMaterialDamagePhotos(material).length,
    legacyLocationPhotoUrl ? 1 : 0,
  );
  const hasAnyPhoto = materialPhotoCount > 0;
  const previewPhotos = [];
  const seenPreviewPhotoUrls = new Set();

  function addPreviewPhoto(
    photo,
    title,
    subtitle,
    tone = "location",
    materialIndex = null,
  ) {
    const previewUrl = getPhotoPreviewUrl(photo);
    const fullUrl = getPhotoFullUrl(photo);

    if (!previewUrl || !fullUrl || seenPreviewPhotoUrls.has(fullUrl)) {
      return;
    }

    seenPreviewPhotoUrls.add(fullUrl);
    previewPhotos.push({
      dataUrl: fullUrl,
      previewUrl,
      title,
      subtitle,
      tone,
      materialIndex,
    });
  }

  if (legacyLocationPhotoUrl) {
    addPreviewPhoto(
      checkIn.locationPhoto,
      "PO Location Photo",
      "Wide photo of where the material was placed",
    );
  }

  materials.forEach((material, index) => {
    const materialName = material.description || `Item ${index + 1}`;

    getMaterialLocationPhotos(material).forEach((photo, photoIndex) => {
      addPreviewPhoto(
        photo,
        `Location Photo ${photoIndex + 1}`,
        materialName,
        "location",
        index,
      );
    });

    getMaterialDamagePhotos(material).forEach((photo, photoIndex) => {
      addPreviewPhoto(
        photo,
        `Damage Photo ${photoIndex + 1}`,
        materialName,
        "damage",
        index,
      );
    });
  });

  const visiblePreviewPhotos = previewPhotos.slice(0, 4);
  const hiddenPreviewPhotoCount = Math.max(
    previewPhotos.length - visiblePreviewPhotos.length,
    0,
  );

  function renderMaterialSummary(material, index, isCompact = false) {
    const badges = [
      material.location
        ? {
            label: material.location,
            tone: "neutral",
          }
        : null,
      getMaterialLocationPhotos(material).length > 0
        ? {
            label:
              getMaterialLocationPhotos(material).length === 1
                ? "Location photo"
                : `${getMaterialLocationPhotos(material).length} location photos`,
            tone: "photo",
          }
        : null,
      getMaterialDamagePhotos(material).length > 0
        ? {
            label:
              getMaterialDamagePhotos(material).length === 1
                ? "Damage photo"
                : `${getMaterialDamagePhotos(material).length} damage photos`,
            tone: "damage",
          }
        : null,
      material.notes
        ? {
            label: "Note",
            tone: "note",
          }
        : null,
    ].filter(Boolean);

    return (
      <div
        key={`${isCompact ? "mobile" : "desktop"}-${material.id || index}`}
        className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${
          isCompact ? "px-3 py-2.5" : "px-3.5 py-3"
        }`}
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-black text-slate-600">
            {index + 1}
          </span>

          <div className="min-w-0 flex-1">
            <p
              className={`font-black leading-snug text-[#0F172A] ${
                isCompact ? "text-sm" : "text-[15px]"
              }`}
            >
              {material.description || `Item ${index + 1}`}
            </p>

            {badges.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {badges.map((badge) => (
                  <span
                    key={`${material.id || index}-${badge.label}`}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-black uppercase tracking-[0.08em] ${
                      badge.tone === "damage"
                        ? "bg-red-50 text-red-700 ring-1 ring-red-100"
                        : badge.tone === "note"
                          ? "bg-amber-50 text-amber-700 ring-1 ring-amber-100"
                          : badge.tone === "photo"
                            ? "bg-blue-50 text-[#1D64C8] ring-1 ring-blue-100"
                            : "bg-slate-100 text-[#64748B]"
                    }`}
                  >
                    {badge.tone === "photo" ||
                    badge.tone === "damage" ? (
                      <Camera
                        aria-hidden="true"
                        className="h-3 w-3"
                        strokeWidth={2.5}
                      />
                    ) : null}
                    {badge.label}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {onUpdateReceivingDetails ? (
            <button
              type="button"
              onClick={() => openMaterialEditor(material, index)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-blue-200 hover:bg-blue-50 hover:text-[#1D64C8]"
              aria-label={`Edit location and photos for item ${index + 1}`}
              title="Edit location and photos"
            >
              <Pencil aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <article className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-[0_14px_40px_rgba(15,23,42,0.07)] transition hover:border-slate-300">
      <div className="border-b border-slate-100 bg-gradient-to-br from-slate-50 via-white to-white p-4 lg:p-5">
      <div className="lg:hidden">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 whitespace-nowrap text-[23px] font-black leading-none tracking-tight text-[#0F172A]">
                {checkIn.poNumber}
              </h2>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-emerald-700">
                Checked In
              </span>
            </div>

            {hasAnyPhoto ? (
              <button
                type="button"
                onClick={() =>
                  locationPhoto
                    ? setViewingPhoto(locationPhoto)
                    : setIsViewingMaterials(true)
                }
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-[0.1em] text-[#1D64C8]"
              >
                <Camera
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                  strokeWidth={2.5}
                />
                {materialPhotoCount}{" "}
                {materialPhotoCount === 1 ? "photo" : "photos"}
              </button>
            ) : null}
          </div>

          <div className="flex shrink-0 items-start text-right">
            <div>
              <p className="text-base font-black leading-tight text-[#0F172A]">
                {formatTime(checkIn.checkedInAt)}
              </p>

              <p className="mt-1 text-sm font-semibold leading-tight text-[#64748B]">
                {showFullDate
                  ? formatFullDate(checkIn.checkedInAt)
                  : formatShortDate(checkIn.checkedInAt)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-50 text-[#FC2C38]">
            <Building2
              aria-hidden="true"
              className="h-7 w-7"
              strokeWidth={2.1}
            />
          </span>

          <div className="min-w-0">
            <p className="truncate text-lg font-black leading-tight text-[#0F172A]">
              {checkIn.vendor}
            </p>

            <p className="mt-0.5 text-sm font-semibold leading-tight text-[#64748B]">
              Vendor
            </p>

            {isFromSouth || isFromTheirTruck ? (
              <p
                className={`mt-2 inline-block max-w-full rounded-full px-3 py-1 text-xs font-black uppercase leading-snug tracking-[0.12em] ${sourceBadgeClass}`}
              >
                {southSourceText}
              </p>
            ) : null}

            {receivingTruckLabel ? (
              <p
                className={`mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black uppercase leading-snug tracking-[0.12em] ${receivingTruckBadgeClass}`}
              >
                <Truck
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                  strokeWidth={2.4}
                />
                {receivingTruckLabel}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="hidden gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
        <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(150px,auto)_minmax(0,1fr)] xl:items-start xl:gap-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="whitespace-nowrap text-[30px] font-black leading-none tracking-tight text-[#0F172A]">
                {checkIn.poNumber}
              </h2>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-emerald-700">
                Checked In
              </span>
            </div>
          </div>

          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-50 text-[#FC2C38]">
              <Building2
                aria-hidden="true"
                className="h-7 w-7"
                strokeWidth={2.1}
              />
            </span>

            <div className="min-w-0">
              <p className="truncate text-lg font-black leading-tight text-[#0F172A]">
                {checkIn.vendor}
              </p>

              <p className="mt-0.5 text-sm font-semibold leading-tight text-[#64748B]">
                Vendor
              </p>

              {isFromSouth || isFromTheirTruck ? (
                <p
                  className={`mt-2 inline-block max-w-full rounded-full px-3 py-1 text-xs font-black uppercase leading-snug tracking-[0.12em] ${sourceBadgeClass}`}
                >
                  {southSourceText}
                </p>
              ) : null}

              {receivingTruckLabel ? (
                <p
                  className={`mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black uppercase leading-snug tracking-[0.12em] ${receivingTruckBadgeClass}`}
                >
                  <Truck
                    aria-hidden="true"
                    className="h-3.5 w-3.5"
                    strokeWidth={2.4}
                  />
                  {receivingTruckLabel}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-start gap-3 text-left lg:text-right">
          <Clock3
            aria-hidden="true"
            className="mt-0.5 h-6 w-6 shrink-0 text-slate-600"
            strokeWidth={2.2}
          />

          <div>
            <p className="text-lg font-black leading-tight text-[#0F172A]">
              {formatTime(checkIn.checkedInAt)}
            </p>

            <p className="mt-0.5 text-sm font-semibold leading-tight text-[#64748B]">
              {showFullDate
                ? formatFullDate(checkIn.checkedInAt)
                : formatShortDate(checkIn.checkedInAt)}
            </p>

            {hasAnyPhoto ? (
              <button
                type="button"
                onClick={() =>
                  locationPhoto
                    ? setViewingPhoto(locationPhoto)
                    : setIsViewingMaterials(true)
                }
                className="mt-2 inline-flex items-center justify-end gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-[0.1em] text-[#1D64C8]"
              >
                <Camera
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                  strokeWidth={2.5}
                />
                {materialPhotoCount}{" "}
                {materialPhotoCount === 1 ? "photo" : "photos"}
              </button>
            ) : null}
          </div>
        </div>
      </div>
      </div>

      {!isEditing ? (
        <div className="p-4 lg:p-5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-400">
                  Assignment
                </p>
                <h3 className="mt-1 text-xl font-black tracking-tight text-[#0F172A] lg:text-[21px] lg:leading-tight">
                  {getAssignmentHeading()}
                </h3>

                <p className="mt-1 text-sm font-semibold text-[#64748B] lg:text-base lg:leading-tight">
                  {getAssignmentSubheading()}
                </p>
              </div>

              {getAssignmentReferenceText() ? (
                <p
                  className={`inline-flex shrink-0 rounded-full px-3 py-1 text-xs font-black uppercase tracking-[0.1em] ${
                    savedAssignment?.type === "customer"
                      ? "bg-orange-50 text-[#B45309] ring-1 ring-orange-100"
                      : "bg-blue-50 text-[#1D64C8] ring-1 ring-blue-100"
                  }`}
                >
                  {getAssignmentReferenceText()}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-slate-200 bg-white px-3 py-3">
            <div className="grid gap-3 md:grid-cols-2 lg:gap-4">
              <button
                type="button"
                onClick={() =>
                  locationPhoto ? setViewingPhoto(locationPhoto) : null
                }
                disabled={!locationPhoto}
                className={`flex items-center gap-4 rounded-xl text-left transition disabled:cursor-default ${
                  locationPhoto
                    ? "bg-blue-50/70 px-3 py-2 hover:bg-blue-50"
                    : ""
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    locationPhoto
                      ? "bg-white text-[#1D64C8]"
                      : "bg-orange-50 text-[#E98413]"
                  }`}
                >
                  {locationPhoto ? (
                    <Camera
                      aria-hidden="true"
                      className="h-6 w-6"
                      strokeWidth={2.2}
                    />
                  ) : (
                    <MapPin
                      aria-hidden="true"
                      className="h-6 w-6"
                      fill="currentColor"
                      strokeWidth={1.8}
                    />
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#64748B] lg:hidden">
                    Location
                  </p>

                  <p className="mt-0.5 text-base font-black text-[#0F172A] lg:mt-0 lg:text-[17px] lg:leading-tight">
                    {checkIn.poLocation || "No location recorded"}
                  </p>

                  <p className="mt-0.5 hidden text-sm font-semibold leading-tight text-[#64748B] lg:block">
                    {locationPhoto ? "Location photo saved" : "Location"}
                  </p>
                </div>

                <ChevronRight
                  aria-hidden="true"
                  className={`ml-auto h-6 w-6 lg:hidden ${
                    locationPhoto
                      ? "text-[#64748B]"
                      : "text-slate-300"
                  }`}
                  strokeWidth={2.5}
                />
              </button>

              <div className="flex items-center gap-3 border-t border-[#DCE4EF] pt-3 md:border-l md:border-t-0 md:pl-5 md:pt-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#079455]">
                  <CircleCheckBig
                    aria-hidden="true"
                    className="h-6 w-6"
                    strokeWidth={2.3}
                  />
                </div>

                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#64748B] lg:hidden">
                    Checked In By
                  </p>

                  <p className="mt-0.5 text-base font-black text-[#0F172A] lg:hidden">
                    {checkIn.checkedInBy
                      ? checkIn.checkedInBy
                      : "Checked in"}
                  </p>

                  <p className="hidden text-[17px] font-black leading-tight text-[#0F172A] lg:block">
                    {checkIn.checkedInBy
                      ? `Checked in by ${checkIn.checkedInBy}`
                      : "Checked in"}
                  </p>

                  <p className="mt-0.5 text-sm font-semibold text-[#64748B] lg:leading-tight">
                    {formatTime(checkIn.checkedInAt)}
                  </p>
                </div>

                <ChevronRight
                  aria-hidden="true"
                  className="ml-auto h-6 w-6 text-[#64748B] lg:hidden"
                  strokeWidth={2.5}
                />
              </div>
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Package
                  aria-hidden="true"
                  className="h-5 w-5 text-slate-700"
                  strokeWidth={2.1}
                />

                <h3 className="text-lg font-black text-[#0F172A] lg:text-[19px] lg:leading-tight">
                  Materials
                </h3>
              </div>

              {materials.length > 0 ? (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black uppercase tracking-[0.1em] text-[#64748B]">
                  {materials.length}{" "}
                  {materials.length === 1 ? "item" : "items"}
                </span>
              ) : null}
            </div>

            {checkIn.materialsSkipped ? (
              <p className="mt-4 text-lg font-semibold text-amber-700">
                Materials skipped
              </p>
            ) : materials.length > 0 ? (
              <div className="mt-3 space-y-2">
                <div className="space-y-2 lg:hidden">
                  {mobileVisibleMaterials.map((material, index) =>
                    renderMaterialSummary(material, index, true),
                  )}
                </div>

                <div className="hidden space-y-2 lg:block">
                  {visibleMaterials.map((material, index) =>
                    renderMaterialSummary(material, index),
                  )}
                </div>

                {mobileHiddenMaterialCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setIsViewingMaterials(true)}
                    className="flex w-full items-center rounded-xl bg-white px-3 py-2 text-left text-sm font-black text-[#1D64C8] shadow-sm transition hover:text-blue-800 lg:hidden"
                  >
                    + {mobileHiddenMaterialCount} more{" "}
                    {mobileHiddenMaterialCount === 1
                      ? "item"
                      : "items"}
                    <ChevronRight
                      aria-hidden="true"
                      className="ml-auto h-6 w-6 text-[#64748B]"
                      strokeWidth={2.5}
                    />
                  </button>
                ) : null}

                {hiddenMaterialCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setIsViewingMaterials(true)}
                    className="hidden rounded-xl bg-white px-3 py-2 text-left text-sm font-black text-[#1D64C8] shadow-sm transition hover:text-blue-800 lg:block"
                  >
                    + {hiddenMaterialCount} more{" "}
                    {hiddenMaterialCount === 1
                      ? "item"
                      : "items"}
                  </button>
                ) : null}

              </div>
            ) : (
              <p className="mt-4 text-lg font-semibold text-[#64748B]">
                No materials recorded
              </p>
            )}
          </div>

          {checkIn.notes ? (
            <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-amber-700">
                Notes
              </p>

              <p className="mt-2 whitespace-pre-wrap text-base font-semibold text-amber-950">
                {checkIn.notes}
              </p>
            </div>
          ) : null}

          {previewPhotos.length > 0 ? (
            <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-400">
                    Photos
                  </p>

                  <p className="mt-1 text-sm font-bold text-slate-600">
                    {previewPhotos.length} saved{" "}
                    {previewPhotos.length === 1 ? "photo" : "photos"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsViewingMaterials(true)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-black text-[#1D64C8] shadow-sm transition hover:border-blue-200 hover:bg-blue-50"
                >
                  View all
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {visiblePreviewPhotos.map((photo, index) => (
                  <div
                    key={`${photo.dataUrl}-${index}`}
                    className="group relative overflow-hidden rounded-2xl border border-white bg-white text-left shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:ring-blue-200"
                  >
                    <button
                      type="button"
                      onClick={() => setViewingPhoto(photo)}
                      className="block w-full text-left"
                    >
                      <div className="relative">
                        <img
                          src={photo.previewUrl || photo.dataUrl}
                          alt={`${photo.title} for PO ${checkIn.poNumber}`}
                          className="h-28 w-full object-cover sm:h-32 lg:h-36"
                        />
                        <span
                          className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-[0.1em] ${
                            photo.tone === "damage"
                              ? "bg-red-50 text-red-700 ring-1 ring-red-100"
                              : "bg-blue-50 text-[#1D64C8] ring-1 ring-blue-100"
                          }`}
                        >
                          {photo.tone === "damage" ? "Damage" : "Location"}
                        </span>
                      </div>
                      <div className="px-3 py-2 pr-11">
                        <p className="truncate text-xs font-black text-slate-950">
                          {photo.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-bold text-slate-500">
                          {photo.subtitle}
                        </p>
                      </div>
                    </button>

                    {onUpdateReceivingDetails &&
                    photo.materialIndex !== null ? (
                      <button
                        type="button"
                        onClick={() =>
                          openMaterialEditor(
                            materials[photo.materialIndex],
                            photo.materialIndex,
                          )
                        }
                        className="absolute bottom-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-blue-200 hover:bg-blue-50 hover:text-[#1D64C8]"
                        aria-label={`Edit ${photo.title.toLowerCase()} for item ${photo.materialIndex + 1}`}
                        title="Edit location and photos"
                      >
                        <Pencil
                          aria-hidden="true"
                          className="h-4 w-4"
                          strokeWidth={2.4}
                        />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>

              {hiddenPreviewPhotoCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setIsViewingMaterials(true)}
                  className="mt-2 w-full rounded-2xl bg-white px-3 py-2 text-left text-sm font-black text-[#1D64C8] shadow-sm ring-1 ring-slate-200 transition hover:bg-blue-50"
                >
                  + {hiddenPreviewPhotoCount} more{" "}
                  {hiddenPreviewPhotoCount === 1 ? "photo" : "photos"}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 flex gap-2 border-t border-slate-200 pt-4 sm:justify-end">
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE4EF] bg-white px-4 py-2.5 text-sm font-black text-[#0F172A] transition hover:border-[#1D64C8] hover:bg-blue-50 hover:text-[#1D64C8] sm:flex-none"
            >
              <Pencil
                aria-hidden="true"
                className="h-5 w-5"
                strokeWidth={2.4}
              />
              Edit
            </button>

            {onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(checkIn.id)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#EF2B2D] bg-white px-4 py-2.5 text-sm font-black text-[#EF2B2D] transition hover:bg-red-50 sm:flex-none"
              >
                <Trash2
                  aria-hidden="true"
                  className="h-5 w-5"
                  strokeWidth={2.4}
                />
                Delete
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="p-4 lg:p-5">
          <form onSubmit={handleAssignmentSave}>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <p className="font-bold text-slate-900">
                  Assign PO
                </p>

                <p className="mt-0.5 text-xs text-slate-500">
                  Choose customer material or Capital Lumber stock.
                </p>
              </div>

              <button
                type="button"
                onClick={closeEditor}
                className="text-sm font-bold text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() =>
                  selectAssignmentType("customer")
                }
                className={`rounded-xl border p-4 text-left transition ${
                  assignmentType === "customer"
                    ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <p className="font-black text-slate-900">
                  Customer Order
                </p>

                <p className="mt-1 text-sm text-slate-500">
                  Link this PO to a business, person, and job.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  selectAssignmentType("stock")
                }
                className={`rounded-xl border p-4 text-left transition ${
                  assignmentType === "stock"
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <p className="font-black text-slate-900">
                  Stock
                </p>

                <p className="mt-1 text-sm text-slate-500">
                  Place this material into Capital Lumber inventory.
                </p>
              </button>
            </div>

            {assignmentType === "customer" ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div>
                  <label
                    htmlFor={`business-${checkIn.id}`}
                    className="mb-1 block text-xs font-bold text-slate-600"
                  >
                    Business / Customer
                  </label>

                  <input
                    id={`business-${checkIn.id}`}
                    type="text"
                    list={`customers-${checkIn.id}`}
                    autoComplete="off"
                    value={businessName}
                    onChange={(event) => {
                      handleBusinessNameChange(event.target.value.toUpperCase());
                    }}
                    placeholder="ABC Construction"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                  <datalist id={`customers-${checkIn.id}`}>
                    {customers.map((customer) => {
                      const label =
                        formatCustomerName(customer.companyName) ||
                        formatCustomerName(customer.name) ||
                        customer.accountNumber ||
                        "";

                      return label ? (
                        <option
                          key={customer.id}
                          value={label}
                        />
                      ) : null;
                    })}
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor={`ordered-by-${checkIn.id}`}
                    className="mb-1 block text-xs font-bold text-slate-600"
                  >
                    Ordered By
                  </label>

                  <input
                    id={`ordered-by-${checkIn.id}`}
                    type="text"
                    autoComplete="off"
                    value={orderedBy}
                    onChange={(event) =>
                      setOrderedBy(event.target.value)
                    }
                    placeholder="Mike Johnson"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`job-${checkIn.id}`}
                    className="mb-1 block text-xs font-bold text-slate-600"
                  >
                    Job / Project
                  </label>

                  <input
                    id={`job-${checkIn.id}`}
                    type="text"
                    autoComplete="off"
                    value={jobName}
                    onChange={(event) =>
                      setJobName(event.target.value)
                    }
                    placeholder="Smith Residence"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`assignment-reference-${checkIn.id}`}
                    className="mb-1 block text-xs font-bold text-slate-600"
                  >
                    Order #
                  </label>

                  <input
                    id={`assignment-reference-${checkIn.id}`}
                    type="text"
                    autoComplete="off"
                    value={internalReference}
                    onChange={(event) =>
                      setInternalReference(event.target.value)
                    }
                    placeholder="123-456"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </div>
            ) : null}

            {assignmentType === "stock" ? (
              <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
                <p className="font-bold text-blue-900">
                  This PO will be marked as Stock
                </p>

                <p className="mt-1 text-sm text-blue-700">
                  No customer, contact, or job information is
                  required.
                </p>

                <div className="mt-3">
                  <label
                    htmlFor={`stock-reference-${checkIn.id}`}
                    className="mb-1 block text-xs font-bold text-blue-900"
                  >
                    SKU / Item # / SO#
                  </label>

                  <input
                    id={`stock-reference-${checkIn.id}`}
                    type="text"
                    autoComplete="off"
                    value={internalReference}
                    onChange={(event) =>
                      setInternalReference(event.target.value)
                    }
                    placeholder="Internal reference"
                    className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
            ) : null}

            {assignmentError ? (
              <p className="mt-3 text-sm font-semibold text-red-600">
                {assignmentError}
              </p>
            ) : null}

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800"
              >
                Save Assignment
              </button>
            </div>
          </form>
        </div>
      )}

      {isViewingMaterials ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-950/45 px-3 py-4 sm:items-center sm:justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`materials-title-${checkIn.id}`}
        >
          <div className="max-h-[86vh] w-full overflow-hidden rounded-[22px] bg-white shadow-2xl sm:max-w-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#DCE4EF] px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#64748B]">
                  PO {checkIn.poNumber}
                </p>

                <h3
                  id={`materials-title-${checkIn.id}`}
                  className="mt-1 text-xl font-black text-[#0F172A]"
                >
                  All Items
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setIsViewingMaterials(false)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#DCE4EF] text-[#64748B] transition hover:border-slate-400 hover:text-[#0F172A]"
                aria-label="Close items"
              >
                <X
                  aria-hidden="true"
                  className="h-5 w-5"
                  strokeWidth={2.4}
                />
              </button>
            </div>

            <div className="max-h-[64vh] overflow-y-auto px-5 py-4">
              <div className="space-y-3">
                {materials.map((material, index) => (
                  <div
                    key={material.id || `${checkIn.id}-${index}`}
                    className="rounded-xl border border-[#DCE4EF] bg-slate-50 px-4 py-3"
                  >
                    <p className="text-xs font-black uppercase tracking-[0.16em] text-[#64748B]">
                      Item {index + 1}
                    </p>

                    <p className="mt-1 text-base font-bold leading-snug text-[#0F172A]">
                      {material.description}
                    </p>

                    {onUpdateReceivingDetails ? (
                      <button
                        type="button"
                        onClick={() => openMaterialEditor(material, index)}
                        className="mt-3 inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-black text-[#1D64C8] transition hover:bg-blue-50"
                      >
                        <Pencil aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                        Edit location &amp; photos
                      </button>
                    ) : null}

                    {material.location ? (
                      <p className="mt-2 text-sm font-semibold text-[#64748B]">
                        Location: {material.location}
                      </p>
                    ) : null}

                    {material.notes ? (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                        <p className="text-xs font-black uppercase tracking-[0.14em] text-amber-700">
                          Notes
                        </p>

                        <p className="mt-1 whitespace-pre-wrap text-sm font-semibold text-amber-950">
                          {material.notes}
                        </p>
                      </div>
                    ) : null}

                    <p
                      className={`mt-2 text-sm font-black ${
                        material.conditionGood === false
                          ? "text-red-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {material.conditionGood === false
                        ? "Damage noted"
                        : "Good condition"}
                    </p>

                    {getMaterialLocationPhotos(material).length > 0 ? (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {getMaterialLocationPhotos(material).map(
                          (photo, photoIndex) => (
                            <button
                              key={`${material.id}-location-photo-${photoIndex}`}
                              type="button"
                              onClick={() =>
                                setViewingPhoto({
                                  dataUrl: getPhotoFullUrl(photo),
                                  title: `Item ${index + 1} Location Photo ${photoIndex + 1}`,
                                  subtitle: material.description,
                                })
                              }
                              className="block w-full overflow-hidden rounded-xl border border-[#DCE4EF] bg-white text-left"
                            >
                              <img
                                src={getPhotoPreviewUrl(photo)}
                                alt={`Location ${photoIndex + 1} for item ${index + 1}`}
                                className="h-32 w-full object-cover sm:h-44 lg:h-56"
                              />

                              <span className="block px-3 py-2 text-sm font-black text-[#1D64C8]">
                                View location photo {photoIndex + 1}
                              </span>
                            </button>
                          ),
                        )}
                      </div>
                    ) : null}

                    {getMaterialDamagePhotos(material).length > 0 ? (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {getMaterialDamagePhotos(material).map(
                          (photo, photoIndex) => (
                            <button
                              key={`${material.id}-damage-photo-${photoIndex}`}
                              type="button"
                              onClick={() =>
                                setViewingPhoto({
                                  dataUrl: getPhotoFullUrl(photo),
                                  title: `Item ${index + 1} Damage Photo ${photoIndex + 1}`,
                                  subtitle: material.description,
                                })
                              }
                              className="block w-full overflow-hidden rounded-xl border border-red-200 bg-white text-left"
                            >
                              <img
                                src={getPhotoPreviewUrl(photo)}
                                alt={`Damage ${photoIndex + 1} for item ${index + 1}`}
                                className="h-32 w-full object-cover sm:h-44 lg:h-56"
                              />

                              <span className="block px-3 py-2 text-sm font-black text-red-700">
                                View damage photo {photoIndex + 1}
                              </span>
                            </button>
                          ),
                        )}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {viewingPhoto?.dataUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`photo-title-${checkIn.id}`}
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-[22px] bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#DCE4EF] px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#64748B]">
                  PO {checkIn.poNumber}
                </p>

                <h3
                  id={`photo-title-${checkIn.id}`}
                  className="mt-1 text-xl font-black text-[#0F172A]"
                >
                  {viewingPhoto.title || "Location Photo"}
                </h3>

                {viewingPhoto.subtitle ? (
                  <p className="mt-1 text-sm font-semibold text-[#64748B]">
                    {viewingPhoto.subtitle}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => setViewingPhoto(null)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#DCE4EF] text-[#64748B] transition hover:border-slate-400 hover:text-[#0F172A]"
                aria-label="Close location photo"
              >
                <X
                  aria-hidden="true"
                  className="h-5 w-5"
                  strokeWidth={2.4}
                />
              </button>
            </div>

            <div className="max-h-[74vh] overflow-auto bg-slate-950">
              <img
                src={viewingPhoto.dataUrl}
                alt={`Material location for PO ${checkIn.poNumber}`}
                className="h-auto w-full"
              />
            </div>
          </div>
        </div>
      ) : null}

      {editingMaterialIndex !== null ? (
        <div
          className="fixed inset-0 z-[60] flex items-end bg-slate-950/55 px-3 py-4 sm:items-center sm:justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`edit-material-title-${checkIn.id}`}
        >
          <form
            onSubmit={handleMaterialDetailsSave}
            className="max-h-[90vh] w-full overflow-hidden rounded-[24px] bg-white shadow-2xl sm:max-w-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                  PO {checkIn.poNumber} · Item {editingMaterialIndex + 1}
                </p>
                <h3
                  id={`edit-material-title-${checkIn.id}`}
                  className="mt-1 text-xl font-black text-[#0F172A]"
                >
                  Update location &amp; photos
                </h3>
                <p className="mt-1 truncate text-sm font-semibold text-[#64748B]">
                  {materials[editingMaterialIndex]?.description ||
                    `Item ${editingMaterialIndex + 1}`}
                </p>
              </div>

              <button
                type="button"
                onClick={closeMaterialEditor}
                disabled={isUploadingMaterialPhotos || isSavingMaterial}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:border-slate-400 hover:text-slate-950 disabled:opacity-50"
                aria-label="Close received item editor"
              >
                <X aria-hidden="true" className="h-5 w-5" strokeWidth={2.4} />
              </button>
            </div>

            <div className="max-h-[68vh] overflow-y-auto px-5 py-5">
              <label
                htmlFor={`material-location-${checkIn.id}`}
                className="block text-xs font-black uppercase tracking-[0.14em] text-slate-500"
              >
                Yard location
              </label>
              <div className="relative mt-2">
                <MapPin
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[#FC2C38]"
                  strokeWidth={2.3}
                />
                <input
                  id={`material-location-${checkIn.id}`}
                  type="text"
                  value={materialLocationDraft}
                  onChange={(event) => {
                    setMaterialLocationDraft(event.target.value);
                    setMaterialEditError("");
                  }}
                  placeholder="Example: Inner Yard · Tall Bin 2"
                  className="w-full rounded-xl border border-slate-300 py-3 pl-11 pr-3 text-base font-bold text-slate-950 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                    Location photos
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-500">
                    {materialPhotosDraft.length} of {MAX_RECEIVING_PHOTOS_PER_MATERIAL} saved
                  </p>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-black text-white transition hover:bg-slate-800">
                  <Upload aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                  {isUploadingMaterialPhotos ? "Uploading…" : "Add photos"}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    disabled={
                      isUploadingMaterialPhotos ||
                      isSavingMaterial ||
                      materialPhotosDraft.length >=
                        MAX_RECEIVING_PHOTOS_PER_MATERIAL
                    }
                    onChange={handleMaterialPhotoFiles}
                    className="sr-only"
                  />
                </label>
              </div>

              {materialPhotosDraft.length > 0 ? (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {materialPhotosDraft.map((photo, photoIndex) => (
                    <div
                      key={`${getPhotoFullUrl(photo)}-${photoIndex}`}
                      className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"
                    >
                      <img
                        src={getPhotoPreviewUrl(photo)}
                        alt={`Updated location ${photoIndex + 1}`}
                        className="h-32 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeMaterialLocationPhoto(photoIndex)}
                        disabled={isUploadingMaterialPhotos || isSavingMaterial}
                        className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-red-600 shadow-md transition hover:bg-red-50 disabled:opacity-50"
                        aria-label={`Remove location photo ${photoIndex + 1}`}
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-7 text-center">
                  <Camera aria-hidden="true" className="mx-auto h-7 w-7 text-slate-400" strokeWidth={2.1} />
                  <p className="mt-2 text-sm font-bold text-slate-500">
                    No location photos saved for this item.
                  </p>
                </div>
              )}

              {materialEditError ? (
                <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-bold text-red-700">
                  {materialEditError}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 px-5 py-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeMaterialEditor}
                disabled={isUploadingMaterialPhotos || isSavingMaterial}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUploadingMaterialPhotos || isSavingMaterial}
                className="rounded-xl bg-[#FC2C38] px-5 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-red-600 disabled:cursor-wait disabled:opacity-60"
              >
                {isSavingMaterial ? "Saving…" : "Save item updates"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </article>
  );
}
