import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock3,
  Hammer,
  MapPin,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  Truck,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import PageContainer from "../components/PageContainer";
import { isDeliveryComplete } from "../utils/deliveryStatus";
import { getFirebaseErrorMessage } from "../utils/firebaseErrorMessages";
import { createId } from "../utils/idHelpers";
import { isAssignedOpenSupplierRun } from "../utils/supplierRunStatus";
import {
  hideTeamBoardMember,
  saveTeamBoardMember,
  subscribeToTeamBoardMembers,
} from "../utils/teamBoardMemberStorage";

const teamBoardRoleOptions = [
  { value: "driver", label: "Driver" },
  { value: "yard", label: "Yard" },
  { value: "both", label: "Driver + Yard" },
];

const teamBoardRoleLabels = Object.fromEntries(
  teamBoardRoleOptions.map((option) => [option.value, option.label]),
);

const preferredTeamBoardOrder = {
  driver: ["Pete", "Michael", "Nolan"],
  yard: ["Chad", "Cannon", "Travis"],
};

const teamBoardRowClasses = [
  "lg:row-start-2",
  "lg:row-start-3",
  "lg:row-start-4",
  "lg:row-start-5",
  "lg:row-start-6",
  "lg:row-start-7",
  "lg:row-start-8",
  "lg:row-start-9",
  "lg:row-start-10",
  "lg:row-start-11",
  "lg:row-start-12",
  "lg:row-start-13",
];

const assignmentStyles = {
  delivery: {
    label: "Delivery",
    icon: Truck,
    badge: "bg-emerald-100 text-emerald-800",
    border: "border-emerald-200 bg-emerald-50/40",
    iconStyle: "bg-emerald-600 text-white",
  },
  south: {
    label: "South",
    icon: MapPin,
    badge: "bg-blue-100 text-blue-800",
    border: "border-blue-200 bg-blue-50/40",
    iconStyle: "bg-blue-600 text-white",
  },
  yard: {
    label: "Yard work",
    icon: ClipboardList,
    badge: "bg-amber-100 text-amber-900",
    border: "border-amber-200 bg-amber-50/40",
    iconStyle: "bg-amber-500 text-white",
  },
  build: {
    label: "Build",
    icon: Hammer,
    badge: "bg-violet-100 text-violet-800",
    border: "border-violet-200 bg-violet-50/50",
    iconStyle: "bg-violet-600 text-white",
  },
  checkin: {
    label: "Check-in",
    icon: PackageCheck,
    badge: "bg-cyan-100 text-cyan-900",
    border: "border-cyan-200 bg-cyan-50/50",
    iconStyle: "bg-cyan-600 text-white",
  },
};

function getLocalDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatToday(date = new Date()) {
  return date.toLocaleDateString([], {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function getDateFromValue(value) {
  if (!value) return null;
  if (typeof value?.toDate === "function") return value.toDate();
  if (Number.isFinite(Number(value?.seconds))) {
    return new Date(Number(value.seconds) * 1000);
  }

  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getFirstValidDate(...values) {
  for (const value of values) {
    const date = getDateFromValue(value);
    if (date) return date;
  }
  return null;
}

function getLatestSupplierRunPickupDate(supplierRun) {
  const pickupDates = (Array.isArray(supplierRun?.items)
    ? supplierRun.items
    : []
  )
    .map((item) => getDateFromValue(item?.pickedUpAt))
    .filter(Boolean)
    .sort((firstDate, secondDate) => secondDate.getTime() - firstDate.getTime());

  return pickupDates[0] || null;
}

function formatHistoryTime(date) {
  if (!date) return "Completed today";
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatAssignmentDateTime(value) {
  const date = getDateFromValue(value);
  if (!date) return "";

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getCheckInMaterials(checkIn) {
  if (Array.isArray(checkIn?.materials)) return checkIn.materials;
  if (Array.isArray(checkIn?.items)) return checkIn.items;
  return [];
}

function getCheckInMaterialLabel(material, index) {
  const description = String(
    material?.description ||
      material?.itemDescription ||
      material?.name ||
      material?.itemNumber ||
      `Item ${index + 1}`,
  ).trim();
  const quantity = String(
    material?.receivedQuantity ||
      material?.quantityReceived ||
      material?.quantity ||
      material?.qty ||
      "",
  ).trim();

  return [quantity ? `Qty ${quantity}` : "", description]
    .filter(Boolean)
    .join(" · ");
}

function getCheckInMaterialSummary(checkIn) {
  const materials = getCheckInMaterials(checkIn);
  if (!materials.length) return "Material received";

  const firstMaterial = getCheckInMaterialLabel(materials[0], 0);
  const additionalCount = materials.length - 1;
  return additionalCount > 0
    ? `${firstMaterial} · +${additionalCount} more`
    : firstMaterial;
}

function normalizeName(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function namesMatch(firstValue, secondValue) {
  const firstName = String(firstValue || "").trim();
  const secondName = String(secondValue || "").trim();
  const firstKey = normalizeName(firstName);
  const secondKey = normalizeName(secondName);

  if (!firstKey || !secondKey) return false;
  if (firstKey === secondKey) return true;

  const firstShortKey = normalizeName(firstName.split(/\s+/)[0]);
  const secondShortKey = normalizeName(secondName.split(/\s+/)[0]);
  const firstIsShortName = firstName.split(/\s+/).filter(Boolean).length === 1;
  const secondIsShortName = secondName.split(/\s+/).filter(Boolean).length === 1;

  return Boolean(
    firstShortKey &&
      secondShortKey &&
      (firstShortKey === secondKey ||
        secondShortKey === firstKey ||
        ((firstIsShortName || secondIsShortName) &&
          firstShortKey === secondShortKey)),
  );
}

function getTeamBoardGroup(member) {
  if (
    preferredTeamBoardOrder.driver.some((preferredName) =>
      namesMatch(member?.name, preferredName),
    )
  ) {
    return "driver";
  }
  if (
    preferredTeamBoardOrder.yard.some((preferredName) =>
      namesMatch(member?.name, preferredName),
    )
  ) {
    return "yard";
  }
  return ["driver", "both"].includes(member?.teamBoardRole)
    ? "driver"
    : "yard";
}

function getPreferredTeamBoardPosition(member) {
  const group = getTeamBoardGroup(member);
  const preferredNames = preferredTeamBoardOrder[group];
  const preferredIndex = preferredNames.findIndex((preferredName) =>
    namesMatch(member?.name, preferredName),
  );
  return preferredIndex === -1 ? preferredNames.length : preferredIndex;
}

function getDeliveryDriverNames(delivery) {
  return [
    ...(Array.isArray(delivery?.drivers) ? delivery.drivers : []),
    ...(Array.isArray(delivery?.dispatchAssignments)
      ? delivery.dispatchAssignments.map((assignment) => assignment?.driver)
      : []),
    delivery?.driver,
  ]
    .map((driver) => String(driver || "").trim())
    .filter(Boolean)
    .filter(
      (driver, index, drivers) =>
        drivers.findIndex((candidate) => namesMatch(candidate, driver)) === index,
    );
}

function getDeliveryTime(delivery) {
  return String(
    delivery?.deliveryTimeSlot ||
      delivery?.driverTargetArrivalTime ||
      "Time not set",
  ).trim();
}

function resolveEmployeeName(name, rosterNames, employeeAliasMap) {
  const rawName = String(name || "").trim();
  const canonicalName =
    employeeAliasMap?.[normalizeName(rawName)] || rawName;
  return (
    rosterNames.find(
      (rosterName) =>
        namesMatch(rosterName, canonicalName) || namesMatch(rosterName, rawName),
    ) || canonicalName
  );
}

function isOrderBuildComplete(orderBuild) {
  const status = String(orderBuild?.status || "").toLowerCase();
  return Boolean(
    orderBuild?.completedAt ||
      ["complete", "completed", "delivered", "received"].includes(status),
  );
}

function getOrderBuildItems(orderBuild) {
  const items = [
    ...(Array.isArray(orderBuild?.waitingItems) ? orderBuild.waitingItems : []),
    ...(Array.isArray(orderBuild?.stockItems) ? orderBuild.stockItems : []),
    ...(Array.isArray(orderBuild?.items) ? orderBuild.items : []),
  ];
  const seenItems = new Set();
  return items.filter((item) => {
    const itemKey = String(
      item?.id ||
        item?.itemId ||
        item?.itemNumber ||
        `${item?.description || item?.name || "item"}-${item?.quantity || ""}`,
    );
    if (seenItems.has(itemKey)) return false;
    seenItems.add(itemKey);
    return true;
  });
}

function getOrderBuildAssignee(orderBuild) {
  return String(
    orderBuild?.assignedBuilderName ||
      orderBuild?.teamBoardAssignedTo ||
      orderBuild?.builderName ||
      "",
  ).trim();
}

function getOrderBuildCustomer(orderBuild) {
  return String(
    orderBuild?.businessName || orderBuild?.customerName || "Customer order",
  ).trim();
}

function getOrderBuildLabel(orderBuild) {
  return `#${orderBuild?.orderNumber || orderBuild?.id || "—"} · ${getOrderBuildCustomer(orderBuild)}`;
}

function AssignmentRow({ assignment, children }) {
  const style = assignmentStyles[assignment.type];
  const Icon = style.icon;

  return (
    <div className={`rounded-2xl border p-3 ${style.border}`}>
      <div className="flex items-start gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.iconStyle}`}
        >
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="truncate text-base font-black text-slate-950">
              {assignment.title}
            </p>
            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] ${style.badge}`}
            >
              {style.label}
            </span>
          </div>
          <p className="mt-1 text-sm font-bold text-slate-600">
            {assignment.subtitle}
          </p>
          {assignment.detail ? (
            <p className="mt-1 truncate text-xs font-semibold text-slate-500">
              {assignment.detail}
            </p>
          ) : null}
          {assignment.assignedAt ? (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] font-black text-slate-500">
              <Clock3 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Assigned {formatAssignmentDateTime(assignment.assignedAt)}
              </span>
            </p>
          ) : null}
        </div>
      </div>
      {children ? (
        <div className="mt-3 border-t border-slate-200/80 pt-3">{children}</div>
      ) : null}
    </div>
  );
}

/**
 * @param {{
 *   employeeNames?: string[];
 *   deliveries?: Record<string, any>[];
 *   supplierRuns?: Record<string, any>[];
 *   checkIns?: Record<string, any>[];
 *   yardTasks?: Record<string, any>[];
 *   orderBuilds?: Record<string, any>[];
 *   employeeAliasMap?: Record<string, string>;
 *   currentUser?: Record<string, any>;
 *   onPageChange?: Function;
 *   onSaveOrderBuild?: Function;
 *   onSaveTask?: Function;
 * }} props
 */
export default function YardTeamBoardPage({
  employeeNames = [],
  deliveries = [],
  supplierRuns = [],
  checkIns = [],
  yardTasks = [],
  orderBuilds = [],
  employeeAliasMap = {},
  currentUser,
  onPageChange,
  onSaveOrderBuild,
  onSaveTask,
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchValue, setSearchValue] = useState("");
  const [expandedHistoryMemberKey, setExpandedHistoryMemberKey] = useState("");
  const [teamBoardMembers, setTeamBoardMembers] = useState([]);
  const [memberError, setMemberError] = useState("");
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [isSavingMember, setIsSavingMember] = useState(false);
  const [buildAssignmentMemberKey, setBuildAssignmentMemberKey] = useState("");
  const [buildSearchValue, setBuildSearchValue] = useState("");
  const [buildActionError, setBuildActionError] = useState("");
  const [savingBuildId, setSavingBuildId] = useState("");
  const [taskAssignmentMemberKey, setTaskAssignmentMemberKey] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskOrderValue, setTaskOrderValue] = useState("");
  const [taskActionError, setTaskActionError] = useState("");
  const [savingTaskId, setSavingTaskId] = useState("");
  const [memberForm, setMemberForm] = useState({
    fullName: "",
    teamBoardRole: "yard",
  });
  const today = useMemo(() => new Date(), []);
  const todayValue = getLocalDateValue(today);

  useEffect(
    () =>
      subscribeToTeamBoardMembers(setTeamBoardMembers, (loadError) => {
        setMemberError(getFirebaseErrorMessage(loadError));
      }),
    [],
  );

  function openAddMemberModal() {
    setEditingMember(null);
    setMemberForm({ fullName: "", teamBoardRole: "yard" });
    setMemberError("");
    setIsMemberModalOpen(true);
  }

  function openEditMemberModal(member) {
    setEditingMember(member.boardMember);
    setMemberForm({
      fullName: member.name,
      teamBoardRole: member.teamBoardRole || "yard",
    });
    setMemberError("");
    setIsMemberModalOpen(true);
  }

  function closeMemberModal() {
    if (isSavingMember) return;
    setIsMemberModalOpen(false);
    setEditingMember(null);
    setMemberError("");
  }

  async function handleSaveMember(event) {
    event.preventDefault();
    const fullName = memberForm.fullName.trim();
    if (!fullName) {
      setMemberError("Enter the employee's full name.");
      return;
    }

    const existingMember = teamBoardMembers.find((member) =>
      namesMatch(member?.fullName, fullName),
    );

    setIsSavingMember(true);
    setMemberError("");
    try {
      await saveTeamBoardMember(
        {
          ...(existingMember || {}),
          ...(editingMember || {}),
          fullName,
          teamBoardRole: memberForm.teamBoardRole,
          isActive: true,
        },
        currentUser,
      );
      setIsMemberModalOpen(false);
      setEditingMember(null);
    } catch (saveError) {
      setMemberError(getFirebaseErrorMessage(saveError));
    } finally {
      setIsSavingMember(false);
    }
  }

  async function handleRemoveMember() {
    if (!editingMember) return;
    setIsSavingMember(true);
    setMemberError("");
    try {
      await hideTeamBoardMember(editingMember, currentUser);
      setIsMemberModalOpen(false);
      setEditingMember(null);
    } catch (saveError) {
      setMemberError(getFirebaseErrorMessage(saveError));
    } finally {
      setIsSavingMember(false);
    }
  }

  const openBuilds = useMemo(
    () =>
      orderBuilds.filter((orderBuild) => {
        const status = String(orderBuild?.status || "").toLowerCase();
        return (
          !isOrderBuildComplete(orderBuild) &&
          status !== "archived" &&
          orderBuild?.isArchived !== true
        );
      }),
    [orderBuilds],
  );

  const unassignedBuilds = useMemo(
    () => openBuilds.filter((orderBuild) => !getOrderBuildAssignee(orderBuild)),
    [openBuilds],
  );

  const orderOptions = useMemo(() => {
    const seenOrders = new Set();
    return orderBuilds.filter((orderBuild) => {
      const orderKey = String(orderBuild?.orderNumber || orderBuild?.id || "")
        .trim()
        .toLowerCase();
      if (!orderKey || seenOrders.has(orderKey)) return false;
      seenOrders.add(orderKey);
      return true;
    });
  }, [orderBuilds]);

  async function saveBuildUpdate(orderBuild, updates) {
    if (!orderBuild?.id || typeof onSaveOrderBuild !== "function") {
      setBuildActionError("This order build cannot be updated right now.");
      return false;
    }

    setSavingBuildId(orderBuild.id);
    setBuildActionError("");
    try {
      await onSaveOrderBuild({ ...orderBuild, ...updates });
      return true;
    } catch (saveError) {
      setBuildActionError(getFirebaseErrorMessage(saveError));
      return false;
    } finally {
      setSavingBuildId("");
    }
  }

  async function handleAssignBuild(member) {
    const searchKey = buildSearchValue.trim().toLowerCase();
    const matchedBuild = unassignedBuilds.find((orderBuild) => {
      const orderNumber = String(orderBuild?.orderNumber || "").toLowerCase();
      const id = String(orderBuild?.id || "").toLowerCase();
      const label = getOrderBuildLabel(orderBuild).toLowerCase();
      return (
        searchKey === label ||
        searchKey === orderNumber ||
        searchKey === `#${orderNumber}` ||
        searchKey === id
      );
    });

    if (!matchedBuild) {
      setBuildActionError("Choose an existing open order from the list.");
      return;
    }

    const assignedAt = new Date().toISOString();
    const didSave = await saveBuildUpdate(matchedBuild, {
      assignedBuilderName: member.name,
      teamBoardAssignedTo: member.name,
      teamBoardBuildStatus: "building",
      teamBoardAssignedAt: assignedAt,
      teamBoardAssignedBy: currentUser || null,
      teamBoardStatusUpdatedAt: assignedAt,
    });

    if (didSave) {
      setBuildAssignmentMemberKey("");
      setBuildSearchValue("");
    }
  }

  async function handleBuildStatus(orderBuild, nextStatus) {
    const now = new Date().toISOString();
    const updates = {
      teamBoardBuildStatus: nextStatus,
      teamBoardStatusUpdatedAt: now,
    };

    if (nextStatus === "waiting_material") {
      updates.teamBoardWaitingAt = now;
    }
    if (nextStatus === "building") {
      updates.teamBoardWaitingAt = "";
    }
    if (nextStatus === "complete") {
      updates.status = "complete";
      updates.completedAt = now;
      updates.completedBy = currentUser || null;
      updates.teamBoardCompletedAt = now;
    }

    await saveBuildUpdate(orderBuild, updates);
  }

  async function handleUnassignBuild(orderBuild) {
    const now = new Date().toISOString();
    await saveBuildUpdate(orderBuild, {
      assignedBuilderName: "",
      teamBoardAssignedTo: "",
      teamBoardBuildStatus: "",
      teamBoardUnassignedAt: now,
      teamBoardStatusUpdatedAt: now,
    });
  }

  function getTaskOrderDetails() {
    const rawValue = taskOrderValue.trim();
    if (!rawValue) return { orderNumber: "", orderBuild: null };

    const normalizedValue = rawValue.toLowerCase();
    const matchedOrder = orderOptions.find((orderBuild) => {
      const orderNumber = String(orderBuild?.orderNumber || "").trim();
      return (
        normalizedValue === getOrderBuildLabel(orderBuild).toLowerCase() ||
        normalizedValue === orderNumber.toLowerCase() ||
        normalizedValue === `#${orderNumber.toLowerCase()}`
      );
    });

    return {
      orderNumber: String(
        matchedOrder?.orderNumber || rawValue.replace(/^#/, ""),
      ).trim(),
      orderBuild: matchedOrder || null,
    };
  }

  async function handleAssignTask(member) {
    const title = taskTitle.trim();
    if (!title) {
      setTaskActionError("Enter the task, such as Load Dodge.");
      return;
    }
    if (typeof onSaveTask !== "function") {
      setTaskActionError("Tasks cannot be saved right now.");
      return;
    }

    const { orderNumber, orderBuild } = getTaskOrderDetails();
    const createdAt = new Date().toISOString();
    const taskId = createId();
    setSavingTaskId(taskId);
    setTaskActionError("");
    try {
      await onSaveTask({
        id: taskId,
        title,
        priority: 3,
        area: "Yard",
        assignedTo: member.name,
        notes: orderNumber
          ? `Order #${orderNumber}${orderBuild ? ` · ${getOrderBuildCustomer(orderBuild)}` : ""}`
          : "",
        orderNumber,
        orderBuildId: orderBuild?.id || "",
        customerName: orderBuild ? getOrderBuildCustomer(orderBuild) : "",
        status: "open",
        teamBoardTaskStatus: "working",
        assignedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
        createdById: currentUser?.uid || currentUser?.id || "",
        createdByName: currentUser?.name || currentUser?.displayName || "",
        createdByEmail: currentUser?.email || "",
        source: "team-board",
      });
      setTaskAssignmentMemberKey("");
      setTaskTitle("");
      setTaskOrderValue("");
    } catch (saveError) {
      setTaskActionError(getFirebaseErrorMessage(saveError));
    } finally {
      setSavingTaskId("");
    }
  }

  async function handleTaskStatus(yardTask, nextStatus) {
    if (!yardTask?.id || typeof onSaveTask !== "function") {
      setTaskActionError("This task cannot be updated right now.");
      return;
    }

    const now = new Date().toISOString();
    const updates = {
      ...yardTask,
      teamBoardTaskStatus: nextStatus,
      updatedAt: now,
    };
    if (nextStatus === "complete") {
      updates.status = "complete";
      updates.completedAt = now;
      updates.completedById = currentUser?.uid || currentUser?.id || "";
      updates.completedByName = currentUser?.name || currentUser?.displayName || "";
      updates.completedByEmail = currentUser?.email || "";
    }

    setSavingTaskId(yardTask.id);
    setTaskActionError("");
    try {
      await onSaveTask(updates);
    } catch (saveError) {
      setTaskActionError(getFirebaseErrorMessage(saveError));
    } finally {
      setSavingTaskId("");
    }
  }

  const teamMembers = useMemo(() => {
    const rosterNames = [];

    function addRosterName(value) {
      const name = String(value || "").trim();
      if (!name || rosterNames.some((candidate) => namesMatch(candidate, name))) {
        return;
      }
      rosterNames.push(name);
    }

    teamBoardMembers
      .filter((member) => member?.isActive !== false)
      .forEach((member) => addRosterName(member?.fullName));

    const assignmentMap = new Map();

    function addAssignment(employeeName, assignment) {
      const resolvedName = resolveEmployeeName(
        employeeName,
        rosterNames,
        employeeAliasMap,
      );
      const employeeKey = normalizeName(resolvedName);
      if (!employeeKey) return;
      const assignments = assignmentMap.get(employeeKey) || [];
      assignmentMap.set(employeeKey, [...assignments, assignment]);
    }

    deliveries
      .filter(
        (delivery) =>
          delivery?.deliveryDate === todayValue && !isDeliveryComplete(delivery),
      )
      .forEach((delivery) => {
        const truck = String(delivery?.vehicleTitle || "Truck not set").trim();
        getDeliveryDriverNames(delivery).forEach((driverName) => {
          addAssignment(driverName, {
            id: `delivery-${delivery.id}-${normalizeName(driverName)}`,
            type: "delivery",
            title: `Delivering ${delivery?.customerName || "customer order"}`,
            subtitle: `Order #${delivery?.orderNumber || "—"} · ${getDeliveryTime(delivery)} · ${truck}`,
            detail: delivery?.address || "Delivery address not entered",
          });
        });
      });

    supplierRuns
      .filter(
        (supplierRun) =>
          supplierRun?.scheduledDate === todayValue &&
          isAssignedOpenSupplierRun(supplierRun),
      )
      .forEach((supplierRun) => {
        addAssignment(supplierRun.driver, {
          id: `south-${supplierRun.id}`,
          type: "south",
          title: `South pickup · ${supplierRun?.vendor || "Vendor"}`,
          subtitle: `PO ${supplierRun?.poNumber || "—"} · ${supplierRun?.vehicleTitle || "Truck not set"}`,
          detail:
            supplierRun?.customerName ||
            supplierRun?.supplierAddress ||
            "Supplier pickup",
        });
      });

    yardTasks
      .filter((task) => task?.status !== "complete" && task?.assignedTo)
      .forEach((task) => {
        addAssignment(task.assignedTo, {
          id: `yard-${task.id}`,
          taskId: task.id,
          taskRecord: task,
          taskStatus:
            task?.teamBoardTaskStatus === "waiting_material"
              ? "waiting_material"
              : "working",
          assignedAt: task?.assignedAt || task?.createdAt,
          type: "yard",
          title: task?.title || "Yard task",
          subtitle: task?.orderNumber
            ? `Order #${task.orderNumber}${task?.customerName ? ` · ${task.customerName}` : ""}`
            : `${task?.area || "Yard"} · Priority ${Number(task?.priority) || 1}`,
          detail:
            task?.teamBoardTaskStatus === "waiting_material"
              ? "Waiting on material"
              : task?.notes || "Active yard assignment",
        });
      });

    openBuilds
      .filter((orderBuild) => getOrderBuildAssignee(orderBuild))
      .forEach((orderBuild) => {
        const buildStatus =
          orderBuild?.teamBoardBuildStatus === "waiting_material"
            ? "waiting_material"
            : "building";
        const itemCount = getOrderBuildItems(orderBuild).length;
        addAssignment(getOrderBuildAssignee(orderBuild), {
          id: `build-${orderBuild.id}`,
          buildId: orderBuild.id,
          buildRecord: orderBuild,
          buildStatus,
          assignedAt:
            orderBuild?.teamBoardAssignedAt ||
            orderBuild?.teamBoardStatusUpdatedAt ||
            orderBuild?.updatedAt,
          type: "build",
          title: `Build order #${orderBuild?.orderNumber || "—"}`,
          subtitle: `${getOrderBuildCustomer(orderBuild)} · ${itemCount} material line${itemCount === 1 ? "" : "s"}`,
          detail:
            buildStatus === "waiting_material"
              ? "Waiting on material"
              : "Build in progress",
        });
      });

    const priority = { delivery: 0, south: 1, build: 2, yard: 3 };

    return rosterNames
      .map((name) => {
        const resolvedName = resolveEmployeeName(name, rosterNames, employeeAliasMap);
        const assignments = [...(assignmentMap.get(normalizeName(resolvedName)) || [])]
          .sort(
            (firstAssignment, secondAssignment) =>
              priority[firstAssignment.type] - priority[secondAssignment.type],
          );
        return {
          key: normalizeName(resolvedName),
          name: resolvedName,
          boardMember: teamBoardMembers.find((member) =>
            namesMatch(member?.fullName, resolvedName),
          ),
          teamBoardRole:
            teamBoardMembers.find((member) =>
              namesMatch(member?.fullName, resolvedName),
            )?.teamBoardRole || "yard",
          assignments,
          isWorking: assignments.length > 0,
          primaryType: assignments[0]?.type || "available",
        };
      })
      .filter(
        (teamMember, index, team) =>
          team.findIndex((candidate) => candidate.key === teamMember.key) === index,
      )
      .sort((firstMember, secondMember) => {
        if (firstMember.isWorking !== secondMember.isWorking) {
          return firstMember.isWorking ? -1 : 1;
        }
        return firstMember.name.localeCompare(secondMember.name, undefined, {
          sensitivity: "base",
        });
      });
  }, [
    deliveries,
    employeeAliasMap,
    openBuilds,
    supplierRuns,
    teamBoardMembers,
    todayValue,
    yardTasks,
  ]);

  const counts = useMemo(
    () => ({
      total: teamMembers.length,
      working: teamMembers.filter((member) => member.isWorking).length,
      delivery: teamMembers.filter((member) =>
        member.assignments.some((assignment) => assignment.type === "delivery"),
      ).length,
      south: teamMembers.filter((member) =>
        member.assignments.some((assignment) => assignment.type === "south"),
      ).length,
      yard: teamMembers.filter((member) =>
        member.assignments.some((assignment) =>
          ["yard", "build"].includes(assignment.type),
        ),
      ).length,
      available: teamMembers.filter((member) => !member.isWorking).length,
    }),
    [teamMembers],
  );

  const visibleMembers = useMemo(() => {
    const query = searchValue.trim().toLowerCase();
    return teamMembers
      .filter((member) => {
        if (statusFilter === "working" && !member.isWorking) return false;
        if (statusFilter === "available" && member.isWorking) return false;
        if (!query) return true;
        return [
          member.name,
          teamBoardRoleLabels[member.teamBoardRole],
          ...member.assignments.flatMap((assignment) => [
            assignment.title,
            assignment.subtitle,
            assignment.detail,
          ]),
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      })
      .sort((firstMember, secondMember) => {
        const firstGroup = getTeamBoardGroup(firstMember);
        const secondGroup = getTeamBoardGroup(secondMember);
        if (firstGroup !== secondGroup) return firstGroup === "driver" ? -1 : 1;

        const preferredDifference =
          getPreferredTeamBoardPosition(firstMember) -
          getPreferredTeamBoardPosition(secondMember);
        if (preferredDifference !== 0) return preferredDifference;

        return firstMember.name.localeCompare(secondMember.name, undefined, {
          sensitivity: "base",
        });
      });
  }, [searchValue, statusFilter, teamMembers]);

  const todaysHistory = useMemo(() => {
    const rosterNames = teamMembers.map((member) => member.name);
    const historyEntries = [];

    function addHistoryEntry(employeeName, historyEntry) {
      const resolvedName = resolveEmployeeName(
        employeeName,
        rosterNames,
        employeeAliasMap,
      );
      if (!rosterNames.some((rosterName) => namesMatch(rosterName, resolvedName))) {
        return;
      }

      historyEntries.push({
        ...historyEntry,
        employeeName: resolvedName,
        completedTime: formatHistoryTime(historyEntry.completedAt),
        completedSortValue: historyEntry.completedAt?.getTime?.() || 0,
      });
    }

    deliveries
      .filter(isDeliveryComplete)
      .forEach((delivery) => {
        const completedAt = getFirstValidDate(
          delivery?.deliveredAt,
          delivery?.completedAt,
          delivery?.deliveryDate,
        );
        if (!completedAt || getLocalDateValue(completedAt) !== todayValue) return;

        getDeliveryDriverNames(delivery).forEach((driverName) => {
          addHistoryEntry(driverName, {
            id: `history-delivery-${delivery.id}-${normalizeName(driverName)}`,
            type: "delivery",
            title: `Delivered ${delivery?.customerName || "customer order"}`,
            subtitle: `Order #${delivery?.orderNumber || "—"}`,
            detail: delivery?.address || "Delivery completed",
            completedAt,
          });
        });
      });

    supplierRuns
      .filter((supplierRun) => supplierRun?.status === "complete")
      .forEach((supplierRun) => {
        const completedAt =
          getFirstValidDate(
            supplierRun?.stopCompletedAt,
            supplierRun?.completedAt,
          ) || getLatestSupplierRunPickupDate(supplierRun);
        if (!completedAt || getLocalDateValue(completedAt) !== todayValue) return;

        addHistoryEntry(supplierRun?.driver, {
          id: `history-south-${supplierRun.id}`,
          type: "south",
          title: `South pickup complete · ${supplierRun?.vendor || "Vendor"}`,
          subtitle: `PO ${supplierRun?.poNumber || "—"}`,
          detail:
            supplierRun?.customerName ||
            supplierRun?.supplierAddress ||
            "South pickup completed",
          completedAt,
        });
      });

    checkIns.forEach((checkIn) => {
      const checkedInAt = getFirstValidDate(
        checkIn?.checkedInAt,
        checkIn?.receivedAt,
        checkIn?.createdAt,
      );
      if (!checkedInAt || getLocalDateValue(checkedInAt) !== todayValue) return;

      const checkedInBy =
        checkIn?.checkedInBy ||
        checkIn?.checkedInByName ||
        checkIn?.receivedByName ||
        checkIn?.createdByName;
      const orderNumber = String(
        checkIn?.orderAssignment?.orderNumber ||
          checkIn?.orderNumber ||
          checkIn?.customer?.orderNumber ||
          "",
      ).trim();

      addHistoryEntry(checkedInBy, {
        id: `history-checkin-${checkIn.id || checkedInAt.getTime()}`,
        type: "checkin",
        title: `Checked in PO ${checkIn?.poNumber || "—"}`,
        subtitle: [
          checkIn?.vendor || "Material received",
          orderNumber ? `Order #${orderNumber}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        detail: getCheckInMaterialSummary(checkIn),
        completedAt: checkedInAt,
      });
    });

    yardTasks
      .filter((task) => task?.status === "complete")
      .forEach((task) => {
        const completedAt = getFirstValidDate(task?.completedAt);
        if (!completedAt || getLocalDateValue(completedAt) !== todayValue) return;

        addHistoryEntry(task?.assignedTo || task?.completedByName, {
          id: `history-yard-${task.id}`,
          type: "yard",
          title: task?.title || "Yard task completed",
          subtitle: task?.area || "Yard work",
          detail: task?.notes || "Yard assignment completed",
          completedAt,
        });
      });

    orderBuilds
      .filter(isOrderBuildComplete)
      .forEach((orderBuild) => {
        const completedAt = getFirstValidDate(
          orderBuild?.teamBoardCompletedAt,
          orderBuild?.completedAt,
        );
        if (!completedAt || getLocalDateValue(completedAt) !== todayValue) return;

        const itemCount = getOrderBuildItems(orderBuild).length;
        addHistoryEntry(getOrderBuildAssignee(orderBuild), {
          id: `history-build-${orderBuild.id}`,
          type: "build",
          title: `Built order #${orderBuild?.orderNumber || "—"}`,
          subtitle: getOrderBuildCustomer(orderBuild),
          detail: `${itemCount} material line${itemCount === 1 ? "" : "s"}`,
          completedAt,
        });
      });

    return historyEntries.sort(
      (firstEntry, secondEntry) =>
        secondEntry.completedSortValue - firstEntry.completedSortValue,
    );
  }, [
    checkIns,
    deliveries,
    employeeAliasMap,
    orderBuilds,
    supplierRuns,
    teamMembers,
    todayValue,
    yardTasks,
  ]);

  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Yard", onClick: () => onPageChange?.("yard-tasks") },
          { label: "Team Board" },
        ]}
      />

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-black uppercase tracking-[0.22em] text-[#FC2C38]">
            Yard · Live Assignments
          </p>
          <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">
            Team Board
          </h1>
          <p className="mt-2 max-w-3xl text-lg font-semibold leading-8 text-slate-500">
            See who is delivering, running South, working in the yard, or
            available without assigning the same work twice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={openAddMemberModal}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FC2C38] px-5 py-3 font-black text-white shadow-lg shadow-red-200 transition hover:bg-red-600"
          >
            <Plus aria-hidden="true" className="h-5 w-5" />
            Add person
          </button>
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
            <p className="text-xs font-black uppercase tracking-[0.15em] text-slate-400">
              Live board · Today
            </p>
            <p className="mt-1 font-black text-slate-900">{formatToday(today)}</p>
          </div>
        </div>
      </div>

      {memberError && !isMemberModalOpen ? (
        <div className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-bold text-red-700">
          <span>{memberError}</span>
          <button
            type="button"
            onClick={() => setMemberError("")}
            aria-label="Dismiss Team Board error"
            className="shrink-0 rounded-lg p-1 hover:bg-red-100"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {buildActionError ? (
        <div className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-bold text-red-700">
          <span>{buildActionError}</span>
          <button
            type="button"
            onClick={() => setBuildActionError("")}
            aria-label="Dismiss build error"
            className="shrink-0 rounded-lg p-1 hover:bg-red-100"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {taskActionError ? (
        <div className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-bold text-red-700">
          <span>{taskActionError}</span>
          <button
            type="button"
            onClick={() => setTaskActionError("")}
            aria-label="Dismiss task error"
            className="shrink-0 rounded-lg p-1 hover:bg-red-100"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <section className="mb-6 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
          {[
            ["Team", counts.total, UsersRound, "text-slate-950"],
            ["Working", counts.working, Clock3, "text-slate-950"],
            ["Deliveries", counts.delivery, Truck, "text-emerald-700"],
            ["South", counts.south, MapPin, "text-blue-700"],
            ["Yard / Builds", counts.yard, Hammer, "text-violet-700"],
            ["Available", counts.available, CheckCircle2, "text-slate-600"],
          ].map(([label, count, Icon, tone]) => (
            <div key={label} className="p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <Icon aria-hidden="true" className={`h-5 w-5 ${tone}`} />
                <div>
                  <p className={`text-2xl font-black ${tone}`}>{count}</p>
                  <p className="text-[10px] font-black uppercase tracking-[0.13em] text-slate-400">
                    {label}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="inline-flex w-fit rounded-xl bg-slate-100 p-1">
            {[
              ["all", `All ${counts.total}`],
              ["working", `Working ${counts.working}`],
              ["available", `Available ${counts.available}`],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`rounded-lg px-4 py-2 text-sm font-black transition ${
                  statusFilter === value
                    ? "bg-slate-950 text-white shadow-sm"
                    : "text-slate-500 hover:text-slate-950"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="relative block sm:w-80">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Search employee or assignment..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm font-semibold text-slate-950 outline-none transition focus:border-[#FC2C38] focus:bg-white focus:ring-4 focus:ring-red-100"
            />
          </label>
        </div>

        {visibleMembers.length ? (
          <div className="grid gap-4 p-4 lg:grid-cols-2 sm:p-5">
            <div className="hidden rounded-2xl bg-slate-950 px-5 py-4 text-white lg:col-start-1 lg:row-start-1 lg:block">
              <div className="flex items-center gap-3">
                <Truck aria-hidden="true" className="h-5 w-5" />
                <div>
                  <p className="text-lg font-black">Drivers</p>
                  <p className="text-xs font-bold text-slate-300">
                    Pete · Michael · Nolan
                  </p>
                </div>
              </div>
            </div>
            <div className="hidden rounded-2xl bg-amber-50 px-5 py-4 text-amber-950 lg:col-start-2 lg:row-start-1 lg:block">
              <div className="flex items-center gap-3">
                <Hammer aria-hidden="true" className="h-5 w-5" />
                <div>
                  <p className="text-lg font-black">Yard</p>
                  <p className="text-xs font-bold text-amber-800">
                    Chad · Cannon · Travis
                  </p>
                </div>
              </div>
            </div>
            {visibleMembers.map((member) => {
              const primaryStyle = assignmentStyles[member.primaryType];
              const boardGroup = getTeamBoardGroup(member);
              const memberColumnPosition = visibleMembers
                .filter(
                  (candidate) => getTeamBoardGroup(candidate) === boardGroup,
                )
                .findIndex((candidate) => candidate.key === member.key);
              const boardRowClass =
                teamBoardRowClasses[memberColumnPosition] || "";
              const memberHistory = todaysHistory.filter((historyEntry) =>
                namesMatch(historyEntry.employeeName, member.name),
              );
              const isMemberHistoryOpen =
                expandedHistoryMemberKey === member.key;
              return (
                <article
                  key={member.key}
                  className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${
                    boardGroup === "driver"
                      ? "lg:col-start-1"
                      : "lg:col-start-2"
                  } ${boardRowClass}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-white">
                        <UserRound aria-hidden="true" className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-xl font-black text-slate-950">
                            {member.name}
                          </h2>
                          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-slate-600">
                            {teamBoardRoleLabels[member.teamBoardRole] || "Yard"}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-400">
                          {member.assignments.length
                            ? `${member.assignments.length} active assignment${member.assignments.length === 1 ? "" : "s"}`
                            : "No active assignment"}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.13em] ${
                          primaryStyle
                            ? primaryStyle.badge
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {primaryStyle?.label || "Available"}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditMemberModal(member)}
                        aria-label={`Edit ${member.name} on Team Board`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-slate-300 hover:text-slate-950"
                      >
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {member.assignments.length ? (
                    <div className="mt-4 space-y-2">
                      {member.assignments.map((assignment) => {
                        const isSavingThisBuild =
                          assignment.type === "build" &&
                          savingBuildId === assignment.buildId;
                        const isSavingThisTask =
                          assignment.type === "yard" &&
                          savingTaskId === assignment.taskId;
                        return (
                          <AssignmentRow
                            key={assignment.id}
                            assignment={assignment}
                          >
                            {assignment.type === "build" ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isSavingThisBuild}
                                  onClick={() =>
                                    handleBuildStatus(
                                      assignment.buildRecord,
                                      assignment.buildStatus === "waiting_material"
                                        ? "building"
                                        : "waiting_material",
                                    )
                                  }
                                  className={`rounded-lg px-3 py-2 text-xs font-black transition disabled:cursor-wait disabled:opacity-50 ${
                                    assignment.buildStatus === "waiting_material"
                                      ? "bg-violet-600 text-white hover:bg-violet-700"
                                      : "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                  }`}
                                >
                                  {assignment.buildStatus === "waiting_material"
                                    ? "Resume build"
                                    : "Waiting on material"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingThisBuild}
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `Mark order #${assignment.buildRecord?.orderNumber || "—"} completed?`,
                                      )
                                    ) {
                                      handleBuildStatus(
                                        assignment.buildRecord,
                                        "complete",
                                      );
                                    }
                                  }}
                                  className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-black text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-50"
                                >
                                  {isSavingThisBuild ? "Saving..." : "Completed"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingThisBuild}
                                  onClick={() =>
                                    handleUnassignBuild(assignment.buildRecord)
                                  }
                                  className="rounded-lg px-3 py-2 text-xs font-black text-slate-500 transition hover:bg-white hover:text-slate-900 disabled:opacity-50"
                                >
                                  Unassign
                                </button>
                              </div>
                            ) : null}
                            {assignment.type === "yard" ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isSavingThisTask}
                                  onClick={() =>
                                    handleTaskStatus(
                                      assignment.taskRecord,
                                      assignment.taskStatus === "waiting_material"
                                        ? "working"
                                        : "waiting_material",
                                    )
                                  }
                                  className={`rounded-lg px-3 py-2 text-xs font-black transition disabled:cursor-wait disabled:opacity-50 ${
                                    assignment.taskStatus === "waiting_material"
                                      ? "bg-amber-600 text-white hover:bg-amber-700"
                                      : "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                  }`}
                                >
                                  {assignment.taskStatus === "waiting_material"
                                    ? "Resume task"
                                    : "Waiting on material"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingThisTask}
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `Mark ${assignment.title || "this task"} completed?`,
                                      )
                                    ) {
                                      handleTaskStatus(
                                        assignment.taskRecord,
                                        "complete",
                                      );
                                    }
                                  }}
                                  className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-black text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-50"
                                >
                                  {isSavingThisTask ? "Saving..." : "Completed"}
                                </button>
                              </div>
                            ) : null}
                          </AssignmentRow>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-4">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-emerald-600 shadow-sm">
                        <PackageCheck aria-hidden="true" className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="font-black text-slate-800">Available</p>
                        <p className="text-xs font-semibold text-slate-500">
                          No delivery, South run, build, or yard task assigned today.
                        </p>
                      </div>
                    </div>
                  )}

                  {member.teamBoardRole !== "driver" ? (
                    <div className="mt-3">
                      {taskAssignmentMemberKey === member.key ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                          <div className="flex items-center gap-2">
                            <ClipboardList
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-amber-700"
                            />
                            <p className="text-xs font-black uppercase tracking-[0.12em] text-amber-900">
                              Assign a task
                            </p>
                          </div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_auto_auto]">
                            <input
                              type="text"
                              value={taskTitle}
                              onChange={(event) => {
                                setTaskTitle(event.target.value);
                                setTaskActionError("");
                              }}
                              placeholder="Task, such as Load Dodge..."
                              autoFocus
                              className="min-w-0 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm font-bold text-slate-950 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-100"
                            />
                            <input
                              type="text"
                              list={`team-board-task-orders-${member.key}`}
                              value={taskOrderValue}
                              onChange={(event) => {
                                setTaskOrderValue(event.target.value);
                                setTaskActionError("");
                              }}
                              placeholder="Order # (optional)..."
                              className="min-w-0 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm font-bold text-slate-950 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-100"
                            />
                            <datalist id={`team-board-task-orders-${member.key}`}>
                              {orderOptions.map((orderBuild) => (
                                <option
                                  key={orderBuild.id}
                                  value={getOrderBuildLabel(orderBuild)}
                                />
                              ))}
                            </datalist>
                            <button
                              type="button"
                              disabled={!taskTitle.trim() || Boolean(savingTaskId)}
                              onClick={() => handleAssignTask(member)}
                              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-black text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {savingTaskId ? "Saving..." : "Assign"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTaskAssignmentMemberKey("");
                                setTaskTitle("");
                                setTaskOrderValue("");
                                setTaskActionError("");
                              }}
                              className="rounded-lg px-3 py-2 text-sm font-black text-slate-500 hover:bg-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : buildAssignmentMemberKey === member.key ? (
                        <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3">
                          <div className="flex items-center gap-2">
                            <Hammer
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-violet-700"
                            />
                            <p className="text-xs font-black uppercase tracking-[0.12em] text-violet-800">
                              Assign an order build
                            </p>
                          </div>
                          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                            <input
                              type="text"
                              list={`team-board-open-builds-${member.key}`}
                              value={buildSearchValue}
                              onChange={(event) => {
                                setBuildSearchValue(event.target.value);
                                setBuildActionError("");
                              }}
                              placeholder="Search or type an order #..."
                              autoFocus
                              className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-bold text-slate-950 outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100"
                            />
                            <datalist id={`team-board-open-builds-${member.key}`}>
                              {unassignedBuilds.map((orderBuild) => (
                                <option
                                  key={orderBuild.id}
                                  value={getOrderBuildLabel(orderBuild)}
                                />
                              ))}
                            </datalist>
                            <button
                              type="button"
                              disabled={!unassignedBuilds.length || Boolean(savingBuildId)}
                              onClick={() => handleAssignBuild(member)}
                              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-black text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Assign
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setBuildAssignmentMemberKey("");
                                setBuildSearchValue("");
                                setBuildActionError("");
                              }}
                              className="rounded-lg px-3 py-2 text-sm font-black text-slate-500 hover:bg-white"
                            >
                              Cancel
                            </button>
                          </div>
                          {!unassignedBuilds.length ? (
                            <p className="mt-2 text-xs font-semibold text-slate-500">
                              There are no unassigned open order builds.
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setTaskAssignmentMemberKey(member.key);
                              setBuildAssignmentMemberKey("");
                              setTaskTitle("");
                              setTaskOrderValue("");
                              setTaskActionError("");
                            }}
                            className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-black text-amber-800 transition hover:bg-amber-50"
                          >
                            <Plus aria-hidden="true" className="h-4 w-4" />
                            Assign task
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBuildAssignmentMemberKey(member.key);
                              setTaskAssignmentMemberKey("");
                              setBuildSearchValue("");
                              setBuildActionError("");
                            }}
                            className="inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-white px-3 py-2 text-xs font-black text-violet-700 transition hover:bg-violet-50"
                          >
                            <Plus aria-hidden="true" className="h-4 w-4" />
                            Assign build
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}

                  <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHistoryMemberKey((currentKey) =>
                          currentKey === member.key ? "" : member.key,
                        )
                      }
                      aria-expanded={isMemberHistoryOpen}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition hover:bg-slate-100"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-emerald-600"
                        />
                        <span className="truncate text-sm font-black text-slate-700">
                          Today&apos;s History
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-black text-slate-500 shadow-sm">
                          {memberHistory.length}
                        </span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-4 w-4 text-slate-400 transition-transform ${
                            isMemberHistoryOpen ? "rotate-180" : ""
                          }`}
                        />
                      </span>
                    </button>

                    {isMemberHistoryOpen ? (
                      <div className="space-y-2 border-t border-slate-200 p-2.5">
                        {memberHistory.length ? (
                          memberHistory.map((historyEntry) => {
                            const style = assignmentStyles[historyEntry.type];
                            const Icon = style.icon;
                            return (
                              <div
                                key={historyEntry.id}
                                className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 shadow-sm"
                              >
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style.iconStyle}`}
                                >
                                  <Icon aria-hidden="true" className="h-4 w-4" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-3">
                                    <p className="truncate text-sm font-black text-slate-900">
                                      {historyEntry.title}
                                    </p>
                                    <span className="shrink-0 text-[11px] font-black text-slate-500">
                                      {historyEntry.completedTime}
                                    </span>
                                  </div>
                                  <p className="truncate text-xs font-semibold text-slate-500">
                                    {historyEntry.subtitle} · {historyEntry.detail}
                                  </p>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <p className="px-3 py-3 text-center text-xs font-semibold text-slate-500">
                            No completed assignments yet today.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="px-6 py-16 text-center">
            <UsersRound
              aria-hidden="true"
              className="mx-auto h-10 w-10 text-slate-300"
            />
            <p className="mt-4 text-lg font-black text-slate-900">
              {teamMembers.length
                ? "No team members match this view"
                : "Add your Driver and Yard team"}
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-500">
              {teamMembers.length
                ? "Clear the search or switch the status filter."
                : "Use Add person to choose exactly who appears on this board."}
            </p>
            {!teamMembers.length ? (
              <button
                type="button"
                onClick={openAddMemberModal}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#FC2C38] px-5 py-3 font-black text-white"
              >
                <Plus aria-hidden="true" className="h-5 w-5" />
                Add person
              </button>
            ) : null}
          </div>
        )}
      </section>

      {isMemberModalOpen ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="team-member-modal-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeMemberModal();
          }}
        >
          <form
            onSubmit={handleSaveMember}
            className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                  Team Board roster
                </p>
                <h2
                  id="team-member-modal-title"
                  className="mt-1 text-2xl font-black text-slate-950"
                >
                  {editingMember ? "Edit person" : "Add person"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeMemberModal}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-950"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-6">
              <div>
                <label
                  htmlFor="team-board-full-name"
                  className="text-xs font-black uppercase tracking-[0.14em] text-slate-500"
                >
                  Employee full name
                </label>
                <input
                  id="team-board-full-name"
                  list="team-board-person-options"
                  value={memberForm.fullName}
                  onChange={(event) =>
                    setMemberForm((currentForm) => ({
                      ...currentForm,
                      fullName: event.target.value,
                    }))
                  }
                  placeholder="Start typing a name..."
                  autoFocus
                  className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 font-bold text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                />
                <datalist id="team-board-person-options">
                  {employeeNames.map((employeeName) => (
                    <option key={employeeName} value={employeeName} />
                  ))}
                </datalist>
                <p className="mt-2 text-xs font-semibold text-slate-500">
                  Choose an existing app user or enter a person manually.
                </p>
              </div>

              <div>
                <label
                  htmlFor="team-board-role"
                  className="text-xs font-black uppercase tracking-[0.14em] text-slate-500"
                >
                  Show this person as
                </label>
                <select
                  id="team-board-role"
                  value={memberForm.teamBoardRole}
                  onChange={(event) =>
                    setMemberForm((currentForm) => ({
                      ...currentForm,
                      teamBoardRole: event.target.value,
                    }))
                  }
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 font-bold text-slate-950 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                >
                  {teamBoardRoleOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              {memberError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                  {memberError}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-slate-50 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
              {editingMember ? (
                <button
                  type="button"
                  onClick={handleRemoveMember}
                  disabled={isSavingMember}
                  className="rounded-xl px-4 py-3 text-sm font-black text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                >
                  Remove from board
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={closeMemberModal}
                  disabled={isSavingMember}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-3 font-black text-slate-600 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingMember}
                  className="rounded-xl bg-[#FC2C38] px-5 py-3 font-black text-white shadow-lg shadow-red-200 disabled:cursor-wait disabled:opacity-60"
                >
                  {isSavingMember ? "Saving..." : "Save to board"}
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : null}
    </PageContainer>
  );
}
