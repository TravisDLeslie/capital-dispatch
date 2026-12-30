import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import {
  ArrowRight,
  Building2,
  Calculator,
  CalendarDays,
  Check,
  ClipboardList,
  ClipboardCheck,
  Copy,
  Database,
  DollarSign,
  History,
  Images,
  BookOpen,
  Mail,
  MailCheck,
  MapPin,
  MessageSquareText,
  Package,
  PackageCheck,
  Percent,
  Plus,
  ReceiptText,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  LoaderCircle,
  Trees,
  Truck,
  UserRound,
  UsersRound,
  Warehouse,
} from "lucide-react";
import AppHeader from "./components/AppHeader";
import ActivityNotificationBell from "./components/ActivityNotificationBell";
import AdminAccessGate from "./components/AdminAccessGate";
import DispatchOpsDeliveryOverview from "./components/DispatchOpsDeliveryOverview";
import DeliveryScheduleAccessModal from "./components/DeliveryScheduleAccessModal";
import DeliveryDetailsModal from "./components/DeliveryDetailsModal";
import FeatureErrorBoundary from "./components/FeatureErrorBoundary";
import OrderDetailsModal from "./components/OrderDetailsModal";
import ReceivingLocationPhotosModal from "./components/ReceivingLocationPhotosModal";
import SectionHubPage from "./components/SectionHubPage";
import LoginPage from "./components/LoginPage";
import CustomerAccountOnboarding from "./components/CustomerAccountOnboarding";
import {
  addCheckIn,
  deleteCheckIn,
  getCheckIns,
  subscribeToCheckIns,
  updateCheckInAssignment,
  updateCheckInReceivingDetails,
} from "./utils/checkInStorage";
import { getFirebaseErrorMessage } from "./utils/firebaseErrorMessages";
import { auth, isFirebaseConfigured } from "./utils/firebase";
import { isDeliveryComplete } from "./utils/deliveryStatus";
import {
  getOrderFulfillmentBadgeClass,
  getOrderFulfillmentBadges,
} from "./utils/orderFulfillment";
import {
  getPOReceivingSummary,
  getReceivingItemStates,
} from "./utils/poReceivingSummary";
import {
  isAssignedOpenSupplierRun,
  isOpenSupplierRun,
  isSupplierRunItemComplete,
} from "./utils/supplierRunStatus";
import {
  addSupplierRun,
  deleteSupplierRun,
  subscribeToSupplierRuns,
  updateSupplierRun,
  updateSupplierRunItemPhotos,
  updateSupplierRunItems,
  updateSupplierRunsBulk,
} from "./utils/supplierRunStorage";
import {
  addDelivery,
  deleteDelivery,
  subscribeToDeliveries,
  updateDelivery,
} from "./utils/deliveryStorage";
import { deleteDeliveryOrderFile } from "./utils/deliveryOrderStorage";
import {
  addCustomer,
  subscribeToCustomers,
  updateCustomer,
} from "./utils/customerStorage";
import {
  ensureMonthlyPaymentLinks,
  subscribeToCustomerPaymentLinks,
  updateCustomerPaymentLink,
} from "./utils/customerPaymentLinkStorage";
import {
  saveCustomerStatement,
  subscribeToCustomerStatements,
} from "./utils/customerStatementStorage";
import {
  deleteSalesOrder,
  saveSalesOrder,
  subscribeToSalesOrders,
} from "./utils/salesOrderStorage";
import {
  saveSalesLead,
  subscribeToSalesLeads,
} from "./utils/salesLeadStorage";
import { createId } from "./utils/idHelpers";
import {
  deletePodPickup,
  savePodPickup,
  subscribeToPodPickups,
} from "./utils/podPickupStorage";
import {
  deleteOrderBuild,
  saveOrderBuild,
  subscribeToOrderBuilds,
} from "./utils/orderBuildStorage";
import {
  deleteTheirTruckPO,
  saveTheirTruckPO,
  subscribeToTheirTruckPOs,
} from "./utils/theirTruckPoStorage";
import {
  ensureUserProfile,
  recordUserActivity,
  subscribeToUserProfile,
  subscribeToUsers,
  touchUserActivity,
  updateUserProfile,
} from "./utils/userStorage";
import { getActivityPageLabel } from "./utils/userActivityLabels";
import { claimSupplierInvitation } from "./utils/supplierChatStorage";
import {
  addEmailListEntry,
  deleteEmailListEntry,
  subscribeToEmailList,
} from "./utils/emailListStorage";
import { subscribeToEmployeeRecords } from "./utils/employeeRecordStorage";
import {
  saveSalesReport,
  subscribeToSalesReports,
} from "./utils/salesReportStorage";
import { getDateInputValue } from "./utils/dateHelpers";
import {
  deleteStockingHandbookItem,
  saveStockingHandbookItem,
  subscribeToStockingHandbookItems,
} from "./utils/stockingHandbookStorage";
import {
  deleteYardTask,
  saveYardTask,
  subscribeToYardTasks,
  updateYardTask,
} from "./utils/yardTaskStorage";
import {
  isManualFleetSetting,
  subscribeToBouncieVehicleSettings,
} from "./utils/bouncieVehicleStorage";
import {
  defaultDeliveryScheduleSettings,
} from "./utils/deliverySchedule";
import {
  saveDeliverySettings,
  subscribeToDeliverySettings,
} from "./utils/deliverySettingsStorage";
import {
  defaultVendorSettings,
  saveVendorSettings,
  subscribeToVendorSettings,
} from "./utils/vendorSettingsStorage";
import {
  defaultInventorySettings,
  saveInventorySettings,
  subscribeToInventorySettings,
} from "./utils/inventorySettingsStorage";
import {
  saveInventoryCount,
  subscribeToInventoryCounts,
} from "./utils/inventoryCountStorage";
import {
  saveInventoryValuation,
  subscribeToInventoryValuations,
} from "./utils/inventoryValuationStorage";
import {
  saveInventoryItemDetails,
  subscribeToInventoryItemDetails,
} from "./utils/inventoryItemDetailsStorage";
import { capitalLumberAddress } from "./data/options";
import { formatCustomerName } from "./utils/textFormatters";
import {
  createAndSendOrderSummary,
  createOrderSummaryPreview,
} from "./utils/twilioMessaging";

type LazyPageModule = {
  default: ComponentType<any>;
};

function lazyPageWithReload(
  pageKey: string,
  importer: () => Promise<LazyPageModule>,
) {
  const retryStorageKey = `dispatch-cl-lazy-retry-${pageKey}`;

  return lazy(async () => {
    try {
      const pageModule = await importer();

      try {
        sessionStorage.removeItem(retryStorageKey);
      } catch {
        // Ignore storage failures; the page loaded successfully.
      }

      return pageModule;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error || "");
      const isStaleDeploymentChunk =
        /dynamically imported module|failed to fetch|loading chunk|module script/i.test(
          errorMessage,
        );

      if (isStaleDeploymentChunk) {
        let hasRetried = false;

        try {
          hasRetried = sessionStorage.getItem(retryStorageKey) === "1";

          if (!hasRetried) {
            sessionStorage.setItem(retryStorageKey, "1");
          } else {
            sessionStorage.removeItem(retryStorageKey);
          }
        } catch {
          hasRetried = true;
        }

        if (!hasRetried) {
          window.location.reload();
          return new Promise<LazyPageModule>(() => {});
        }
      }

      throw error;
    }
  });
}

const BounciePage = lazy(() => import("./pages/BounciePage"));
const AccountingPage = lazy(() => import("./pages/AccountingPage"));
const CheckInPage = lazy(() => import("./pages/CheckInPage"));
const CustomersPage = lazy(() => import("./pages/CustomersPage"));
const CustomerPaymentLinksPage = lazy(
  () => import("./pages/CustomerPaymentLinksPage"),
);
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const DriverDashboardPage = lazy(() => import("./pages/DriverDashboardPage"));
const DeliveryCalendarPage = lazy(() => import("./pages/DeliveryCalendarPage"));
const DeliveryDashboardPage = lazyPageWithReload(
  "delivery-dashboard",
  () => import("./pages/DeliveryDashboardPage"),
);
const DeliveryRoutePlannerPage = lazy(
  () => import("./pages/DeliveryRoutePlannerPage"),
);
const DeliveryDispatchPage = lazy(() => import("./pages/DeliveryDispatchPage"));
const DispatchTrucksPage = lazy(() => import("./pages/DispatchTrucksPage"));
const DispatchPage = lazyPageWithReload(
  "dispatch",
  () =>
    import("./pages/DispatchPage") as Promise<{
      default: ComponentType<any>;
    }>,
);
const DeliveryHistoryPage = lazy(() => import("./pages/DeliveryHistoryPage"));
const DeliveryQueuePage = lazy(() => import("./pages/DeliveryQueuePage"));
const QueuedUpcomingDeliveriesPage = lazy(
  () => import("./pages/QueuedUpcomingDeliveriesPage"),
);
const DeliverySettingsPage = lazy(() => import("./pages/DeliverySettingsPage"));
const RouteAreasPage = lazy(() => import("./pages/RouteAreasPage"));
const TwilioSettingsPage = lazy(() => import("./pages/TwilioSettingsPage"));
const DeliveriesPage = lazy(() => import("./pages/DeliveriesPage"));
const EmailListPage = lazy(() => import("./pages/EmailListPage"));
const InventoryPage = lazy(() => import("./pages/InventoryPage"));
const NewHomePage = lazy(() => import("./pages/NewHomePage"));
const OrderBuildsPage = lazy(() => import("./pages/OrderBuildsPage"));
const POCalendarPage = lazy(() => import("./pages/POCalendarPage"));
const OrderFlowPage = lazy(() => import("./pages/OrderFlowPage"));
const PodPickupsPage = lazy(() => import("./pages/PodPickupsPage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const SalesConverterPage = lazy(() => import("./pages/SalesConverterPage"));
const SalesOrdersPage = lazy(() => import("./pages/SalesOrdersPage"));
const SalesLeadsPage = lazy(
  () => import("./pages/SalesLeadsPage") as Promise<{ default: ComponentType<any> }>,
);
const SalesLeadDetailsPage = lazy(
  () => import("./pages/SalesLeadDetailsPage") as Promise<{ default: ComponentType<any> }>,
);
const SalesReportPage = lazy(() => import("./pages/SalesReportPage"));
const StockingHandbookPage = lazy(() => import("./pages/StockingHandbookPage"));
const TrexPriceBookPage = lazy(() => import("./pages/TrexPriceBookPage"));
const TimberTechPriceBookPage = lazy(
  () => import("./pages/TimberTechPriceBookPage"),
);
const WoodgrainPriceBookPage = lazy(
  () => import("./pages/WoodgrainPriceBookPage"),
);
const SouthHubPage = lazy(() => import("./pages/SouthHubPage"));
const SouthOverviewPage = lazy(() => import("./pages/SouthOverviewPage"));
const SupplierRunsPage = lazy(() => import("./pages/SupplierRunsPage"));
const SupplierChatPage = lazy(() => import("./pages/SupplierChatPage"));
const TodayPage = lazy(() => import("./pages/TodayPage"));
const TheirTruckHistoryPage = lazy(
  () => import("./pages/TheirTruckHistoryPage"),
);
const TheirTruckOverviewPage = lazy(
  () => import("./pages/TheirTruckOverviewPage"),
);
const TheirTruckPOPage = lazy(() => import("./pages/TheirTruckPOPage"));
const TracePage = lazy(() => import("./pages/TracePage"));
const UserAdminPage = lazy(() => import("./pages/UserAdminPage"));
const EmployeeRecordsPage = lazy(() => import("./pages/EmployeeRecordsPage"));
const VendorSettingsPage = lazy(() => import("./pages/VendorSettingsPage"));
const YardDocumentsPage = lazy(() => import("./pages/YardDocumentsPage"));
const YardMapPage = lazy(() => import("./pages/YardMapPage"));
const YardTeamBoardPage = lazy(() => import("./pages/YardTeamBoardPage"));
const YardTasksPage = lazy(() => import("./pages/YardTasksPage"));

const DELETE_PO_CODE = "3105";
const PAST_DELIVERY_DELETE_CODE = "1905";
const PROTECTED_OFFICE_PAGE_IDS = new Set([
  "admin",
  "user-admin",
  "employee-records",
  "email-list",
  "delivery-settings",
  "route-areas",
  "twilio-settings",
  "vendor-settings",
  "sales-report",
  "accounting",
  "accounting-expenses",
  "accounting-customers",
  "accounting-inventory-value",
  "accounting-inventory-value-items",
  "customer-payment-links",
]);
const DELIVERY_SCHEDULE_PASSWORD_PAGE_IDS = new Set([
  "deliveries-calendar",
  "deliveries-queued-upcoming",
]);
const DELIVERY_SCHEDULE_PASSWORD_EXEMPT_EMAILS = new Set([
  "dane@capitlalumber.co",
  "dane@capitallumber.co",
  "justin@capitallumber.co",
]);
const SUPER_ADMIN_EMAILS = ["travis@capitallumber.co"];
const LOGIN_RESTORE_TIMEOUT_MS = 12_000;
const PROFILE_RESTORE_TIMEOUT_MS = 12_000;
const SOUTH_PICKUP_AUTO_REFRESH_MS = 5 * 60 * 1000;
const REFRESH_PAGE_STORAGE_KEY = "dispatch-cl-refresh-page";
const TREX_COLLECTION_COUNT = 23;
const TIMBERTECH_COLLECTION_COUNT = 12;
const WOODGRAIN_CATEGORY_COUNT = 11;
const INVENTORY_ITEM_COUNT = 4769;

function getProfileDisplayName(user: Partial<UserProfile> | null | undefined) {
  const emailName = String(user?.email || "").split("@")[0] || "";

  return (
    user?.displayName ||
    user?.driverName ||
    emailName ||
    ""
  ).trim();
}

function getUniqueNames(names: string[]) {
  const seenNames = new Set<string>();

  return names
    .map((name) => String(name || "").trim())
    .filter(Boolean)
    .filter((name) => {
      const key = name.toLowerCase();

      if (seenNames.has(key)) {
        return false;
      }

      seenNames.add(key);
      return true;
    })
    .sort((firstName, secondName) =>
      firstName.localeCompare(secondName, undefined, {
        sensitivity: "base",
      }),
    );
}

function normalizeSearchText(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function normalizeSearchNumber(value: unknown) {
  return String(value ?? "").replace(/\D/g, "");
}

function normalizeOrderRecordKey(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getRecordOrderKey(record: Record<string, unknown> | undefined) {
  return normalizeOrderRecordKey(
    record?.orderNumber || record?.sourceOrderNumber,
  );
}

function getLookupItemText(item: Record<string, unknown>) {
  return [
    item.quantity,
    item.qty,
    item.description,
    item.name,
    item.material,
    item.materialDescription,
    item.itemDescription,
    item.internalReference,
    item.sku,
    item.itemNumber,
    item.itemNo,
    item.soNumber,
    item.stockNumber,
    item.productCode,
    item.orderNumber,
    item.customerName,
    item.location,
    item.notes,
  ]
    .map((value) => normalizeSearchText(value))
    .filter(Boolean)
    .join(" ");
}

function getLookupItemNumberText(item: Record<string, unknown>) {
  return [
    item.internalReference,
    item.sku,
    item.itemNumber,
    item.itemNo,
    item.soNumber,
    item.stockNumber,
    item.productCode,
    item.orderNumber,
  ]
    .map((value) => normalizeSearchNumber(value))
    .filter(Boolean)
    .join(" ");
}

function getLookupOrderNumbers(
  record: Record<string, unknown>,
  items: Record<string, unknown>[],
) {
  const seenOrderNumbers = new Set<string>();

  return [
    record.orderNumber,
    record.sourceOrderNumber,
    ...items.map((item) => item.orderNumber),
  ]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .filter((orderNumber) => {
      const orderKey = normalizeSearchText(orderNumber);

      if (seenOrderNumbers.has(orderKey)) {
        return false;
      }

      seenOrderNumbers.add(orderKey);
      return true;
    });
}

function getLookupItemLabel(item: Record<string, unknown>) {
  const quantity = String(item.quantity ?? item.qty ?? "").trim();
  const description = String(
    item.description ??
      item.name ??
      item.material ??
      item.materialDescription ??
      item.itemDescription ??
      "",
  ).trim();
  const itemNumber = String(
    item.internalReference ??
      item.sku ??
      item.itemNumber ??
      item.itemNo ??
      item.soNumber ??
      item.stockNumber ??
      item.productCode ??
      "",
  ).trim();

  return {
    quantity,
    description: description || "Item detail",
    itemNumber,
  };
}

const QUICK_RECEIVING_STATUS_STAMPS = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  partial: "border-orange-200 bg-orange-50 text-orange-700",
  received: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

function getQuickReceivedMaterialCount(checkIn: Record<string, unknown>) {
  if (Array.isArray(checkIn.materials)) {
    return checkIn.materials.length;
  }

  if (Array.isArray(checkIn.items)) {
    return checkIn.items.length;
  }

  return 0;
}

function checkInMatchesQuickPO(
  checkIn: Record<string, unknown>,
  poNumber: unknown,
) {
  const normalizedPO = normalizeSearchNumber(poNumber);

  if (!normalizedPO) {
    return false;
  }

  return [
    checkIn.poNumber,
    checkIn.sourceSupplierRunPoNumber,
    checkIn.sourceTheirTruckPONumber,
  ]
    .filter(Boolean)
    .some((value) => normalizeSearchNumber(value) === normalizedPO);
}

function getQuickReceivingStatusForPO(
  checkIns: Array<Record<string, unknown>>,
  poNumber: unknown,
  expectedItemCount = 0,
) {
  const matches = checkIns.filter((checkIn) =>
    checkInMatchesQuickPO(checkIn, poNumber),
  );

  if (matches.length === 0) {
    return {
      key: "pending",
      label: "Pending Check-In",
      className: QUICK_RECEIVING_STATUS_STAMPS.pending,
    };
  }

  const receivedItemCount = matches.reduce(
    (total, checkIn) => total + getQuickReceivedMaterialCount(checkIn),
    0,
  );

  if (expectedItemCount > 0 && receivedItemCount < expectedItemCount) {
    return {
      key: "partial",
      label: "Partial Check-In",
      className: QUICK_RECEIVING_STATUS_STAMPS.partial,
    };
  }

  return {
    key: "received",
    label: "Checked In",
    className: QUICK_RECEIVING_STATUS_STAMPS.received,
  };
}

function getQuickPhotoDataUrl(photo: unknown) {
  if (!photo || typeof photo !== "object") {
    return "";
  }

  return String((photo as { dataUrl?: unknown }).dataUrl || "").trim();
}

function getQuickPhotoArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function getQuickPOPhotosForPO(
  checkIns: Array<Record<string, unknown>>,
  poNumber: unknown,
) {
  const photos: Array<{
    id: string;
    dataUrl: string;
    title: string;
    subtitle: string;
  }> = [];
  const seenDataUrls = new Set<string>();

  checkIns
    .filter((checkIn) => checkInMatchesQuickPO(checkIn, poNumber))
    .forEach((checkIn) => {
      const checkInPONumber = String(checkIn.poNumber || poNumber || "PO");
      const checkedInAt = String(checkIn.checkedInAt || checkIn.createdAt || "");
      const addPhoto = (
        photo: unknown,
        title: string,
        subtitleParts: Array<string | undefined>,
      ) => {
        const dataUrl = getQuickPhotoDataUrl(photo);

        if (!dataUrl || seenDataUrls.has(dataUrl)) {
          return;
        }

        seenDataUrls.add(dataUrl);
        photos.push({
          id: `${checkIn.id || checkInPONumber}-${photos.length}`,
          dataUrl,
          title,
          subtitle: subtitleParts.filter(Boolean).join(" • "),
        });
      };

      addPhoto(checkIn.locationPhoto, "PO Location Photo", [
        `PO ${checkInPONumber}`,
        checkedInAt ? formatQuickLookupDate(checkedInAt) : "",
      ]);

      const materials = Array.isArray(checkIn.materials)
        ? checkIn.materials
        : Array.isArray(checkIn.items)
          ? checkIn.items
          : [];

      materials.forEach((material, materialIndex) => {
        const materialRecord = material as Record<string, unknown>;
        const label = getLookupItemLabel(materialRecord);
        const location = String(materialRecord.location || "").trim();
        const materialName = label.description || `Material ${materialIndex + 1}`;
        const subtitleParts = [
          `PO ${checkInPONumber}`,
          materialName,
          location,
        ];

        getQuickPhotoArray(materialRecord.locationPhotos).forEach((photo) => {
          addPhoto(photo, "Location Photo", subtitleParts);
        });
        addPhoto(materialRecord.locationPhoto, "Location Photo", subtitleParts);

        getQuickPhotoArray(materialRecord.damagePhotos).forEach((photo) => {
          addPhoto(photo, "Damage Photo", subtitleParts);
        });
        addPhoto(materialRecord.damagePhoto, "Damage Photo", subtitleParts);
      });
    });

  return photos;
}

function formatQuickLookupDate(value: unknown) {
  if (typeof value !== "string" || !value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

async function copyTextToClipboard(value: string) {
  const text = value.trim();

  if (!text) {
    return;
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.setAttribute("readonly", "true");
  textArea.style.position = "fixed";
  textArea.style.left = "-9999px";
  document.body.appendChild(textArea);
  textArea.select();
  document.execCommand("copy");
  document.body.removeChild(textArea);
}

function normalizeEmployeeName(name: string) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function createEmployeeAliasMap(users: Partial<UserProfile>[]) {
  const firstNameCounts = new Map<string, number>();
  const aliasMap: Record<string, string> = {};

  users.forEach((user) => {
    const displayName = getProfileDisplayName(user);
    const firstNameKey = normalizeEmployeeName(displayName.split(/\s+/)[0] || "");

    if (firstNameKey) {
      firstNameCounts.set(firstNameKey, (firstNameCounts.get(firstNameKey) || 0) + 1);
    }
  });

  users.forEach((user) => {
    const displayName = getProfileDisplayName(user);
    const firstName = displayName.split(/\s+/)[0] || "";
    const aliases = [
      displayName,
      user?.driverName || "",
      user?.displayName || "",
      String(user?.email || "").split("@")[0] || "",
    ];
    const firstNameKey = normalizeEmployeeName(firstName);

    if (firstNameKey && firstNameCounts.get(firstNameKey) === 1) {
      aliases.push(firstName);
    }

    aliases.forEach((alias) => {
      const key = normalizeEmployeeName(alias);

      if (key && displayName) {
        aliasMap[key] = displayName;
      }
    });
  });

  return aliasMap;
}

function getEmployeeNameAliases(
  user: Partial<UserProfile> | null | undefined,
) {
  const displayName = getProfileDisplayName(user);
  const emailPrefix = String(user?.email || "").split("@")[0] || "";
  const candidateNames = [
    user?.driverName || "",
    user?.displayName || "",
    displayName,
    emailPrefix,
    displayName.split(/\s+/)[0] || "",
    String(user?.driverName || "").split(/\s+/)[0] || "",
  ];
  const seenAliases = new Set<string>();

  return candidateNames
    .map((name) => String(name || "").trim())
    .filter((name) => {
      const key = normalizeEmployeeName(name);

      if (!key || seenAliases.has(key)) {
        return false;
      }

      seenAliases.add(key);
      return true;
    });
}

function getCanonicalEmployeeName(
  name: string,
  aliasMap: Record<string, string>,
) {
  const key = normalizeEmployeeName(name);

  return aliasMap[key] || name;
}

function areEmployeeNamesEqual(
  firstName: string,
  secondName: string,
  aliasMap: Record<string, string>,
) {
  return (
    normalizeEmployeeName(getCanonicalEmployeeName(firstName, aliasMap)) ===
    normalizeEmployeeName(getCanonicalEmployeeName(secondName, aliasMap))
  );
}

function isActiveEmployee(user: Partial<UserProfile> | null | undefined) {
  return (
    user?.status === "approved" &&
    user?.role !== "supplier" &&
    user?.workView !== "supplier" &&
    user?.employeeActive !== false
  );
}

function isAssignableDeliveryDriver(
  user: Partial<UserProfile> | null | undefined,
) {
  return (
    user?.role !== "supplier" &&
    user?.workView !== "supplier" &&
    user?.employeeActive !== false &&
    user?.status !== "disabled" &&
    user?.role !== "pending"
  );
}

function getDeliveryDriverName(
  user: Partial<UserProfile> | null | undefined,
) {
  return String(user?.driverName || getProfileDisplayName(user) || "").trim();
}

const YARD_TEAM_BOARD_BLOCKED_EMAILS = new Set([
  "cann0nhyde32@gmail.com",
  "chad.cardetailer@gmail.com",
  "tdcarr95@gmail.com",
]);

function isYardTeamBoardBlockedForUser(
  user: Partial<UserProfile> | null | undefined,
) {
  return YARD_TEAM_BOARD_BLOCKED_EMAILS.has(
    String(user?.email || "").trim().toLowerCase(),
  );
}

const LEGACY_ROLE_PAGE_IDS: Record<string, string[]> = {
  driver: [
    "dashboard",
    "south",
    "supplier-runs-check",
    "supplier-runs-calendar",
    "south-calendar",
    "deliveries",
    "deliveries-calendar",
    "deliveries-queue",
    "deliveries-route-planner",
  ],
  receiving: [
    "dashboard",
    "receiving",
    "yard-documents",
    "check-in",
    "today",
    "search",
    "trace",
  ],
  "yard-tasks": ["dashboard", "yard-team-board", "yard-tasks", "yard-map"],
  south: [
    "dashboard",
    "south",
    "south-overview",
    "supplier-runs-add",
    "their-truck-pos",
    "their-truck-overview",
    "supplier-runs-dispatch",
    "supplier-runs-check",
    "supplier-runs-calendar",
    "south-calendar",
    "their-truck-calendar",
    "po-calendar",
    "their-truck-history",
    "supplier-runs-history",
  ],
  delivery: [
    "dashboard",
    "deliveries",
    "deliveries-add",
    "deliveries-dispatch",
    "deliveries-calendar",
    "deliveries-queued-upcoming",
    "deliveries-queue",
    "deliveries-route-planner",
    "deliveries-history",
  ],
  sales: [
    "dashboard",
    "south",
    "south-overview",
    "supplier-runs-add",
    "their-truck-pos",
    "their-truck-overview",
    "south-calendar",
    "their-truck-calendar",
    "po-calendar",
    "their-truck-history",
    "trace",
    "sales",
    "order-flow",
    "order-builds",
    "sales-orders",
    "sales-leads",
    "customers-add",
    "customers-view",
    "sales-tools",
    "sales-converter",
    "documents",
    "stocking-handbook",
    "trex-price-book",
    "timbertech-price-book",
    "woodgrain-price-book",
    "inventory",
  ],
  accounting: [
    "dashboard",
    "accounting",
    "accounting-expenses",
    "accounting-customers",
    "accounting-inventory-value",
    "accounting-inventory-value-items",
    "customer-payment-links",
  ],
};

type UserProfile = {
  id: string;
  uid?: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
  role?: string;
  workView?: string;
  permissions?: string[];
  status?: string;
  employeeActive?: boolean;
  driverName?: string;
  vendorId?: string;
  vendorName?: string;
  approvedAt?: string | null;
  approvedBy?: string;
  [key: string]: unknown;
};

type CheckIn = {
  id: string;
  receivingTruckType?: string;
  receivingTruckLabel?: string;
  [key: string]: unknown;
};

type YardTask = {
  id: string;
  title?: string;
  priority?: number;
  area?: string;
  assignedTo?: string;
  notes?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string | null;
  [key: string]: unknown;
};

type OrderAssignment = {
  type: string;
  customerId?: string;
  customerAccountNumber?: string;
  internalReference?: string;
  businessName?: string;
  orderedBy?: string;
  jobName?: string;
};

type SupplierRunItem = {
  id: string;
  quantity?: string;
  itemNumber?: string;
  description: string;
  internalReference?: string;
  materialUse?: string;
  orderNumber?: string;
  customerName?: string;
  returnNotes?: string;
  easilyDamaged?: boolean;
  pickedUp: boolean;
  pickedUpAt?: string | null;
  pickupPhoto?: unknown | null;
  pickupPhotos?: unknown[] | null;
};

type SupplierRun = {
  id: string;
  poNumber?: string;
  vendor?: string;
  scheduledDate?: string;
  orderedBy?: string;
  customerName?: string;
  driver?: string;
  supplierAddress?: string;
  createdByName?: string;
  createdByEmail?: string;
  createdById?: string;
  vehicleId?: string;
  vehicleTitle?: string;
  vehicleBadge?: string;
  dispatchStatus?: string;
  items?: SupplierRunItem[];
  status?: string;
  stopWorkflowVersion?: number;
  stopArrivedAt?: string | null;
  stopCompletedAt?: string | null;
  [key: string]: unknown;
};

type TheirTruckPO = {
  id: string;
  poNumber?: string;
  deliveryDate?: string;
  vendor?: string;
  customerName?: string;
  isStock?: boolean;
  items?: Array<Record<string, unknown>>;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type DeliveryItem = {
  id: string;
  quantity?: string;
  description: string;
  delivered: boolean;
};

type Delivery = {
  id: string;
  orderNumber: string;
  customerName: string;
  address: string;
  contactName?: string;
  contactPhone?: string;
  phoneNumber?: string;
  customerTextUpdatesEnabled?: boolean;
  driver: string;
  deliveryType?: string;
  unloadType: string;
  forkliftType?: string;
  hasHardware?: boolean;
  needsTarp?: boolean;
  driverTargetArrivalTime?: string;
  hardwareChecked?: boolean;
  deliveryLocationNotes?: string;
  generalNotes?: string;
  deliveryNotes?: string;
  items: DeliveryItem[];
  deliveryPhoto?: unknown | null;
  deliveryPhotos?: unknown[];
  hardwarePhoto?: unknown | null;
  hardwarePhotos?: unknown[];
  delivered?: boolean;
  deliveredAt?: string;
  completedAt?: string | null;
  dispatchStatus?: string;
  deliveryScope?: string;
  deliveryScopeNotes?: string;
  deliveryDate?: string;
  deliveryTimeSlot?: string;
  deliveryOriginName?: string;
  deliveryOriginAddress?: string;
  oneWayDriveMinutes?: number;
  estimatedDurationMinutes?: number;
  drivers?: string[];
  vehicleId?: string;
  vehicleTitle?: string;
  vehicleBadge?: string;
  dispatchAssignments?: Array<{
    id?: string;
    driver?: string;
    vehicleId?: string;
    vehicleTitle?: string;
    vehicleBadge?: string;
  }>;
  status: string;
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
};

type SalesReport = {
  id?: string;
  month: string;
  cashCardSales?: number;
  chargeSales?: number;
  topSpenders?: Array<{
    id?: string;
    name?: string;
    amount?: number;
  }>;
  [key: string]: unknown;
};

type SalesOrder = {
  id: string;
  orderNumber: string;
  customerId?: string;
  customerName?: string;
  phone?: string;
  customerTextUpdatesEnabled?: boolean;
  poNumbers?: string[];
  status?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type SalesLead = {
  id: string;
  companyName?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  leadType?: string;
  source?: string;
  status?: string;
  ownerName?: string;
  nextFollowUp?: string;
  notes?: string;
  createdByName?: string;
  createdById?: string;
  assignmentHistory?: Array<Record<string, unknown>>;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type StockingHandbookItem = {
  id: string;
  category?: string;
  name?: string;
  sku?: string;
  grade?: string;
  nominalDimension?: string;
  actualDimension?: string;
  unitSize?: string;
  stockingLengths?: string;
  notes?: string;
  keywords?: string;
  source?: string;
  archived?: boolean;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type CustomerContact = {
  id: string;
  label?: string;
  name?: string;
  phone?: string;
  email?: string;
};

type Customer = {
  id: string;
  name?: string;
  companyName?: string;
  accountNumber?: string;
  email?: string;
  website?: string;
  address?: string;
  streetAddress?: string;
  state?: string;
  zip?: string;
  contacts?: CustomerContact[];
  needsPaymentLink?: boolean;
  paymentLinkContactId?: string;
  paymentLinkNotes?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type CustomerPaymentLink = {
  id: string;
  month: string;
  customerId: string;
  customerName?: string;
  accountNumber?: string;
  contactId?: string;
  contactLabel?: string;
  contactName?: string;
  contactEmail?: string;
  status?: string;
  notes?: string;
  sentAt?: string;
  paidAt?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type CustomerStatement = {
  id: string;
  customerId: string;
  customerName?: string;
  accountNumber?: string;
  statementMonth: string;
  balanceDueCents?: number;
  dueDate?: string;
  status?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type EmailListEntry = {
  id: string;
  email: string;
  name?: string;
  companyName?: string;
  source?: string;
  customerId?: string;
  contactId?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

type VehicleSetting = {
  id: string;
  title?: string;
  badge?: string;
  bouncieName?: string;
  yearMakeModel?: string;
  [key: string]: unknown;
};

type DeliverySettings = {
  id?: string;
  unloadDurations?: Record<string, number>;
  returnDurationMinutes?: number;
  calendarBlockOffs?: Array<{
    id: string;
    date: string;
    reason: string;
    icon?: string;
    backgroundColor?: string;
    mode?: "allDay" | "limitedHours";
    openStart?: string;
    openEnd?: string;
    restoreBlockOff?: {
      id: string;
      date: string;
      reason: string;
      icon?: string;
      backgroundColor?: string;
      mode?: "allDay" | "limitedHours";
      openStart?: string;
      openEnd?: string;
    };
  }>;
  updatedAt?: string;
  [key: string]: unknown;
};

type VendorSetting = {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  contacts?: Array<{
    id: string;
    name?: string;
    products?: string;
    phone?: string;
    email?: string;
  }>;
  deliveryCadence?: string;
  routeOrder?: number;
  active?: boolean;
};

type VendorSettings = {
  id?: string;
  vendors?: VendorSetting[];
  updatedAt?: string;
  [key: string]: unknown;
};

type InventorySettings = {
  id?: string;
  removedItemNumbers: string[];
  customItems: Array<Record<string, unknown>>;
  updatedAt?: string;
  [key: string]: unknown;
};

function canDeleteRecord(label: string, requiredCode = DELETE_PO_CODE) {
  const enteredCode = window.prompt(
    `Enter the internal delete code to delete ${label}.`,
  );

  if (enteredCode === null) {
    return false;
  }

  if (enteredCode.trim() !== requiredCode) {
    window.alert("Incorrect delete code. Nothing was deleted.");
    return false;
  }

  return true;
}

function canArchiveRecord(label: string) {
  const enteredCode = window.prompt(
    `Enter the internal archive code to archive ${label}.`,
  );

  if (enteredCode === null) {
    return false;
  }

  if (enteredCode.trim() !== DELETE_PO_CODE) {
    window.alert("Incorrect archive code. Nothing was archived.");
    return false;
  }

  return true;
}

function canEditRecord(label: string) {
  const enteredCode = window.prompt(
    `Enter the internal edit code to change ${label}.`,
  );

  if (enteredCode === null) {
    return false;
  }

  if (enteredCode.trim() !== DELETE_PO_CODE) {
    window.alert("Incorrect edit code. Nothing was changed.");
    return false;
  }

  return true;
}

function isSuperAdminProfile(userProfile: UserProfile | null) {
  return Boolean(
    userProfile?.email &&
      SUPER_ADMIN_EMAILS.includes(userProfile.email.toLowerCase()),
  );
}

function isSuperAdminEmail(email?: string | null) {
  return Boolean(
    email && SUPER_ADMIN_EMAILS.includes(email.toLowerCase()),
  );
}

function isDeliverySchedulePasswordExemptEmail(email?: string | null) {
  return DELIVERY_SCHEDULE_PASSWORD_EXEMPT_EMAILS.has(
    String(email || "").trim().toLowerCase(),
  );
}

function getUserRole(
  userProfile: UserProfile | null,
  currentUserEmail?: string | null,
) {
  if (isSuperAdminEmail(currentUserEmail || userProfile?.email)) {
    return "superAdmin";
  }

  if (!userProfile || userProfile.status !== "approved") {
    return "pending";
  }

  if (isSuperAdminProfile(userProfile)) {
    return "superAdmin";
  }

  return userProfile.role || "pending";
}

function getPresetRole(role: string) {
  if (
    role === "superAdmin" ||
    role === "admin" ||
    role === "pending" ||
    role === "supplier"
  ) {
    return role;
  }

  return "customer";
}

function getWorkView(userProfile: UserProfile | null, role: string) {
  if (role === "supplier" || userProfile?.role === "supplier") {
    return "supplier";
  }

  const profileWorkView = userProfile?.workView;

  if (typeof profileWorkView === "string" && profileWorkView) {
    return profileWorkView;
  }

  if (isSuperAdminEmail(userProfile?.email)) {
    return "main";
  }

  if (
    ["driver", "sales", "receiving", "south", "delivery", "accounting", "supplier"].includes(
      role,
    )
  ) {
    return role;
  }

  return "operations";
}

function getAllowedPageIdsForRole(role: string) {
  if (role === "superAdmin") {
    return [
      "new-home",
      "new-fulfillment",
      "new-build",
      "dashboard",
      "driver-dashboard",
      "receiving",
      "check-in",
      "today",
      "search",
      "trace",
      "yard-documents",
      "yard-team-board",
      "yard-tasks",
      "yard-map",
      "documents",
      "dispatch",
      "south",
      "south-overview",
      "supplier-runs-add",
      "their-truck-pos",
      "their-truck-overview",
      "supplier-runs-dispatch",
      "supplier-runs-check",
      "supplier-runs-calendar",
      "south-calendar",
      "their-truck-calendar",
      "po-calendar",
      "their-truck-history",
      "supplier-runs-history",
      "deliveries",
      "deliveries-add",
      "deliveries-dispatch",
      "deliveries-calendar",
      "deliveries-queued-upcoming",
      "deliveries-queue",
      "deliveries-route-planner",
      "deliveries-history",
      "sales",
      "sales-leads",
      "quote-requests",
      "order-flow",
      "order-builds",
      "sales-orders",
      "sales-leads",
      "customers-add",
      "customers-view",
      "sales-tools",
      "sales-converter",
      "trace",
      "stocking-handbook",
      "trex-price-book",
      "timbertech-price-book",
      "woodgrain-price-book",
      "inventory",
      "accounting",
      "accounting-expenses",
      "accounting-customers",
      "accounting-inventory-value",
      "accounting-inventory-value-items",
      "customer-payment-links",
      "fleet",
      "admin",
      "user-admin",
      "employee-records",
      "email-list",
      "delivery-settings",
      "route-areas",
      "twilio-settings",
      "vendor-settings",
      "pod-pickups",
      "sales-report",
      "supplier-chat",
      "bouncie",
    ];
  }

  if (role === "admin") {
    return [
      "dashboard",
      "driver-dashboard",
      "receiving",
      "check-in",
      "today",
      "search",
      "trace",
      "yard-documents",
      "yard-team-board",
      "yard-tasks",
      "yard-map",
      "documents",
      "dispatch",
      "south",
      "south-overview",
      "supplier-runs-add",
      "their-truck-pos",
      "their-truck-overview",
      "supplier-runs-dispatch",
      "supplier-runs-check",
      "supplier-runs-calendar",
      "south-calendar",
      "their-truck-calendar",
      "po-calendar",
      "their-truck-history",
      "supplier-runs-history",
      "pod-pickups",
      "deliveries",
      "deliveries-add",
      "deliveries-dispatch",
      "deliveries-calendar",
      "deliveries-queued-upcoming",
      "deliveries-queue",
      "deliveries-route-planner",
      "deliveries-history",
      "sales",
      "quote-requests",
      "order-flow",
      "order-builds",
      "sales-orders",
      "sales-leads",
      "customers-add",
      "customers-view",
      "sales-tools",
      "sales-converter",
      "trace",
      "stocking-handbook",
      "trex-price-book",
      "timbertech-price-book",
      "woodgrain-price-book",
      "inventory",
      "accounting",
      "accounting-expenses",
      "accounting-customers",
      "accounting-inventory-value",
      "accounting-inventory-value-items",
      "customer-payment-links",
      "admin",
      "employee-records",
      "email-list",
      "delivery-settings",
      "route-areas",
      "twilio-settings",
      "vendor-settings",
      "sales-report",
      "supplier-chat",
    ];
  }

  if (role === "customer") {
    return ["dashboard"];
  }

  if (role === "supplier") {
    return ["supplier-chat"];
  }

  return [];
}

function getAllowedPageIds(
  role: string,
  permissions?: unknown,
  workView?: string,
) {
  const presetRole = getPresetRole(role);

  if (presetRole === "supplier" || workView === "supplier") {
    return ["supplier-chat"];
  }
  const addParentPageIds = (pageIds: string[]) => {
    const nextPageIds = [...pageIds];

    if (
      pageIds.some((pageId) =>
        [
          "south-overview",
          "supplier-runs-add",
          "their-truck-pos",
          "their-truck-overview",
          "supplier-runs-check",
          "supplier-runs-calendar",
          "south-calendar",
          "their-truck-calendar",
          "po-calendar",
          "their-truck-history",
          "supplier-runs-history",
        ].includes(pageId),
      )
    ) {
      nextPageIds.push("south");
    }

    if (
      pageIds.some((pageId) =>
        [
          "receiving",
          "yard-documents",
          "check-in",
          "today",
          "search",
          "trace",
        ].includes(pageId),
      )
    ) {
      nextPageIds.push("receiving");
    }

    if (
      pageIds.some((pageId) =>
        [
          "sales-orders",
          "sales-leads",
          "quote-requests",
          "customers-add",
          "customers-view",
          "sales-tools",
          "sales-converter",
        ].includes(pageId),
      )
    ) {
      nextPageIds.push("sales");
    }

    return nextPageIds;
  };
  const addWorkViewPageIds = (pageIds: string[]) => {
    const nextPageIds = addParentPageIds(pageIds);

    if (nextPageIds.includes("order-flow")) {
      nextPageIds.push("order-builds");
    }

    if (workView === "dispatch-ops") {
      nextPageIds.push(
        "deliveries-add",
        "receiving",
        "check-in",
        "today",
        "search",
        "trace",
      );
    }

    if (workView === "main") {
      nextPageIds.push(
        "order-flow",
        "order-builds",
        "trace",
        "deliveries",
        "deliveries-calendar",
        "deliveries-queued-upcoming",
        "sales",
        "sales-leads",
        "sales-tools",
        "sales-converter",
      );
    }

    if (["driver", "receiving"].includes(String(workView || ""))) {
      nextPageIds.push("south");
      nextPageIds.push("supplier-runs-check");

      if (workView === "receiving") {
        nextPageIds.push("yard-documents");
      }

      if (workView === "driver") {
        nextPageIds.push(
          "supplier-runs-calendar",
          "south-calendar",
          "deliveries",
          "deliveries-queue",
          "deliveries-calendar",
          "deliveries-route-planner",
        );
      }
    }

    return nextPageIds.filter(
      (pageId, index, currentPageIds) =>
        currentPageIds.indexOf(pageId) === index,
    );
  };

  if (presetRole === "superAdmin") {
    return getAllowedPageIdsForRole(presetRole);
  }

  if (Array.isArray(permissions) && permissions.length > 0) {
    const pageIds = [
      "dashboard",
      ...permissions.filter(
        (permission): permission is string =>
          typeof permission === "string" &&
          !["fleet", "bouncie"].includes(permission),
      ),
    ];

    if (
      pageIds.includes("deliveries") ||
      pageIds.includes("deliveries-queued-upcoming") ||
      pageIds.includes("deliveries-queue") ||
      pageIds.includes("deliveries-calendar") ||
      pageIds.includes("deliveries-route-planner")
    ) {
      pageIds.push("deliveries");
      pageIds.push(
        "deliveries-queue",
        "deliveries-queued-upcoming",
        "deliveries-calendar",
        "deliveries-route-planner",
      );
    }

    if (
      (pageIds.includes("stocking-handbook") ||
        pageIds.includes("trex-price-book") ||
        pageIds.includes("timbertech-price-book") ||
        pageIds.includes("woodgrain-price-book") ||
        pageIds.includes("inventory")) &&
      !pageIds.includes("documents")
    ) {
      pageIds.push("documents");
    }

    if (
      pageIds.includes("accounting") &&
      !pageIds.includes("accounting-expenses")
    ) {
      pageIds.push("accounting-expenses");
    }

    if (
      pageIds.includes("accounting") &&
      !pageIds.includes("accounting-inventory-value")
    ) {
      pageIds.push("accounting-inventory-value");
    }

    if (
      pageIds.includes("accounting") &&
      !pageIds.includes("accounting-inventory-value-items")
    ) {
      pageIds.push("accounting-inventory-value-items");
    }

    return addWorkViewPageIds(pageIds);
  }

  if (LEGACY_ROLE_PAGE_IDS[role]) {
    return addWorkViewPageIds(LEGACY_ROLE_PAGE_IDS[role]);
  }

  return addWorkViewPageIds(getAllowedPageIdsForRole(presetRole));
}

function PageLoadingFallback() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-10 pt-4 sm:px-6 lg:px-8">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
          Loading
        </p>
        <div className="mt-4 space-y-3">
          <div className="h-7 w-56 animate-pulse rounded-full bg-slate-100" />
          <div className="h-4 w-full max-w-xl animate-pulse rounded-full bg-slate-100" />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="h-24 animate-pulse rounded-2xl bg-slate-50" />
            <div className="h-24 animate-pulse rounded-2xl bg-slate-50" />
            <div className="h-24 animate-pulse rounded-2xl bg-slate-50" />
          </div>
        </div>
      </div>
    </div>
  );
}

function RecordsLoadingStatus({ isReceiving }: { isReceiving: boolean }) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const isTakingLonger = elapsedSeconds >= 8;
  const isSignificantlyDelayed = elapsedSeconds >= 18;
  const title = isReceiving
    ? isTakingLonger
      ? "Receiving is still syncing"
      : "Loading Receiving records"
    : isTakingLonger
      ? "Records are still syncing"
      : "Updating app records";
  const description = isReceiving
    ? "Connecting to check-ins, South pickups, Their Truck POs, and yard tasks."
    : "Connecting to the latest records for this page.";

  return (
    <div
      className={`mt-3 overflow-hidden rounded-2xl border px-4 py-3 shadow-sm ${
        isSignificantlyDelayed
          ? "border-amber-300 bg-amber-50"
          : "border-blue-200 bg-blue-50/80"
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            isSignificantlyDelayed
              ? "bg-amber-100 text-amber-700"
              : "bg-blue-100 text-blue-700"
          }`}
        >
          <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p
              className={`text-sm font-black ${
                isSignificantlyDelayed ? "text-amber-950" : "text-slate-900"
              }`}
            >
              {title}
            </p>
            {isTakingLonger ? (
              <span className="text-xs font-bold tabular-nums text-slate-500">
                {elapsedSeconds}s
              </span>
            ) : null}
          </div>

          <p className="mt-0.5 text-xs font-semibold leading-5 text-slate-600 sm:text-sm">
            {description}
          </p>

          {isTakingLonger ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p
                className={`text-xs font-bold ${
                  isSignificantlyDelayed ? "text-amber-800" : "text-blue-700"
                }`}
              >
                {isSignificantlyDelayed
                  ? "This is taking longer than usual. Check the connection, then retry if needed."
                  : "A larger record sync can take a few extra seconds. You can stay on this page."}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry loading
              </button>
            </div>
          ) : (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-blue-100">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-blue-500" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PendingApproval({
  currentUser,
  userProfile,
  syncError,
  onSignOut,
}: {
  currentUser: User;
  userProfile: UserProfile | null;
  syncError?: string;
  onSignOut: () => void;
}) {
  const isDisabled = userProfile?.status === "disabled";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F7F5] px-4 py-8">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl sm:p-8">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-[#FC2C38]">
          Capital Dispatch
        </p>

        <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-900">
          {isDisabled ? "Access disabled" : "Waiting for approval"}
        </h1>

        <p className="mt-3 text-sm font-semibold leading-6 text-slate-500">
          {isDisabled
            ? "Your account does not currently have access to this app."
            : "Your sign-in worked. A super admin needs to approve your account and assign your role before you can view app data."}
        </p>

        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-left">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
            Signed in as
          </p>
          <p className="mt-1 truncate text-sm font-black text-slate-900">
            {currentUser.email || "Unknown email"}
          </p>
        </div>

        {syncError ? (
          <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm font-semibold text-red-700">
            User profile was not saved: {syncError}
          </div>
        ) : null}

        <button
          type="button"
          onClick={onSignOut}
          className="mt-6 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-100"
        >
          Sign out
        </button>
      </section>
    </main>
  );
}

function isInteractiveElement(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(
    target.closest(
      'input, textarea, select, button, [contenteditable="true"]',
    ),
  );
}

function activeElementIsEditing() {
  const activeElement = document.activeElement;

  if (!(activeElement instanceof HTMLElement)) {
    return false;
  }

  return (
    ["INPUT", "TEXTAREA", "SELECT"].includes(activeElement.tagName) ||
    activeElement.isContentEditable
  );
}

function isSouthPickupRefreshWindow(date = new Date()) {
  const minutesSinceMidnight = date.getHours() * 60 + date.getMinutes();

  return minutesSinceMidnight >= 8 * 60 + 30 && minutesSinceMidnight <= 15 * 60 + 30;
}

function isUnassignedSouthRun(supplierRun: SupplierRun) {
  return (
    supplierRun.status !== "complete" &&
    (supplierRun.dispatchStatus === "needsDispatch" || !supplierRun.driver)
  );
}

function getSouthCheckInCompletionUpdates(
  supplierRuns: SupplierRun[],
  checkIns: CheckIn[],
) {
  const linkedCheckInsByRunId = checkIns.reduce<Map<string, CheckIn[]>>(
    (linkedCheckIns, checkIn) => {
      const sourceSupplierRunId = String(
        checkIn.sourceSupplierRunId || "",
      ).trim();

      if (!sourceSupplierRunId) {
        return linkedCheckIns;
      }

      linkedCheckIns.set(sourceSupplierRunId, [
        ...(linkedCheckIns.get(sourceSupplierRunId) || []),
        checkIn,
      ]);
      return linkedCheckIns;
    },
    new Map(),
  );

  return supplierRuns.flatMap((supplierRun) => {
    const linkedCheckIns = linkedCheckInsByRunId.get(supplierRun.id) || [];

    if (linkedCheckIns.length === 0 || !Array.isArray(supplierRun.items)) {
      return [];
    }

    const receivedItemIds = new Set(
      linkedCheckIns.flatMap((checkIn) => {
        const sourceItemIds = Array.isArray(checkIn.sourceSupplierRunItemIds)
          ? checkIn.sourceSupplierRunItemIds
          : [];
        const materials = Array.isArray(checkIn.materials)
          ? checkIn.materials
          : [];

        return [
          ...sourceItemIds,
          ...materials.map((material) =>
            material && typeof material === "object"
              ? (material as Record<string, unknown>).sourceItemId
              : "",
          ),
        ]
          .map((itemId) => String(itemId || "").trim())
          .filter(Boolean);
      }),
    );

    if (receivedItemIds.size === 0) {
      return [];
    }

    const checkedInAt = linkedCheckIns
      .map((checkIn) => String(checkIn.checkedInAt || ""))
      .filter(Boolean)
      .sort()
      .at(-1) || new Date().toISOString();
    let itemsChanged = false;
    const reconciledItems = supplierRun.items.map((item) => {
      if (
        !receivedItemIds.has(String(item.id || "")) ||
        isSupplierRunItemComplete(item)
      ) {
        return item;
      }

      itemsChanged = true;
      return {
        ...item,
        pickedUp: true,
        pickedUpAt: checkedInAt,
      };
    });
    const allItemsReceived =
      reconciledItems.length > 0 &&
      reconciledItems.every(isSupplierRunItemComplete);
    const completionChanged =
      allItemsReceived &&
      (supplierRun.status !== "complete" || !supplierRun.stopCompletedAt);

    if (!itemsChanged && !completionChanged) {
      return [];
    }

    return [
      {
        id: supplierRun.id,
        ...(itemsChanged ? { items: reconciledItems } : {}),
        ...(allItemsReceived
          ? {
              status: "complete",
              completedAt: supplierRun.completedAt || checkedInAt,
              stopCompletedAt: supplierRun.stopCompletedAt || checkedInAt,
            }
          : {}),
      },
    ];
  });
}

function refreshAndRestorePage(pageId: string) {
  try {
    sessionStorage.setItem(REFRESH_PAGE_STORAGE_KEY, pageId);
  } catch (error) {
    console.warn("Unable to save refresh page:", error);
  }

  window.location.reload();
}

function PullToRefresh() {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startYRef = useRef(0);
  const isTrackingRef = useRef(false);

  useEffect(() => {
    function handleTouchStart(event: TouchEvent) {
      if (
        event.touches.length !== 1 ||
        window.scrollY > 2 ||
        isInteractiveElement(event.target)
      ) {
        isTrackingRef.current = false;
        return;
      }

      startYRef.current = event.touches[0]?.clientY || 0;
      isTrackingRef.current = true;
    }

    function handleTouchMove(event: TouchEvent) {
      if (!isTrackingRef.current || event.touches.length !== 1) {
        return;
      }

      const currentY = event.touches[0]?.clientY || 0;
      const distance = currentY - startYRef.current;

      if (distance <= 0 || window.scrollY > 2) {
        setPullDistance(0);
        return;
      }

      if (distance > 12) {
        event.preventDefault();
      }

      setPullDistance(Math.min(distance, 120));
    }

    function handleTouchEnd() {
      if (!isTrackingRef.current) {
        return;
      }

      isTrackingRef.current = false;

      if (pullDistance >= 78) {
        setIsRefreshing(true);
        window.setTimeout(() => {
          window.location.reload();
        }, 150);
        return;
      }

      setPullDistance(0);
    }

    window.addEventListener("touchstart", handleTouchStart, {
      passive: true,
    });
    window.addEventListener("touchmove", handleTouchMove, {
      passive: false,
    });
    window.addEventListener("touchend", handleTouchEnd);
    window.addEventListener("touchcancel", handleTouchEnd);

    return () => {
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [pullDistance]);

  if (pullDistance <= 0 && !isRefreshing) {
    return null;
  }

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center px-4 pt-3"
      style={{
        transform: `translateY(${Math.max(0, pullDistance - 70)}px)`,
      }}
    >
      <div className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-black uppercase tracking-[0.14em] text-slate-600 shadow-lg">
        {isRefreshing
          ? "Refreshing..."
          : pullDistance >= 78
            ? "Release to refresh"
            : "Pull to refresh"}
      </div>
    </div>
  );
}

const APP_BUILD_VERSION = import.meta.env.VITE_APP_VERSION || 'dev'

function AppUpdateNotice({ currentPage }: { currentPage: string }) {
  const [latestVersion, setLatestVersion] = useState('')

  useEffect(() => {
    let isActive = true

    async function checkForUpdate() {
      try {
        const response = await fetch(`/app-version.json?check=${Date.now()}`, {
          cache: 'no-store',
        })
        if (!response.ok) return

        const payload = (await response.json()) as { version?: string }
        if (
          isActive &&
          payload.version &&
          payload.version !== APP_BUILD_VERSION
        ) {
          setLatestVersion(payload.version)
        }
      } catch {
        // Update checks are best-effort and should never interrupt app use.
      }
    }

    checkForUpdate()
    const interval = window.setInterval(checkForUpdate, 5 * 60 * 1000)

    return () => {
      isActive = false
      window.clearInterval(interval)
    }
  }, [])

  if (!latestVersion) return null

  return (
    <div
      className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-blue-950 shadow-sm"
      role="status"
      aria-live="polite"
    >
      <div className="min-w-0">
        <p className="text-sm font-black">The app has been updated</p>
        <p className="mt-0.5 text-xs font-semibold text-blue-800">
          Refresh to load the latest version and fixes.
        </p>
      </div>
      <button
        type="button"
        onClick={() => refreshAndRestorePage(currentPage)}
        className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-blue-700 px-3 py-2 text-xs font-black text-white shadow-sm transition hover:bg-blue-800"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Refresh app
      </button>
    </div>
  )
}

export default function App() {
  const [isCustomerPortalActive, setIsCustomerPortalActive] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("portal") !== "employee";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    function syncPortalFromUrl() {
      setIsCustomerPortalActive(
        new URLSearchParams(window.location.search).get("portal") !== "employee",
      );
    }

    window.addEventListener("popstate", syncPortalFromUrl);
    return () => window.removeEventListener("popstate", syncPortalFromUrl);
  }, []);

  const [currentPage, setCurrentPage] =
    useState(() => {
      try {
        return sessionStorage.getItem(REFRESH_PAGE_STORAGE_KEY) || "dashboard";
      } catch {
        return "dashboard";
      }
    });
  const [selectedSalesLeadId, setSelectedSalesLeadId] = useState("");
  const [shouldOpenTruckMapExpanded, setShouldOpenTruckMapExpanded] =
    useState(false);
  const [isProtectedOfficeUnlocked, setIsProtectedOfficeUnlocked] =
    useState(false);
  const [isDeliveryScheduleEditUnlocked, setIsDeliveryScheduleEditUnlocked] =
    useState(false);
  const [isDeliveryScheduleAccessOpen, setIsDeliveryScheduleAccessOpen] =
    useState(false);
  const [navigationGroupOverride, setNavigationGroupOverride] =
    useState("");
  const [isNewAppShellActive, setIsNewAppShellActive] = useState(false);
  const [previewUserId, setPreviewUserId] =
    useState("");
  const [traceInitialSearch, setTraceInitialSearch] = useState("");
  const [dispatchDashboardSearch, setDispatchDashboardSearch] =
    useState("");
  const [viewingDashboardOrderNumber, setViewingDashboardOrderNumber] =
    useState("");
  const [
    viewingDeliveryCalendarOrderNumber,
    setViewingDeliveryCalendarOrderNumber,
  ] = useState("");
  const [viewingDashboardDelivery, setViewingDashboardDelivery] =
    useState<Record<string, unknown> | null>(null);
  const [receivingDashboardSearch, setReceivingDashboardSearch] =
    useState("");
  const [receivingCheckInInitialPoNumber, setReceivingCheckInInitialPoNumber] =
    useState("");
  const [copiedReceivingQuickPO, setCopiedReceivingQuickPO] =
    useState("");
  const [viewingReceivingQuickPhotos, setViewingReceivingQuickPhotos] =
    useState<{
      poNumber: string;
      locationLabel?: string;
      photos: Array<{
        id: string;
        dataUrl: string;
        title: string;
        subtitle: string;
      }>;
    } | null>(null);

  useEffect(() => {
    if (currentPage !== "sales-leads") {
      setSelectedSalesLeadId("");
    }
  }, [currentPage]);

  useEffect(() => {
    if (currentPage !== "check-in" && receivingCheckInInitialPoNumber) {
      setReceivingCheckInInitialPoNumber("");
    }
  }, [currentPage, receivingCheckInInitialPoNumber]);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] =
    useState<UserProfile | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [yardTasks, setYardTasks] = useState<YardTask[]>([]);
  const [supplierRuns, setSupplierRuns] = useState<
    SupplierRun[]
  >([]);
  const [theirTruckPOs, setTheirTruckPOs] = useState<TheirTruckPO[]>([]);
  const [receivingSouthLookupRuns, setReceivingSouthLookupRuns] =
    useState<SupplierRun[]>([]);
  const [deliveries, setDeliveries] = useState<
    Delivery[]
  >([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerPaymentLinks, setCustomerPaymentLinks] = useState<
    CustomerPaymentLink[]
  >([]);
  const [customerStatements, setCustomerStatements] = useState<
    CustomerStatement[]
  >([]);
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([]);
  const [salesLeads, setSalesLeads] = useState<SalesLead[]>([]);
  const [podPickups, setPodPickups] = useState<Array<Record<string, unknown>>>(
    [],
  );
  const [orderBuilds, setOrderBuilds] = useState<Array<Record<string, unknown>>>(
    [],
  );
  const [stockingHandbookItems, setStockingHandbookItems] = useState<
    StockingHandbookItem[]
  >([]);
  const [emailList, setEmailList] = useState<EmailListEntry[]>([]);
  const [salesReports, setSalesReports] = useState<SalesReport[]>([]);
  const [vehicleSettings, setVehicleSettings] = useState<VehicleSetting[]>([]);
  const [employeeRecords, setEmployeeRecords] = useState<
    Array<Record<string, unknown>>
  >([]);
  const [deliverySettings, setDeliverySettings] =
    useState<DeliverySettings>(defaultDeliveryScheduleSettings);
  const [vendorSettings, setVendorSettings] =
    useState<VendorSettings>(defaultVendorSettings);
  const [inventorySettings, setInventorySettings] =
    useState<InventorySettings>(defaultInventorySettings);
  const [inventoryCounts, setInventoryCounts] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [inventoryValuations, setInventoryValuations] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [inventoryValueDate, setInventoryValueDate] = useState("");
  const [inventoryItemDetails, setInventoryItemDetails] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const isReconcilingSouthCheckInsRef = useRef(false);
  const isMigratingVendorReturnsRef = useRef(false);
  const [editingDeliveryId, setEditingDeliveryId] =
    useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState("");

  function reportBackgroundSyncError(error: unknown) {
    if ((error as { code?: string })?.code === "permission-denied") {
      return;
    }

    setSyncError(getFirebaseErrorMessage(error));
  }

  const rawUserRole = getUserRole(userProfile, currentUser?.email);
  const userRole = getPresetRole(rawUserRole);
  const isSuperAdmin = userRole === "superAdmin";
  const isApproved =
    isSuperAdmin || userProfile?.status === "approved";

  useEffect(() => {
    if (!currentUser?.uid || !isApproved) {
      return;
    }

    recordUserActivity(currentUser.uid, {
      pageId: currentPage,
      pageLabel: getActivityPageLabel(currentPage),
    }).catch((activityError) => {
      if ((activityError as { code?: string })?.code !== "permission-denied") {
        console.warn("Employee activity could not be recorded.", activityError);
      }
    });
  }, [currentPage, currentUser?.uid, isApproved]);

  useEffect(() => {
    if (!currentUser?.uid || !isApproved) {
      return undefined;
    }

    const userId = currentUser.uid;
    const activity = {
      pageId: currentPage,
      pageLabel: getActivityPageLabel(currentPage),
    };
    const updateLastUsed = () => {
      touchUserActivity(userId, activity).catch((activityError) => {
        if ((activityError as { code?: string })?.code !== "permission-denied") {
          console.warn("Employee last-used time could not be updated.", activityError);
        }
      });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        updateLastUsed();
      }
    };
    const heartbeatId = window.setInterval(updateLastUsed, 5 * 60 * 1000);

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [currentPage, currentUser?.uid, isApproved]);
  const allowedPageIds = useMemo(
    () =>
      getAllowedPageIds(
        userRole,
        userProfile?.permissions,
        getWorkView(userProfile, rawUserRole),
      ),
    [rawUserRole, userRole, userProfile],
  );
  const activeVendors = useMemo(
    () =>
      (Array.isArray(vendorSettings.vendors)
        ? vendorSettings.vendors
        : []
      )
        .filter((vendor) => vendor.active !== false && vendor.name)
        .sort((firstVendor, secondVendor) => {
          const firstOrder = Number(firstVendor.routeOrder) || 999;
          const secondOrder = Number(secondVendor.routeOrder) || 999;

          if (firstOrder !== secondOrder) {
            return firstOrder - secondOrder;
          }

          return firstVendor.name.localeCompare(secondVendor.name);
        }),
    [vendorSettings.vendors],
  );
  const vendorOptions = useMemo(
    () =>
      activeVendors
        .map((vendor) => vendor.name)
        .sort((firstVendor, secondVendor) =>
          firstVendor.localeCompare(secondVendor, undefined, {
            sensitivity: "base",
          }),
        ),
    [activeVendors],
  );
  const vendorRouteOptions = useMemo(
    () => activeVendors.map((vendor) => vendor.name),
    [activeVendors],
  );
  const supplierAddressMap = useMemo(
    () =>
      activeVendors.reduce<Record<string, string>>(
        (addressMap, vendor) => ({
          ...addressMap,
          [vendor.name]: vendor.address || "",
        }),
        {},
      ),
    [activeVendors],
  );
  const vendorDeliveryCadenceMap = useMemo(
    () =>
      activeVendors.reduce<Record<string, string>>(
        (cadenceMap, vendor) => ({
          ...cadenceMap,
          [vendor.name]: String(vendor.deliveryCadence || ""),
        }),
        {},
      ),
    [activeVendors],
  );
  const vendorDisplayNameMap = useMemo(
    () =>
      activeVendors.reduce<Record<string, string>>((displayNameMap, vendor) => {
        const keys = [
          vendor.id,
          vendor.name,
          String(vendor.name || "").replace(/[^a-z0-9]/gi, ""),
        ]
          .map((value) =>
            String(value || "")
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          )
          .filter(Boolean);

        return keys.reduce(
          (nextDisplayNameMap, key) => ({
            ...nextDisplayNameMap,
            [key]: vendor.name,
          }),
          displayNameMap,
        );
      }, {}),
    [activeVendors],
  );
  const deliveryOriginOptions = useMemo(
    () => [
      {
        name: "Capital Lumber",
        address: capitalLumberAddress,
      },
      ...activeVendors
        .filter((vendor) => vendor.address)
        .map((vendor) => ({
          name: vendor.name,
          address: vendor.address || "",
        })),
    ],
    [activeVendors],
  );
  const dashboardPreviewUsers = useMemo(() => {
    const savedUsers = Array.isArray(users) ? users : [];
    const currentProfile =
      userProfile || currentUser
        ? {
            id: currentUser?.uid || userProfile?.id || "",
            uid: currentUser?.uid || userProfile?.uid || "",
            email: currentUser?.email || userProfile?.email || "",
            displayName:
              getProfileDisplayName(userProfile) || currentUser?.displayName || "",
            role: userRole,
            workView: userProfile?.workView || "operations",
            status: isApproved ? "approved" : userProfile?.status || "pending",
            driverName: userProfile?.driverName || "",
            permissions: userProfile?.permissions,
          }
        : null;
    const userMap = new Map<string, UserProfile>();

    [...(currentProfile ? [currentProfile] : []), ...savedUsers].forEach(
      (profile) => {
        const profileId = profile.uid || profile.id || profile.email || "";

        if (profileId) {
          userMap.set(profileId, profile);
        }
      },
    );

    return [...userMap.values()].sort((firstUser, secondUser) =>
      String(firstUser.displayName || firstUser.email || "").localeCompare(
        String(secondUser.displayName || secondUser.email || ""),
      ),
    );
  }, [currentUser, isApproved, userProfile, userRole, users]);
  const selectedPreviewProfile =
    dashboardPreviewUsers.find(
      (previewUser) =>
        (previewUser.uid || previewUser.id || previewUser.email) ===
        previewUserId,
    ) ||
    dashboardPreviewUsers.find(
      (previewUser) =>
        previewUser.uid === currentUser?.uid ||
        previewUser.id === currentUser?.uid ||
        previewUser.email === currentUser?.email,
    ) ||
    dashboardPreviewUsers[0] ||
    userProfile;
  const effectiveUserRole = isSuperAdmin
    ? getPresetRole(
        getUserRole(selectedPreviewProfile, selectedPreviewProfile?.email),
      )
    : userRole;
  const effectiveAllowedPageIds = useMemo(() => {
    const pageIds = isSuperAdmin
      ? getAllowedPageIds(
          effectiveUserRole,
          selectedPreviewProfile?.permissions,
          getWorkView(
            selectedPreviewProfile,
            getUserRole(selectedPreviewProfile, selectedPreviewProfile?.email),
          ),
        )
      : allowedPageIds;
    const effectiveProfile = isSuperAdmin
      ? selectedPreviewProfile
      : userProfile;

    return isYardTeamBoardBlockedForUser(effectiveProfile)
      ? pageIds.filter((pageId) => pageId !== "yard-team-board")
      : pageIds;
  }, [
    allowedPageIds,
    effectiveUserRole,
    isSuperAdmin,
    selectedPreviewProfile,
    userProfile,
  ]);
  const effectiveWorkView = isSuperAdmin
    ? getWorkView(
        selectedPreviewProfile,
        getUserRole(selectedPreviewProfile, selectedPreviewProfile?.email),
      )
    : getWorkView(userProfile, rawUserRole);
  const isSupplierPortalUser =
    !isSuperAdmin &&
    (userRole === "supplier" || effectiveWorkView === "supplier");
  const driverName =
    effectiveUserRole === "supplier" || effectiveWorkView === "supplier"
      ? ""
      : isSuperAdmin
        ? selectedPreviewProfile?.driverName || ""
        : userProfile?.driverName || "";
  const driverNameAliases = useMemo(
    () =>
      getEmployeeNameAliases(
        isSuperAdmin ? selectedPreviewProfile : userProfile,
      ),
    [isSuperAdmin, selectedPreviewProfile, userProfile],
  );
  const canReadReceiving = effectiveAllowedPageIds.some((pageId) =>
    [
      "receiving",
      "check-in",
      "today",
      "search",
      "trace",
      "yard-tasks",
      "yard-documents",
    ].includes(pageId),
  );
  const canReadYardTeamBoard =
    effectiveAllowedPageIds.includes("yard-team-board");
  const canReadYardTasks = effectiveAllowedPageIds.includes("yard-tasks");
  const canReadYardMap = effectiveAllowedPageIds.includes("yard-map");
  const canReadYardDocuments =
    effectiveAllowedPageIds.includes("yard-documents");
  const canManageInventory =
    ["superAdmin", "admin"].includes(effectiveUserRole) ||
    effectiveAllowedPageIds.includes("inventory-manage");
  const canManageYardTasks = ["superAdmin", "admin"].includes(
    effectiveUserRole,
  );
  const canReadDispatch = effectiveAllowedPageIds.includes("dispatch");
  const canReadSouth = effectiveAllowedPageIds.some((pageId) =>
    [
      "south",
      "south-overview",
      "supplier-runs-add",
      "supplier-runs-dispatch",
      "supplier-runs-check",
      "supplier-runs-calendar",
      "supplier-runs-history",
      "their-truck-overview",
      "their-truck-pos",
      "their-truck-calendar",
      "their-truck-history",
      "pod-pickups",
    ].includes(pageId),
  );
  const canReadOrderBuilds = effectiveAllowedPageIds.includes("order-builds");
  const canReadOrderLifecycle = canReadOrderBuilds;
  const canAssignSouthRoutes = effectiveAllowedPageIds.includes(
    "supplier-runs-dispatch",
  );
  const canManageAllSouthSupplierRuns = ["superAdmin", "admin"].includes(
    effectiveUserRole,
  );
  const canMaintainSouthSchedule =
    isSuperAdmin || allowedPageIds.includes("supplier-runs-dispatch");
  const canReadDeliveries = effectiveAllowedPageIds.some((pageId) =>
    [
      "deliveries",
      "deliveries-add",
      "deliveries-dispatch",
      "deliveries-calendar",
      "deliveries-queued-upcoming",
      "deliveries-queue",
      "deliveries-route-planner",
      "deliveries-history",
    ].includes(pageId),
  );
  const canEditDeliveryDetails = ["superAdmin", "admin"].includes(
    effectiveUserRole,
  );
  const isDeliverySchedulePasswordExempt =
    isDeliverySchedulePasswordExemptEmail(
      currentUser?.email || userProfile?.email,
    );
  const isDeliveryScheduleAccessUnlocked =
    isDeliverySchedulePasswordExempt || isDeliveryScheduleEditUnlocked;
  const canEditDeliverySchedule =
    canReadDeliveries && isDeliveryScheduleAccessUnlocked;
  const canReadSales = effectiveAllowedPageIds.some((pageId) =>
    [
      "sales",
      "quote-requests",
      "order-flow",
      "sales-orders",
      "customers-add",
      "customers-view",
      "sales-tools",
      "sales-converter",
    ].includes(pageId),
  );
  const canReadDocuments = effectiveAllowedPageIds.some((pageId) =>
    [
      "documents",
      "stocking-handbook",
      "trex-price-book",
      "timbertech-price-book",
      "woodgrain-price-book",
      "inventory",
    ].includes(pageId),
  );
  const canReadAccounting = effectiveAllowedPageIds.some((pageId) =>
    [
      "accounting",
      "accounting-expenses",
      "accounting-customers",
      "accounting-inventory-value",
      "customer-payment-links",
    ].includes(pageId),
  );
  const canReadAdmin = effectiveAllowedPageIds.some((pageId) =>
    [
      "admin",
      "user-admin",
      "employee-records",
      "email-list",
      "delivery-settings",
      "route-areas",
      "twilio-settings",
      "vendor-settings",
      "sales-report",
    ].includes(pageId),
  );
  const canReadFleet = effectiveAllowedPageIds.some((pageId) =>
    ["fleet", "bouncie"].includes(pageId),
  );
  const canReadEmailList = effectiveAllowedPageIds.includes("email-list");
  const canReadSalesReport = effectiveAllowedPageIds.includes("sales-report");
  const canReadSalesOrders = effectiveAllowedPageIds.includes("sales-orders");
  const canReadSalesLeads = effectiveAllowedPageIds.includes("sales-leads");
  const canReadSupplierChat = effectiveAllowedPageIds.includes("supplier-chat");
  const canReadSalesOrderData = canReadSalesOrders || canReadDeliveries;
  const canReadCustomerPaymentLinks =
    canReadAccounting &&
    effectiveAllowedPageIds.includes("customer-payment-links");
  const canReadAccountingExpenses =
    canReadAccounting && effectiveAllowedPageIds.includes("accounting-expenses");
  const canReadAccountingCustomers =
    canReadAccounting && effectiveAllowedPageIds.includes("accounting-customers");
  const canReadAccountingInventoryValue =
    canReadAccounting &&
    effectiveAllowedPageIds.some((pageId) =>
      ["accounting-inventory-value", "accounting-inventory-value-items"].includes(
        pageId,
      ),
    );
  const canReadCustomers =
    canReadSales || canReadReceiving || canReadEmailList || canReadAccounting;
  const canManageCustomerStatements =
    ["superAdmin", "admin"].includes(effectiveUserRole) ||
    effectiveAllowedPageIds.includes("accounting-customers");
  const hasDriverName = Boolean(driverName);
  const hasSouthManagementAccess = effectiveAllowedPageIds.some((pageId) =>
    [
      "supplier-runs-add",
      "their-truck-pos",
      "supplier-runs-dispatch",
      "supplier-runs-history",
      "their-truck-history",
    ].includes(pageId),
  );
  const isDriverWorkView = effectiveWorkView === "driver";
  const isSouthDriverScopedView =
    hasDriverName &&
    canReadSouth &&
    (isDriverWorkView ||
      (!["superAdmin", "admin"].includes(effectiveUserRole) &&
        !hasSouthManagementAccess));
  const isDeliveryDriverScopedView =
    hasDriverName &&
    !["superAdmin", "admin"].includes(effectiveUserRole) &&
    canReadDeliveries;
  const canShareDeliveryRoutes =
    !isDeliveryDriverScopedView &&
    (isSuperAdmin ||
      ["superAdmin", "admin"].includes(effectiveUserRole) ||
      effectiveWorkView === "dispatch-ops" ||
      effectiveAllowedPageIds.includes("deliveries-dispatch"));
  const shouldShowDriverDashboard =
    isDriverWorkView ||
    (hasDriverName &&
      !["superAdmin", "admin"].includes(effectiveUserRole) &&
      (isSouthDriverScopedView || isDeliveryDriverScopedView));
  const southViewerRole = isSouthDriverScopedView
    ? "driver"
    : effectiveUserRole;
  const employeeAliasMap = createEmployeeAliasMap([
    ...users.filter(isActiveEmployee),
    userProfile || {},
    selectedPreviewProfile || {},
  ]);
  const visibleSupplierRuns =
    isSouthDriverScopedView
      ? supplierRuns.filter(
          (supplierRun) =>
            areEmployeeNamesEqual(
              supplierRun.driver || "",
              driverName,
              employeeAliasMap,
            ),
        )
      : supplierRuns;
  const assignedVisibleSupplierRuns = visibleSupplierRuns.filter(
    (supplierRun) =>
      supplierRun.dispatchStatus !== "needsDispatch" &&
      Boolean(supplierRun.driver),
  );
  const receivingVisibleSupplierRuns = receivingSouthLookupRuns.filter(
    (supplierRun) =>
      supplierRun.dispatchStatus !== "needsDispatch" &&
      Boolean(supplierRun.driver),
  );
  const checkBoardSupplierRuns = canReadSouth
    ? assignedVisibleSupplierRuns
    : receivingVisibleSupplierRuns;
  const southLookupSupplierRuns = canReadSouth
    ? visibleSupplierRuns
    : receivingSouthLookupRuns;
  const southAssignedLookupSupplierRuns = canReadSouth
    ? assignedVisibleSupplierRuns
    : receivingVisibleSupplierRuns;
  const driverDashboardSupplierRuns = isSouthDriverScopedView
    ? assignedVisibleSupplierRuns
    : supplierRuns;
  const visibleDeliveries =
    isDeliveryDriverScopedView
      ? deliveries
          .filter((delivery) => {
            const drivers = Array.isArray(delivery.drivers)
              ? delivery.drivers
              : [];
            const dispatchAssignments = Array.isArray(
              delivery.dispatchAssignments,
            )
              ? delivery.dispatchAssignments
              : [];

            return (
              delivery.dispatchStatus !== "needsDispatch" &&
              (areEmployeeNamesEqual(
                delivery.driver || "",
                driverName,
                employeeAliasMap,
              ) ||
                drivers.some((assignedDriver) =>
                  areEmployeeNamesEqual(
                    assignedDriver,
                    driverName,
                    employeeAliasMap,
                  ),
                ) ||
                dispatchAssignments.some(
                  (assignment) =>
                    areEmployeeNamesEqual(
                      assignment.driver || "",
                      driverName,
                      employeeAliasMap,
                    ),
                ))
            );
          })
          .map((delivery) => {
            const dispatchAssignments = Array.isArray(
              delivery.dispatchAssignments,
            )
              ? delivery.dispatchAssignments
              : [];
            const driverAssignment = dispatchAssignments.find(
              (assignment) =>
                areEmployeeNamesEqual(
                  assignment.driver || "",
                  driverName,
                  employeeAliasMap,
                ),
            );

            return {
              ...delivery,
              driver: driverName,
              vehicleId: driverAssignment?.vehicleId || delivery.vehicleId,
              vehicleTitle:
                driverAssignment?.vehicleTitle || delivery.vehicleTitle,
              vehicleBadge:
                driverAssignment?.vehicleBadge || delivery.vehicleBadge,
            };
          })
      : deliveries;
  const currentUserDisplayName =
    getProfileDisplayName(userProfile) ||
    currentUser?.displayName ||
    userProfile?.email ||
    currentUser?.email ||
    "";
  const currentUserCreator = {
    id: currentUser?.uid || userProfile?.uid || userProfile?.id || "",
    name: currentUserDisplayName,
    email: currentUser?.email || userProfile?.email || "",
  };
  const approvedEmployeeNames = getUniqueNames([
    ...users
      .filter(isActiveEmployee)
      .map(getProfileDisplayName),
    ...(isActiveEmployee(userProfile) ? [getProfileDisplayName(userProfile)] : []),
  ]);
  const deliveryDriverOptions = isSuperAdmin
    ? getUniqueNames([
        ...users
          .filter(isAssignableDeliveryDriver)
          .map(getDeliveryDriverName),
        ...(isAssignableDeliveryDriver(userProfile)
          ? [getDeliveryDriverName(userProfile)]
          : []),
      ])
    : approvedEmployeeNames;
  const currentSalesMonth = new Date().toISOString().slice(0, 7);
  const currentSalesReport = salesReports.find(
    (salesReport) => salesReport.month === currentSalesMonth,
  );
  const currentSalesTotal =
    (Number(currentSalesReport?.cashCardSales) || 0) +
    (Number(currentSalesReport?.chargeSales) || 0);
  const adminDashboardOperations = {
    receivingToday: checkIns.filter((checkIn) => {
      const checkedAt =
        typeof checkIn.checkedInAt === "string" ? checkIn.checkedInAt : "";

      return checkedAt.slice(0, 10) === new Date().toISOString().slice(0, 10);
    }).length,
    southNeedsDispatch: supplierRuns.filter(
      (supplierRun) => isUnassignedSouthRun(supplierRun),
    ).length,
    southOpen: supplierRuns.filter(
      (supplierRun) =>
        isAssignedOpenSupplierRun(supplierRun) &&
        supplierRun.scheduledDate === getDateInputValue(),
    ).length,
    southScheduled: supplierRuns.filter(isOpenSupplierRun).length,
    deliveryNeedsDispatch: deliveries.filter(
      (delivery) =>
        !isDeliveryComplete(delivery) &&
        (delivery.dispatchStatus === "needsDispatch" || !delivery.driver),
    ).length,
    deliveryOpen: deliveries.filter(
      (delivery) =>
        !isDeliveryComplete(delivery) &&
        delivery.dispatchStatus !== "needsDispatch" &&
        delivery.driver,
    ).length,
    hardwareOpen: deliveries.filter(
      (delivery) =>
        !isDeliveryComplete(delivery) &&
        delivery.dispatchStatus !== "needsDispatch" &&
        delivery.driver &&
        delivery.hasHardware &&
        !(
          (Array.isArray(delivery.hardwarePhotos) &&
            delivery.hardwarePhotos.some(
              (photo) =>
                Boolean(
                  (photo as { dataUrl?: string } | null | undefined)?.dataUrl,
                ),
            )) ||
          Boolean(
            (
              delivery.hardwarePhoto as
                | { dataUrl?: string }
                | null
                | undefined
            )?.dataUrl,
          )
        ),
    ).length,
    yardTasksOpen: yardTasks.filter(
      (yardTask) => yardTask.status !== "complete",
    ).length,
    stockingHandbookItems: stockingHandbookItems.length,
    customerCount: customers.length,
    salesMonthTotal: currentSalesTotal,
    cashCardSales: Number(currentSalesReport?.cashCardSales) || 0,
    chargeSales: Number(currentSalesReport?.chargeSales) || 0,
  };
  const southVehicleOptions = vehicleSettings
    .filter((vehicleSetting) => !isManualFleetSetting(vehicleSetting))
    .map((vehicleSetting) => ({
      id: vehicleSetting.id,
      title:
        vehicleSetting.title ||
        vehicleSetting.bouncieName ||
        vehicleSetting.yearMakeModel ||
        "Vehicle",
      badge: vehicleSetting.badge || "",
    }))
    .filter((vehicleOption) => vehicleOption.id && vehicleOption.title);
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const bouncieCode = searchParams.get("code");

    if (!bouncieCode) {
      return;
    }

    const callbackUrl = new URL(
      "/api/bouncie/auth/callback",
      window.location.origin,
    );
    callbackUrl.search = window.location.search;
    window.location.replace(callbackUrl.toString());
  }, []);

  useEffect(() => {
    if (currentPage !== "supplier-runs-check") {
      return undefined;
    }

    const refreshTimer = window.setInterval(() => {
      if (
        document.visibilityState !== "visible" ||
        !navigator.onLine ||
        activeElementIsEditing() ||
        !isSouthPickupRefreshWindow()
      ) {
        return;
      }

      refreshAndRestorePage("supplier-runs-check");
    }, SOUTH_PICKUP_AUTO_REFRESH_MS);

    return () => {
      window.clearInterval(refreshTimer);
    };
  }, [currentPage]);

  useEffect(() => {
    if (!auth) {
      setIsAuthLoading(false);
      return;
    }

    const firebaseAuth = auth;
    let isMounted = true;
    let authStateResolved = false;
    const restoreTimeout = window.setTimeout(() => {
      if (!isMounted || authStateResolved) {
        return;
      }

      console.warn("Saved login took too long to restore.");
      setCurrentUser(firebaseAuth.currentUser);
      setIsAuthLoading(false);
    }, LOGIN_RESTORE_TIMEOUT_MS);
    const unsubscribeFromAuth = onAuthStateChanged(
      firebaseAuth,
      (firebaseUser) => {
        if (!isMounted) {
          return;
        }

        authStateResolved = true;
        window.clearTimeout(restoreTimeout);
        setCurrentUser(firebaseUser);
        setIsAuthLoading(false);
      },
      (error) => {
        console.error("Unable to restore saved login:", error);

        if (isMounted) {
          authStateResolved = true;
          window.clearTimeout(restoreTimeout);
          setCurrentUser(firebaseAuth.currentUser);
          setSyncError(getFirebaseErrorMessage(error));
          setIsAuthLoading(false);
        }
      },
    );

    return () => {
      isMounted = false;
      window.clearTimeout(restoreTimeout);
      unsubscribeFromAuth();
    };
  }, []);

  useEffect(() => {
    const isCustomerEmailUser = currentUser?.providerData?.some(
      (provider) => provider.providerId === "password",
    );

    if (isCustomerPortalActive || isCustomerEmailUser) {
      setUserProfile(null);
      setIsProfileLoading(false);

      if (!isCustomerPortalActive && isCustomerEmailUser && auth) {
        signOut(auth).catch((error) => {
          console.error("Unable to close customer session:", error);
        });
      }

      return;
    }

    if (!currentUser) {
      setUserProfile(null);
      setIsProfileLoading(false);
      return;
    }

    let isMounted = true;
    let unsubscribeFromUserProfile = () => {};
    let profileResolved = false;

    setIsProfileLoading(true);

    const profileRestoreTimeout = window.setTimeout(() => {
      if (!isMounted || profileResolved) {
        return;
      }

      console.warn("Employee profile took too long to restore.");

      if (isSuperAdminEmail(currentUser.email)) {
        setUserProfile({
          id: currentUser.uid,
          uid: currentUser.uid,
          email: currentUser.email || "",
          displayName: currentUser.displayName || "",
          photoURL: currentUser.photoURL || "",
          role: "superAdmin",
          status: "approved",
          workView: "main",
        });
      } else {
        setSyncError(
          "Your employee profile is taking longer than expected. Refresh the page to try again.",
        );
      }

      setIsProfileLoading(false);
    }, PROFILE_RESTORE_TIMEOUT_MS);

    const supplierInvitationId = new URLSearchParams(
      window.location.search,
    ).get("supplierInvite")?.trim();
    const prepareUserProfile = async () => {
      if (supplierInvitationId) {
        await claimSupplierInvitation(supplierInvitationId);

        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete("supplierInvite");
        window.history.replaceState(
          {},
          "",
          `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`,
        );
      }

      return ensureUserProfile(currentUser, SUPER_ADMIN_EMAILS);
    };

    prepareUserProfile()
      .then((savedUserProfile) => {
        if (!isMounted) {
          return;
        }

        profileResolved = true;
        window.clearTimeout(profileRestoreTimeout);
        setUserProfile(savedUserProfile);
        setIsProfileLoading(false);

        unsubscribeFromUserProfile = subscribeToUserProfile(
          currentUser.uid,
          (savedUserProfile: UserProfile | null) => {
            if (isMounted) {
              setUserProfile(savedUserProfile);
              setSyncError("");
              setIsProfileLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync user profile:", error);

            if (isMounted) {
              setSyncError(getFirebaseErrorMessage(error));
              setIsProfileLoading(false);
            }
          },
        );
      })
      .catch((error: Error) => {
        console.error("Unable to create user profile:", error);

        if (isMounted) {
          profileResolved = true;
          window.clearTimeout(profileRestoreTimeout);

          if (isSuperAdminEmail(currentUser.email)) {
            setUserProfile({
              id: currentUser.uid,
              uid: currentUser.uid,
              email: currentUser.email || "",
              displayName: currentUser.displayName || "",
              photoURL: currentUser.photoURL || "",
              role: "superAdmin",
              status: "approved",
              workView: "main",
            });
            setSyncError("");
          } else {
            setSyncError(
              supplierInvitationId
                ? error.message || "The supplier invitation could not be applied."
                : getFirebaseErrorMessage(error),
            );
          }
          setIsProfileLoading(false);
        }
      });

    return () => {
      isMounted = false;
      window.clearTimeout(profileRestoreTimeout);
      unsubscribeFromUserProfile();
    };
  }, [currentUser, isCustomerPortalActive]);

  useEffect(() => {
    if (
      !isSuperAdmin &&
      !canReadAdmin &&
      !canShareDeliveryRoutes &&
      !canReadSalesLeads &&
      !(canReadSupplierChat && userRole !== "supplier")
    ) {
      setUsers([]);
      return;
    }

    return subscribeToUsers(
      (savedUsers: UserProfile[]) => {
        setUsers(savedUsers);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync users:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [
    canReadAdmin,
    canReadSalesLeads,
    canReadSupplierChat,
    canShareDeliveryRoutes,
    isSuperAdmin,
    userRole,
  ]);

  useEffect(() => {
    if (!isApproved || !canAssignSouthRoutes) {
      setVehicleSettings([]);
      return () => {};
    }

    return subscribeToBouncieVehicleSettings(
      (savedVehicleSettings: VehicleSetting[]) => {
        setVehicleSettings(savedVehicleSettings);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync vehicle settings:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [canAssignSouthRoutes, isApproved]);

  useEffect(() => {
    if (!isApproved || (!canReadDeliveries && !canReadAdmin)) {
      setDeliverySettings(defaultDeliveryScheduleSettings);
      return () => {};
    }

    return subscribeToDeliverySettings(
      (savedDeliverySettings: DeliverySettings) => {
        setDeliverySettings(savedDeliverySettings);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync delivery settings:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [canReadAdmin, canReadDeliveries, isApproved]);

  useEffect(() => {
    if (!isApproved || !canReadAdmin) {
      setEmployeeRecords([]);
      return () => {};
    }

    return subscribeToEmployeeRecords(
      (savedEmployeeRecords: Array<Record<string, unknown>>) => {
        setEmployeeRecords(savedEmployeeRecords);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync employee records:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [canReadAdmin, isApproved]);

  useEffect(() => {
    if (!isApproved || userRole === "supplier") {
      setVendorSettings(defaultVendorSettings);
      return () => {};
    }

    return subscribeToVendorSettings(
      (savedVendorSettings: VendorSettings) => {
        setVendorSettings(savedVendorSettings);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync vendor settings:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [isApproved, userRole]);

  useEffect(() => {
    if (!isApproved || !canReadDocuments) {
      setInventorySettings(defaultInventorySettings);
      return () => {};
    }

    return subscribeToInventorySettings(
      (savedInventorySettings: InventorySettings) => {
        setInventorySettings(savedInventorySettings);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync inventory settings:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [canReadDocuments, isApproved]);

  useEffect(() => {
    if (!isApproved || !canReadDocuments) {
      setInventoryCounts({});
      return () => {};
    }

    return subscribeToInventoryCounts(
      (savedInventoryCounts: Record<string, Record<string, unknown>>) => {
        setInventoryCounts(savedInventoryCounts);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync inventory counts:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [canReadDocuments, isApproved]);

  useEffect(() => {
    if (!isApproved || !canReadDocuments) {
      setInventoryValuations({});
      return () => {};
    }

    return subscribeToInventoryValuations(
      (savedInventoryValuations: Record<string, Record<string, unknown>>) => {
        setInventoryValuations(savedInventoryValuations);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync inventory valuations:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [canReadDocuments, isApproved]);

  useEffect(() => {
    if (!isApproved || !canReadDocuments) {
      setInventoryItemDetails({});
      return () => {};
    }

    return subscribeToInventoryItemDetails(
      (savedInventoryItemDetails: Record<string, Record<string, unknown>>) => {
        setInventoryItemDetails(savedInventoryItemDetails);
        setSyncError("");
      },
      (error: Error) => {
        console.error("Unable to sync inventory location guides:", error);
        reportBackgroundSyncError(error);
      },
    );
  }, [canReadDocuments, isApproved]);

  useEffect(() => {
    if (
      !isApproved ||
      !["superAdmin", "admin"].includes(userRole) ||
      supplierRuns.length === 0 ||
      checkIns.length === 0 ||
      isReconcilingSouthCheckInsRef.current
    ) {
      return;
    }

    const southCompletionUpdates = getSouthCheckInCompletionUpdates(
      supplierRuns,
      checkIns,
    );

    if (southCompletionUpdates.length === 0) {
      return;
    }

    isReconcilingSouthCheckInsRef.current = true;
    updateSupplierRunsBulk(southCompletionUpdates, supplierRuns)
      .then((updatedSupplierRuns) => {
        setSupplierRuns(updatedSupplierRuns);
        setSyncError("");
      })
      .catch((error: Error) => {
        console.error(
          "Unable to reconcile checked-in South POs:",
          error,
        );
        reportBackgroundSyncError(error);
      })
      .finally(() => {
        isReconcilingSouthCheckInsRef.current = false;
      });
  }, [checkIns, isApproved, supplierRuns, userRole]);

  useEffect(() => {
    if (!isApproved || !canMaintainSouthSchedule || supplierRuns.length === 0) {
      return;
    }

    const todayDateKey = getDateInputValue();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayDateKey = getDateInputValue(yesterday);
    const checkedInCompletionRunIds = new Set(
      getSouthCheckInCompletionUpdates(supplierRuns, checkIns)
        .filter((supplierRunUpdate) => supplierRunUpdate.status === "complete")
        .map((supplierRunUpdate) => supplierRunUpdate.id),
    );
    const staleUnassignedRuns = supplierRuns.filter((supplierRun) => {
      const scheduledDate =
        typeof supplierRun.scheduledDate === "string"
          ? supplierRun.scheduledDate
          : "";

      return (
        isUnassignedSouthRun(supplierRun) &&
        !checkedInCompletionRunIds.has(supplierRun.id) &&
        scheduledDate &&
        scheduledDate === yesterdayDateKey
      );
    });

    if (staleUnassignedRuns.length === 0) {
      return;
    }

    updateSupplierRunsBulk(
      staleUnassignedRuns.map((supplierRun) => ({
        id: supplierRun.id,
        scheduledDate: todayDateKey,
        rolloverFromScheduledDate:
          supplierRun.rolloverFromScheduledDate || supplierRun.scheduledDate,
        rolledOverAt: new Date().toISOString(),
      })),
      supplierRuns,
    )
      .then((updatedSupplierRuns) => {
        setSupplierRuns(updatedSupplierRuns);
        setSyncError("");
      })
      .catch((error: Error) => {
        console.error("Unable to roll unassigned South POs forward:", error);
      });
  }, [canMaintainSouthSchedule, checkIns, isApproved, supplierRuns]);

  useEffect(() => {
    if (
      !isApproved ||
      !canMaintainSouthSchedule ||
      isMigratingVendorReturnsRef.current
    ) {
      return;
    }

    const migratedDeliveryIds = new Set(
      supplierRuns
        .map((supplierRun) => String(supplierRun.sourceDeliveryId || ""))
        .filter(Boolean),
    );
    const vendorReturnsToMigrate = deliveries.filter((delivery) => {
      const isVendorReturn =
        delivery.deliveryType === "vendorReturn" ||
        delivery.routeStopType === "vendorReturn" ||
        delivery.deliveryScope === "vendorReturn" ||
        delivery.vendorReturn === true;

      return (
        isVendorReturn &&
        !isDeliveryComplete(delivery) &&
        !migratedDeliveryIds.has(delivery.id) &&
        !supplierRuns.some(
          (supplierRun) => supplierRun.id === `vendor-return-${delivery.id}`,
        )
      );
    });

    if (vendorReturnsToMigrate.length === 0) {
      return;
    }

    isMigratingVendorReturnsRef.current = true;
    let isCancelled = false;

    async function migrateVendorReturnsToSouth() {
      let nextSupplierRuns = supplierRuns;

      for (const delivery of vendorReturnsToMigrate) {
        const migratedAt = new Date().toISOString();
        const vendorName = String(
          delivery.vendor || delivery.customerName || "Vendor return",
        ).trim();
        const sourceOrderNumber = String(
          delivery.sourceOrderNumber || delivery.orderNumber || "",
        ).trim();
        const supplierRun: SupplierRun = {
          id: `vendor-return-${delivery.id}`,
          poNumber: String(delivery.poNumber || "").trim(),
          vendor: vendorName,
          scheduledDate: String(
            delivery.returnDate || delivery.deliveryDate || "",
          ).trim(),
          pickupDate: String(
            delivery.returnDate || delivery.deliveryDate || "",
          ).trim(),
          orderedBy: String(delivery.orderedBy || "").trim(),
          customerName: vendorName,
          orderNumber: sourceOrderNumber,
          driver: "",
          supplierAddress: String(delivery.address || "").trim(),
          vehicleId: "",
          vehicleTitle: "",
          vehicleBadge: "",
          dispatchStatus: "needsDispatch",
          status: "open",
          source: "vendor-return",
          runType: "vendorReturn",
          routeStopType: "vendorReturn",
          isVendorReturn: true,
          sourceDeliveryId: delivery.id,
          sourceOrderId: String(delivery.sourceOrderId || "").trim(),
          sourceOrderNumber,
          notes: String(
            delivery.returnNotes ||
              delivery.deliveryNotes ||
              delivery.generalNotes ||
              "",
          ).trim(),
          stopWorkflowVersion: 2,
          items: (Array.isArray(delivery.items) ? delivery.items : []).map(
            (item) => ({
              id: String(item.id || createId()),
              quantity: item.quantity,
              description: String(item.description || "Returned material"),
              materialUse: "return",
              returnNotes: String(delivery.returnNotes || "").trim(),
              easilyDamaged: false,
              orderNumber: sourceOrderNumber,
              customerName: vendorName,
              pickedUp: false,
              pickedUpAt: null,
              pickupPhoto: null,
              pickupPhotos: [],
            }),
          ),
          createdAt: String(delivery.createdAt || migratedAt),
          updatedAt: migratedAt,
        };

        nextSupplierRuns = await addSupplierRun(
          stripUndefinedFields(supplierRun),
          nextSupplierRuns,
        );
      }

      if (!isCancelled) {
        setSupplierRuns(nextSupplierRuns);
        setSyncError("");
      }
    }

    migrateVendorReturnsToSouth()
      .catch((error: Error) => {
        console.error("Unable to move Vendor Returns into South dispatch:", error);
        reportBackgroundSyncError(error);
      })
      .finally(() => {
        isMigratingVendorReturnsRef.current = false;
      });

    return () => {
      isCancelled = true;
    };
  }, [canMaintainSouthSchedule, deliveries, isApproved, supplierRuns]);

  useEffect(() => {
    if (
      !isApproved ||
      !isSupplierPortalUser ||
      currentPage === "supplier-chat"
    ) {
      return;
    }

    try {
      sessionStorage.removeItem(REFRESH_PAGE_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup failures.
    }

    setIsNewAppShellActive(false);
    setCurrentPage("supplier-chat");
  }, [currentPage, isApproved, isSupplierPortalUser]);

  useEffect(() => {
    if (
      !isApproved ||
      effectiveAllowedPageIds.length === 0 ||
      effectiveAllowedPageIds.includes(currentPage) ||
      (currentPage === "dispatch-trucks" && canReadDispatch)
    ) {
      return;
    }

    try {
      sessionStorage.removeItem(REFRESH_PAGE_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup failures.
    }

    setCurrentPage(effectiveAllowedPageIds[0]);
  }, [canReadDispatch, currentPage, effectiveAllowedPageIds, isApproved]);

  useEffect(() => {
    if (
      !isApproved ||
      (!effectiveAllowedPageIds.includes(currentPage) &&
        !(currentPage === "dispatch-trucks" && canReadDispatch))
    ) {
      return;
    }

    try {
      sessionStorage.removeItem(REFRESH_PAGE_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup failures.
    }
  }, [canReadDispatch, currentPage, effectiveAllowedPageIds, isApproved]);

  useEffect(() => {
    if (!PROTECTED_OFFICE_PAGE_IDS.has(currentPage)) {
      setIsProtectedOfficeUnlocked(false);
    }
  }, [currentPage]);

  useEffect(() => {
    setIsProtectedOfficeUnlocked(false);
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!DELIVERY_SCHEDULE_PASSWORD_PAGE_IDS.has(currentPage)) {
      setIsDeliveryScheduleEditUnlocked(false);
      setIsDeliveryScheduleAccessOpen(false);
    }
  }, [currentPage]);

  useEffect(() => {
    setIsDeliveryScheduleEditUnlocked(false);
    setIsDeliveryScheduleAccessOpen(false);
  }, [currentUser?.uid]);

  useEffect(() => {
    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!currentUser || !isApproved) {
      setCheckIns([]);
      setYardTasks([]);
      setSupplierRuns([]);
      setTheirTruckPOs([]);
      setReceivingSouthLookupRuns([]);
      setDeliveries([]);
      setCustomers([]);
      setCustomerPaymentLinks([]);
      setCustomerStatements([]);
      setSalesOrders([]);
      setSalesLeads([]);
      setPodPickups([]);
      setOrderBuilds([]);
      setStockingHandbookItems([]);
      setEmailList([]);
      setSalesReports([]);
      setEmployeeRecords([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    let isMounted = true;
    let unsubscribeFromCheckIns = () => {};
    let unsubscribeFromYardTasks = () => {};
    let unsubscribeFromSupplierRuns = () => {};
    let unsubscribeFromTheirTruckPOs = () => {};
    let unsubscribeFromReceivingSouthLookup = () => {};
    let unsubscribeFromDeliveries = () => {};
    let unsubscribeFromCustomers = () => {};
    let unsubscribeFromCustomerPaymentLinks = () => {};
    let unsubscribeFromCustomerStatements = () => {};
    let unsubscribeFromSalesOrders = () => {};
    let unsubscribeFromSalesLeads = () => {};
    let unsubscribeFromPodPickups = () => {};
    let unsubscribeFromOrderBuilds = () => {};
    let unsubscribeFromStockingHandbookItems = () => {};
    let unsubscribeFromEmailList = () => {};
    let unsubscribeFromSalesReports = () => {};

    async function loadCheckIns() {
      try {
        const savedCheckIns = await getCheckIns();

        if (isMounted) {
          setCheckIns(savedCheckIns);
          setSyncError("");
        }
      } catch (error) {
        console.error("Unable to load check-ins:", error);

        if (isMounted) {
          reportBackgroundSyncError(error);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    if (isFirebaseConfigured) {
      if (canReadReceiving) {
        unsubscribeFromCheckIns = subscribeToCheckIns(
          (savedCheckIns: CheckIn[]) => {
            if (isMounted) {
              setCheckIns(savedCheckIns);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync check-ins:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
        if (canReadYardTasks) {
          unsubscribeFromYardTasks = subscribeToYardTasks(
          (savedYardTasks: YardTask[]) => {
            if (isMounted) {
              setYardTasks(savedYardTasks);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync yard tasks:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
          );
        } else {
          setYardTasks([]);
        }
      } else {
        setCheckIns([]);
        setYardTasks([]);
      }

      if (canReadSouth || canReadOrderLifecycle) {
        unsubscribeFromSupplierRuns = subscribeToSupplierRuns(
          (savedSupplierRuns: SupplierRun[]) => {
            if (isMounted) {
              setSupplierRuns(savedSupplierRuns);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync supplier runs:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
          isSouthDriverScopedView ? driverNameAliases : "",
        );
      } else {
        setSupplierRuns([]);
      }

      if (canReadSouth || canReadReceiving || canReadOrderLifecycle) {
        unsubscribeFromTheirTruckPOs = subscribeToTheirTruckPOs(
          (savedTheirTruckPOs: TheirTruckPO[]) => {
            if (isMounted) {
              setTheirTruckPOs(savedTheirTruckPOs);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync Their Truck POs:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setTheirTruckPOs([]);
      }

      if (canReadReceiving && !canReadSouth) {
        unsubscribeFromReceivingSouthLookup = subscribeToSupplierRuns(
          (savedSupplierRuns: SupplierRun[]) => {
            if (isMounted) {
              setReceivingSouthLookupRuns(savedSupplierRuns);
            }
          },
          (error: Error) => {
            console.error(
              "Unable to sync South PO lookup for receiving:",
              error,
            );

            if (isMounted) {
              setReceivingSouthLookupRuns([]);
            }
          },
        );
      } else {
        setReceivingSouthLookupRuns([]);
      }

      if (canReadDeliveries || canReadOrderLifecycle) {
        unsubscribeFromDeliveries = subscribeToDeliveries(
          (savedDeliveries: Delivery[]) => {
            if (isMounted) {
              setDeliveries(savedDeliveries);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync deliveries:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
          isDeliveryDriverScopedView ? driverName : "",
        );
      } else {
        setDeliveries([]);
      }

      if (canReadCustomers) {
        unsubscribeFromCustomers = subscribeToCustomers(
          (savedCustomers: Customer[]) => {
            if (isMounted) {
              setCustomers(savedCustomers);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync customers:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setCustomers([]);
      }

      if (canReadCustomerPaymentLinks) {
        unsubscribeFromCustomerPaymentLinks = subscribeToCustomerPaymentLinks(
          (savedCustomerPaymentLinks: CustomerPaymentLink[]) => {
            if (isMounted) {
              setCustomerPaymentLinks(savedCustomerPaymentLinks);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync customer payment links:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setCustomerPaymentLinks([]);
      }

      if (canManageCustomerStatements) {
        unsubscribeFromCustomerStatements = subscribeToCustomerStatements(
          (savedCustomerStatements: CustomerStatement[]) => {
            if (isMounted) {
              setCustomerStatements(savedCustomerStatements);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync customer statements:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setCustomerStatements([]);
      }

      if (canReadSalesOrderData) {
        unsubscribeFromSalesOrders = subscribeToSalesOrders(
          (savedSalesOrders: SalesOrder[]) => {
            if (isMounted) {
              setSalesOrders(savedSalesOrders);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync sales orders:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setSalesOrders([]);
      }

      if (canReadSalesLeads) {
        unsubscribeFromSalesLeads = subscribeToSalesLeads(
          (savedSalesLeads: SalesLead[]) => {
            if (isMounted) {
              setSalesLeads(savedSalesLeads);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync sales leads:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setSalesLeads([]);
      }

      if (canReadSouth || canReadOrderLifecycle) {
        unsubscribeFromPodPickups = subscribeToPodPickups(
          (savedPodPickups: Array<Record<string, unknown>>) => {
            if (isMounted) {
              setPodPickups(savedPodPickups);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync POD pickups:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setPodPickups([]);
      }

      if (canReadOrderBuilds) {
        unsubscribeFromOrderBuilds = subscribeToOrderBuilds(
          (savedOrderBuilds: Array<Record<string, unknown>>) => {
            if (isMounted) {
              setOrderBuilds(savedOrderBuilds);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync order builds:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setOrderBuilds([]);
      }

      if (canReadDocuments) {
        unsubscribeFromStockingHandbookItems =
          subscribeToStockingHandbookItems(
            (savedStockingHandbookItems: StockingHandbookItem[]) => {
              if (isMounted) {
                setStockingHandbookItems(savedStockingHandbookItems);
                setSyncError("");
                setIsLoading(false);
              }
            },
            (error: Error) => {
              console.error("Unable to sync stocking handbook items:", error);

              if (isMounted) {
                reportBackgroundSyncError(error);
                setIsLoading(false);
              }
            },
          );
      } else {
        setStockingHandbookItems([]);
      }

      if (canReadEmailList) {
        unsubscribeFromEmailList = subscribeToEmailList(
          (savedEmailList: EmailListEntry[]) => {
            if (isMounted) {
              setEmailList(savedEmailList);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync email list:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setEmailList([]);
      }

      if (canReadSalesReport) {
        unsubscribeFromSalesReports = subscribeToSalesReports(
          (savedSalesReports: SalesReport[]) => {
            if (isMounted) {
              setSalesReports(savedSalesReports);
              setSyncError("");
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to sync sales reports:", error);

            if (isMounted) {
              reportBackgroundSyncError(error);
              setIsLoading(false);
            }
          },
        );
      } else {
        setSalesReports([]);
      }

      if (
        !canReadReceiving &&
        !canReadSouth &&
        !canReadDeliveries &&
        !canReadCustomers &&
        !canReadCustomerPaymentLinks &&
        !canReadSales &&
        !canReadSalesOrders &&
        !canReadOrderBuilds &&
        !canReadDocuments &&
        !canReadEmailList &&
        !canReadSalesReport
      ) {
        setIsLoading(false);
      }
    } else {
      if (canReadReceiving) {
        loadCheckIns();
        if (canReadYardTasks) {
          unsubscribeFromYardTasks = subscribeToYardTasks(
          (savedYardTasks: YardTask[]) => {
            if (isMounted) {
              setYardTasks(savedYardTasks);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load yard tasks:", error);
          },
          );
        } else {
          setYardTasks([]);
        }
      } else {
        setCheckIns([]);
        setYardTasks([]);
      }

      if (canReadSouth || canReadOrderLifecycle) {
        unsubscribeFromSupplierRuns = subscribeToSupplierRuns(
          (savedSupplierRuns: SupplierRun[]) => {
            if (isMounted) {
              setSupplierRuns(savedSupplierRuns);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load supplier runs:", error);
          },
          isSouthDriverScopedView ? driverNameAliases : "",
        );
      } else {
        setSupplierRuns([]);
      }

      if (canReadSouth || canReadReceiving || canReadOrderLifecycle) {
        unsubscribeFromTheirTruckPOs = subscribeToTheirTruckPOs(
          (savedTheirTruckPOs: TheirTruckPO[]) => {
            if (isMounted) {
              setTheirTruckPOs(savedTheirTruckPOs);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load Their Truck POs:", error);
          },
        );
      } else {
        setTheirTruckPOs([]);
      }

      if (canReadReceiving && !canReadSouth) {
        unsubscribeFromReceivingSouthLookup = subscribeToSupplierRuns(
          (savedSupplierRuns: SupplierRun[]) => {
            if (isMounted) {
              setReceivingSouthLookupRuns(savedSupplierRuns);
            }
          },
          (error: Error) => {
            console.error(
              "Unable to load South PO lookup for receiving:",
              error,
            );

            if (isMounted) {
              setReceivingSouthLookupRuns([]);
            }
          },
        );
      } else {
        setReceivingSouthLookupRuns([]);
      }

      if (canReadDeliveries || canReadOrderLifecycle) {
        subscribeToDeliveries(
          (savedDeliveries: Delivery[]) => {
            if (isMounted) {
              setDeliveries(savedDeliveries);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load deliveries:", error);
          },
        );
      } else {
        setDeliveries([]);
      }

      if (canReadCustomers) {
        subscribeToCustomers(
          (savedCustomers: Customer[]) => {
            if (isMounted) {
              setCustomers(savedCustomers);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load customers:", error);
          },
        );
      } else {
        setCustomers([]);
      }

      if (canReadCustomerPaymentLinks) {
        subscribeToCustomerPaymentLinks(
          (savedCustomerPaymentLinks: CustomerPaymentLink[]) => {
            if (isMounted) {
              setCustomerPaymentLinks(savedCustomerPaymentLinks);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load customer payment links:", error);
          },
        );
      } else {
        setCustomerPaymentLinks([]);
      }

      if (canManageCustomerStatements) {
        subscribeToCustomerStatements(
          (savedCustomerStatements: CustomerStatement[]) => {
            if (isMounted) {
              setCustomerStatements(savedCustomerStatements);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load customer statements:", error);
          },
        );
      } else {
        setCustomerStatements([]);
      }

      if (canReadSalesOrderData) {
        subscribeToSalesOrders(
          (savedSalesOrders: SalesOrder[]) => {
            if (isMounted) {
              setSalesOrders(savedSalesOrders);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load sales orders:", error);
          },
        );
      } else {
        setSalesOrders([]);
      }

      if (canReadSouth || canReadOrderLifecycle) {
        unsubscribeFromPodPickups = subscribeToPodPickups(
          (savedPodPickups: Array<Record<string, unknown>>) => {
            if (isMounted) {
              setPodPickups(savedPodPickups);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load POD pickups:", error);
          },
        );
      } else {
        setPodPickups([]);
      }

      if (canReadOrderBuilds) {
        unsubscribeFromOrderBuilds = subscribeToOrderBuilds(
          (savedOrderBuilds: Array<Record<string, unknown>>) => {
            if (isMounted) {
              setOrderBuilds(savedOrderBuilds);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load order builds:", error);
          },
        );
      } else {
        setOrderBuilds([]);
      }

      if (canReadDocuments) {
        subscribeToStockingHandbookItems(
          (savedStockingHandbookItems: StockingHandbookItem[]) => {
            if (isMounted) {
              setStockingHandbookItems(savedStockingHandbookItems);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load stocking handbook items:", error);
          },
        );
      } else {
        setStockingHandbookItems([]);
      }

      if (canReadEmailList) {
        subscribeToEmailList(
          (savedEmailList: EmailListEntry[]) => {
            if (isMounted) {
              setEmailList(savedEmailList);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load email list:", error);
          },
        );
      } else {
        setEmailList([]);
      }

      if (canReadSalesReport) {
        subscribeToSalesReports(
          (savedSalesReports: SalesReport[]) => {
            if (isMounted) {
              setSalesReports(savedSalesReports);
              setIsLoading(false);
            }
          },
          (error: Error) => {
            console.error("Unable to load sales reports:", error);
          },
        );
      } else {
        setSalesReports([]);
      }
    }

    return () => {
      isMounted = false;
      unsubscribeFromCheckIns();
      unsubscribeFromYardTasks();
      unsubscribeFromSupplierRuns();
      unsubscribeFromTheirTruckPOs();
      unsubscribeFromReceivingSouthLookup();
      unsubscribeFromDeliveries();
      unsubscribeFromCustomers();
      unsubscribeFromCustomerPaymentLinks();
      unsubscribeFromCustomerStatements();
      unsubscribeFromSalesOrders();
      unsubscribeFromSalesLeads();
      unsubscribeFromPodPickups();
      unsubscribeFromOrderBuilds();
      unsubscribeFromStockingHandbookItems();
      unsubscribeFromEmailList();
      unsubscribeFromSalesReports();
    };
  }, [
    canReadEmailList,
    canReadCustomers,
    canReadCustomerPaymentLinks,
    canReadSales,
    canReadSalesOrders,
    canReadSalesLeads,
    canReadSalesOrderData,
    canReadSalesReport,
    canReadOrderBuilds,
    canReadOrderLifecycle,
    canReadDocuments,
    canManageCustomerStatements,
    currentUser,
    canReadDeliveries,
    canReadReceiving,
    canReadYardTasks,
    canReadSouth,
    driverName,
    driverNameAliases,
    isApproved,
    isAuthLoading,
    isProfileLoading,
    currentPage,
    effectiveUserRole,
  ]);

  async function handleSignOut() {
    if (!auth) {
      return;
    }

    await signOut(auth);
    setCurrentPage("dashboard");
    setEditingDeliveryId("");
  }

  async function handleUpdateUserProfile(
    userId: string,
    updates: Partial<UserProfile>,
  ) {
    await updateUserProfile(userId, updates);
  }

  async function handleAddEmailListEntry(
    emailListEntry: EmailListEntry,
  ) {
    const updatedEmailList = await addEmailListEntry(emailListEntry);
    setEmailList(updatedEmailList);
    setSyncError("");
  }

  async function handleDeleteEmailListEntry(emailListEntryId: string) {
    const updatedEmailList =
      await deleteEmailListEntry(emailListEntryId);
    setEmailList(updatedEmailList);
    setSyncError("");
  }

  async function handleSaveSalesReport(salesReport: SalesReport) {
    const updatedSalesReports = await saveSalesReport(salesReport);
    setSalesReports(updatedSalesReports);
    setSyncError("");
  }

  async function handleSaveSalesOrder(salesOrder: SalesOrder) {
    const updatedSalesOrders = await saveSalesOrder(salesOrder);
    setSalesOrders(updatedSalesOrders);
    setSyncError("");
  }

  async function handleSaveSalesLead(salesLead: SalesLead) {
    const updatedSalesLeads = await saveSalesLead(salesLead);
    setSalesLeads(updatedSalesLeads);
    setSyncError("");
  }

  async function handleSaveStockingHandbookItem(
    stockingHandbookItem: StockingHandbookItem,
  ) {
    const updatedItems = await saveStockingHandbookItem(stockingHandbookItem);
    setStockingHandbookItems(updatedItems);
    setSyncError("");
  }

  async function handleDeleteStockingHandbookItem(itemId: string) {
    const updatedItems = await deleteStockingHandbookItem(itemId);
    setStockingHandbookItems(updatedItems);
    setSyncError("");
  }

  async function handleSaveYardTask(yardTask: YardTask) {
    const updatedYardTasks = await saveYardTask(yardTask);
    setYardTasks(updatedYardTasks);
    setSyncError("");
  }

  async function handleUpdateYardTask(
    yardTaskId: string,
    yardTaskUpdates: Partial<YardTask>,
  ) {
    const updatedYardTasks = await updateYardTask(
      yardTaskId,
      yardTaskUpdates,
    );
    setYardTasks(updatedYardTasks);
    setSyncError("");
  }

  async function handleDeleteYardTask(yardTaskId: string) {
    const updatedYardTasks = await deleteYardTask(yardTaskId);
    setYardTasks(updatedYardTasks);
    setSyncError("");
  }

  async function handleSaveTheirTruckPO(theirTruckPO: TheirTruckPO) {
    const updatedTheirTruckPOs = await saveTheirTruckPO(theirTruckPO);
    setTheirTruckPOs(updatedTheirTruckPOs);
    setSyncError("");
  }

  async function handleSavePodPickup(podPickup: Record<string, unknown>) {
    const updatedPodPickups = await savePodPickup(podPickup);
    setPodPickups(updatedPodPickups);
    setSyncError("");
  }

  async function handleCompletePodPickup(podPickupId: string) {
    const podPickup = podPickups.find(
      (currentPodPickup) => currentPodPickup.id === podPickupId,
    );

    if (!podPickup) {
      return;
    }

    const completedAt = new Date().toISOString();
    const updatedPodPickups = await savePodPickup({
      ...podPickup,
      status: "complete",
      completedAt,
      completedBy: currentUserCreator,
    });

    setPodPickups(updatedPodPickups);
    setSyncError("");
  }

  async function handleDeletePodPickup(podPickupId: string) {
    const podPickup = podPickups.find(
      (currentPodPickup) => currentPodPickup.id === podPickupId,
    );
    const poNumber =
      typeof podPickup?.poNumber === "string"
        ? `PO ${podPickup.poNumber}`
        : "this POD pickup";

    if (!canDeleteRecord(poNumber)) {
      return;
    }

    const updatedPodPickups = await deletePodPickup(podPickupId);
    setPodPickups(updatedPodPickups);
    setSyncError("");
  }

  async function handleSaveOrderBuild(orderBuild: Record<string, unknown>) {
    const updatedOrderBuilds = await saveOrderBuild(orderBuild);
    setOrderBuilds(updatedOrderBuilds);
    setSyncError("");
  }

  async function handleUpdateOpenOrder(
    orderBuildId: string,
    orderUpdates: Record<string, unknown>,
  ) {
    const orderBuild = orderBuilds.find(
      (currentOrderBuild) => currentOrderBuild.id === orderBuildId,
    );

    if (!orderBuild) {
      throw new Error("That open order could not be found.");
    }

    const now = new Date().toISOString();
    const orderNumber = String(orderUpdates.orderNumber || "").trim();
    const customerName = String(orderUpdates.customerName || "").trim();
    const businessName = String(orderUpdates.businessName || "").trim();
    const phoneNumber = String(orderUpdates.phoneNumber || "").trim();
    const deliveryDate = String(orderUpdates.deliveryDate || "").trim();
    const deliveryAddress = String(orderUpdates.deliveryAddress || "").trim();
    const customerDisplayName = businessName || customerName || "New customer";
    const waitingItems = normalizeOrderFlowItems(
      orderUpdates.waitingItems as Array<Record<string, unknown>>,
    ).filter((item) => item.path !== "inStock");
    const stockItems = normalizeOrderFlowItems(
      orderUpdates.stockItems as Array<Record<string, unknown>>,
    ).map((item) => ({ ...item, path: "inStock" }));
    const allItems = [...waitingItems, ...stockItems];
    const editedItemsById = new Map(allItems.map((item) => [item.id, item]));
    const originalWaitingItems = Array.isArray(orderBuild.waitingItems)
      ? (orderBuild.waitingItems as Array<Record<string, unknown>>)
      : Array.isArray(orderBuild.items)
        ? (orderBuild.items as Array<Record<string, unknown>>).filter(
            (item) => item.path !== "inStock",
          )
        : [];
    const originalStockItems = Array.isArray(orderBuild.stockItems)
      ? (orderBuild.stockItems as Array<Record<string, unknown>>)
      : [];
    const originalItemIds = new Set(
      [...originalWaitingItems, ...originalStockItems]
        .map((item) => String(item.id || ""))
        .filter(Boolean),
    );
    const addedWaitingItems = waitingItems.filter(
      (item) => !originalItemIds.has(String(item.id || "")),
    );
    const sourceOrderId = String(orderBuild.orderId || orderBuild.id || "");
    const orderedBy =
      String(orderBuild.orderedBy || currentUserCreator.name || "").trim() ||
      currentUserCreator.name;
    const createdSouthRunIds: string[] = [];
    const createdTheirTruckPOIds: string[] = [];
    const existingLinkedSouthRunIds = Array.isArray(
      orderBuild.linkedSouthRunIds,
    )
      ? orderBuild.linkedSouthRunIds.map(String)
      : [];
    const existingLinkedTheirTruckPOIds = Array.isArray(
      orderBuild.linkedTheirTruckPOIds,
    )
      ? orderBuild.linkedTheirTruckPOIds.map(String)
      : [];
    const linkedSouthRunIdSet = new Set(existingLinkedSouthRunIds);
    const linkedTheirTruckPOIdSet = new Set(existingLinkedTheirTruckPOIds);
    const southItemAdditionsByRunId = new Map<
      string,
      Array<Record<string, unknown>>
    >();
    const theirTruckItemAdditionsByPOId = new Map<
      string,
      Array<Record<string, unknown>>
    >();

    function mergeLinkedItems(
      recordItems: Array<Record<string, unknown>> = [],
    ) {
      return recordItems.map((recordItem) => {
        const editedItem = editedItemsById.get(String(recordItem.id || ""));

        return editedItem
          ? {
              ...recordItem,
              quantity: editedItem.quantity,
              description: editedItem.description,
              orderNumber,
              customerName: customerDisplayName,
              easilyDamaged:
                editedItem.easilyDamaged ?? recordItem.easilyDamaged,
            }
          : recordItem;
      });
    }

    function findRecordItem(
      recordItems: Array<Record<string, unknown>> = [],
    ) {
      return recordItems
        .map((recordItem) => editedItemsById.get(String(recordItem.id || "")))
        .find(Boolean);
    }

    function matchesAddedItemGroup(
      record: Record<string, unknown>,
      item: ReturnType<typeof normalizeOrderFlowItems>[number],
    ) {
      const recordPO = String(record.poNumber || "").trim().toLowerCase();
      const itemPO = String(item.poNumber || "").trim().toLowerCase();
      const recordVendor = String(record.vendor || "").trim().toLowerCase();
      const itemVendor = String(item.vendor || "").trim().toLowerCase();

      if (itemPO && recordPO !== itemPO) {
        return false;
      }

      if (itemVendor && recordVendor !== itemVendor) {
        return false;
      }

      return Boolean(itemPO || itemVendor);
    }

    function createLinkedRecordItems(
      items: ReturnType<typeof normalizeOrderFlowItems>,
      includePickupState = false,
    ) {
      return items.map((item) => ({
        id: String(item.id || createId()),
        quantity: item.quantity,
        itemNumber: item.itemNumber,
        description: item.description,
        materialUse: "order",
        easilyDamaged: Boolean(item.easilyDamaged),
        orderNumber,
        customerName: customerDisplayName,
        ...(includePickupState
          ? {
              pickedUp: false,
              pickedUpAt: null,
              pickupPhoto: null,
              pickupPhotos: [],
            }
          : {}),
      }));
    }

    const newSouthGroups = groupOrderFlowItems(
      addedWaitingItems.filter((item) => item.path === "wePickup"),
      (item) =>
        `${item.vendor || "Unknown vendor"}|${item.poNumber || item.id}`,
    );
    let updatedSupplierRunsAfterAdd = supplierRuns;

    for (const group of newSouthGroups) {
      const firstItem = group.items[0];
      const matchingSouthRun = supplierRuns.find((supplierRun) => {
        const status = String(supplierRun.status || "").toLowerCase();

        return (
          linkedSouthRunIdSet.has(supplierRun.id) &&
          status !== "complete" &&
          status !== "completed" &&
          matchesAddedItemGroup(
            supplierRun as unknown as Record<string, unknown>,
            firstItem,
          )
        );
      });

      if (matchingSouthRun) {
        const currentAdditions =
          southItemAdditionsByRunId.get(matchingSouthRun.id) || [];
        southItemAdditionsByRunId.set(matchingSouthRun.id, [
          ...currentAdditions,
          ...createLinkedRecordItems(group.items, true),
        ]);
        continue;
      }

      const driverNotes = Array.from(
        new Set(group.items.map((item) => item.driverNotes).filter(Boolean)),
      ).join("\n");
      const supplierRun: SupplierRun = {
        id: createId(),
        poNumber: firstItem.poNumber,
        vendor: firstItem.vendor,
        scheduledDate: firstItem.routeDate || deliveryDate,
        pickupDate: firstItem.routeDate || deliveryDate,
        orderedBy,
        customerName: customerDisplayName,
        orderNumber,
        driver: "",
        supplierAddress: firstItem.supplierAddress,
        createdByName: currentUserCreator.name,
        createdByEmail: currentUserCreator.email,
        createdById: currentUserCreator.id,
        vehicleId: "",
        vehicleTitle: "",
        vehicleBadge: "",
        dispatchStatus: "needsDispatch",
        status: "open",
        notes: driverNotes,
        sourceOrderId,
        sourceOrderNumber: orderNumber,
        stopWorkflowVersion: 2,
        items: createLinkedRecordItems(
          group.items,
          true,
        ) as SupplierRun["items"],
        createdAt: now,
        updatedAt: now,
      };

      updatedSupplierRunsAfterAdd = await addSupplierRun(
        stripUndefinedFields(supplierRun),
        updatedSupplierRunsAfterAdd,
      );
      createdSouthRunIds.push(supplierRun.id);
    }

    if (createdSouthRunIds.length > 0) {
      setSupplierRuns(updatedSupplierRunsAfterAdd);
    }

    const newTheirTruckGroups = groupOrderFlowItems(
      addedWaitingItems.filter((item) => item.path === "supplierDelivery"),
      (item) =>
        `${item.vendor || "Unknown vendor"}|${item.poNumber || item.id}`,
    );
    let updatedTheirTruckPOsAfterAdd = theirTruckPOs;

    for (const group of newTheirTruckGroups) {
      const firstItem = group.items[0];
      const matchingTheirTruckPO = theirTruckPOs.find((theirTruckPO) => {
        const status = String(theirTruckPO.status || "").toLowerCase();

        return (
          linkedTheirTruckPOIdSet.has(theirTruckPO.id) &&
          !["complete", "completed", "delivered", "cancelled"].includes(
            status,
          ) &&
          matchesAddedItemGroup(
            theirTruckPO as unknown as Record<string, unknown>,
            firstItem,
          )
        );
      });

      if (matchingTheirTruckPO) {
        const currentAdditions =
          theirTruckItemAdditionsByPOId.get(matchingTheirTruckPO.id) || [];
        theirTruckItemAdditionsByPOId.set(matchingTheirTruckPO.id, [
          ...currentAdditions,
          ...createLinkedRecordItems(group.items),
        ]);
        continue;
      }

      const theirTruckPO: TheirTruckPO = {
        id: createId(),
        poNumber: firstItem.poNumber,
        deliveryDate: firstItem.supplierDate || deliveryDate,
        vendor: firstItem.vendor,
        vendorAddress: firstItem.supplierAddress,
        customerName: customerDisplayName,
        businessName,
        orderNumber,
        isStock: false,
        status: "scheduled",
        createdByName: currentUserCreator.name,
        createdByEmail: currentUserCreator.email,
        createdById: currentUserCreator.id,
        orderedBy,
        sourceOrderId,
        sourceOrderNumber: orderNumber,
        sentToDeliveryCalendarAt: now,
        supplierNote: firstItem.supplierNote,
        items: createLinkedRecordItems(group.items),
        createdAt: now,
        updatedAt: now,
      };

      updatedTheirTruckPOsAfterAdd = await saveTheirTruckPO(
        stripUndefinedFields(theirTruckPO),
      );
      createdTheirTruckPOIds.push(theirTruckPO.id);
    }

    if (createdTheirTruckPOIds.length > 0) {
      setTheirTruckPOs(updatedTheirTruckPOsAfterAdd);
    }

    const savedBuild = {
      ...orderBuild,
      orderNumber,
      customerName,
      businessName,
      phoneNumber,
      deliveryDate,
      deliveryAddress,
      waitingItems,
      stockItems,
      linkedSouthRunIds: Array.from(
        new Set([...existingLinkedSouthRunIds, ...createdSouthRunIds]),
      ),
      linkedTheirTruckPOIds: Array.from(
        new Set([
          ...existingLinkedTheirTruckPOIds,
          ...createdTheirTruckPOIds,
        ]),
      ),
      updatedAt: now,
    };
    const updatedOrderBuilds = await saveOrderBuild(savedBuild);
    setOrderBuilds(updatedOrderBuilds);

    const linkedSalesOrder = salesOrders.find(
      (salesOrder) => salesOrder.id === orderBuild.orderId,
    );

    if (linkedSalesOrder) {
      const updatedSalesOrders = await saveSalesOrder({
        ...linkedSalesOrder,
        orderNumber,
        customerName,
        businessName,
        phone: phoneNumber,
        phoneNumber,
        deliveryDate,
        deliveryAddress,
        poNumbers: Array.from(
          new Set(allItems.map((item) => item.poNumber).filter(Boolean)),
        ),
        items: allItems,
        updatedAt: now,
      });
      setSalesOrders(updatedSalesOrders);
    }

    const southRunUpdates = supplierRuns
      .filter((supplierRun) => linkedSouthRunIdSet.has(supplierRun.id))
      .map((supplierRun) => {
        const recordItems = Array.isArray(supplierRun.items)
          ? supplierRun.items
          : [];
        const firstEditedItem = findRecordItem(recordItems);

        return {
          id: supplierRun.id,
          orderNumber,
          sourceOrderNumber: orderNumber,
          customerName: customerDisplayName,
          poNumber: firstEditedItem?.poNumber ?? supplierRun.poNumber ?? "",
          vendor: firstEditedItem?.vendor ?? supplierRun.vendor ?? "",
          supplierAddress:
            firstEditedItem?.supplierAddress ?? supplierRun.supplierAddress ?? "",
          scheduledDate:
            firstEditedItem?.routeDate ?? supplierRun.scheduledDate ?? "",
          pickupDate:
            firstEditedItem?.routeDate ?? supplierRun.pickupDate ?? "",
          items: [
            ...mergeLinkedItems(recordItems),
            ...(southItemAdditionsByRunId.get(supplierRun.id) || []),
          ],
        };
      });

    if (southRunUpdates.length > 0) {
      const updatedSupplierRuns = await updateSupplierRunsBulk(
        southRunUpdates,
        updatedSupplierRunsAfterAdd,
      );
      setSupplierRuns(updatedSupplierRuns);
    }

    for (const theirTruckPO of theirTruckPOs.filter((po) =>
      linkedTheirTruckPOIdSet.has(po.id),
    )) {
      const recordItems = Array.isArray(theirTruckPO.items)
        ? theirTruckPO.items
        : [];
      const firstEditedItem = findRecordItem(recordItems);
      const updatedTheirTruckPOs = await saveTheirTruckPO({
        ...theirTruckPO,
        orderNumber,
        sourceOrderNumber: orderNumber,
        customerName: customerDisplayName,
        businessName,
        poNumber: firstEditedItem?.poNumber ?? theirTruckPO.poNumber ?? "",
        vendor: firstEditedItem?.vendor ?? theirTruckPO.vendor ?? "",
        vendorAddress:
          firstEditedItem?.supplierAddress ?? theirTruckPO.vendorAddress ?? "",
        deliveryDate:
          firstEditedItem?.supplierDate ?? theirTruckPO.deliveryDate ?? "",
        items: [
          ...mergeLinkedItems(recordItems),
          ...(theirTruckItemAdditionsByPOId.get(theirTruckPO.id) || []),
        ],
        updatedAt: now,
      });
      setTheirTruckPOs(updatedTheirTruckPOs);
    }

    const linkedPodPickupIds = new Set(
      Array.isArray(orderBuild.linkedPodPickupIds)
        ? orderBuild.linkedPodPickupIds.map(String)
        : [],
    );

    for (const podPickup of podPickups.filter((pickup) =>
      linkedPodPickupIds.has(String(pickup.id || "")),
    )) {
      const recordItems = Array.isArray(podPickup.items)
        ? (podPickup.items as Array<Record<string, unknown>>)
        : [];
      const firstEditedItem = findRecordItem(recordItems);
      const updatedPodPickups = await savePodPickup({
        ...podPickup,
        orderNumber,
        sourceOrderNumber: orderNumber,
        customerName: customerDisplayName,
        businessName,
        poNumber: firstEditedItem?.poNumber ?? podPickup.poNumber ?? "",
        vendor: firstEditedItem?.vendor ?? podPickup.vendor ?? "",
        vendorAddress:
          firstEditedItem?.supplierAddress ?? podPickup.vendorAddress ?? "",
        podDate: firstEditedItem?.supplierDate ?? podPickup.podDate ?? "",
        items: mergeLinkedItems(recordItems),
        updatedAt: now,
      });
      setPodPickups(updatedPodPickups);
    }

    const linkedDelivery = deliveries.find(
      (delivery) => delivery.id === orderBuild.linkedDeliveryId,
    );

    if (linkedDelivery) {
      const currentDeliveryItems = Array.isArray(linkedDelivery.items)
        ? (linkedDelivery.items as Array<Record<string, unknown>>)
        : [];
      const currentDeliveryItemIds = new Set(
        currentDeliveryItems
          .map((item) => String(item.id || ""))
          .filter(Boolean),
      );
      const addedDeliveryItems = allItems
        .filter(
          (item) => !currentDeliveryItemIds.has(String(item.id || "")),
        )
        .map((item) => ({
          id: String(item.id || createId()),
          quantity: item.quantity,
          itemNumber: item.itemNumber,
          description: item.description,
          vendor: item.vendor,
          poNumber: item.poNumber,
          fulfillmentPath: item.path,
          delivered: false,
        }));

      const updatedDeliveries = await updateDelivery(linkedDelivery.id, {
        orderNumber,
        sourceOrderNumber: orderNumber,
        customerName: customerDisplayName,
        contactName: customerName,
        contactPhone: phoneNumber,
        phoneNumber,
        address: deliveryAddress,
        deliveryDate,
        items: [
          ...mergeLinkedItems(currentDeliveryItems),
          ...addedDeliveryItems,
        ],
      });
      setDeliveries(updatedDeliveries);
    }

    setSyncError("");
  }

  async function handleConvertWillCallToDelivery(
    orderBuildId: string,
    conversion: { deliveryDate: string; deliveryAddress: string },
  ) {
    const orderBuild = orderBuilds.find(
      (currentOrderBuild) => currentOrderBuild.id === orderBuildId,
    );

    if (!orderBuild) {
      throw new Error("That will-call order could not be found.");
    }

    const linkedSalesOrder =
      salesOrders.find(
        (salesOrder) => salesOrder.id === String(orderBuild.orderId || ""),
      ) ||
      salesOrders.find(
        (salesOrder) =>
          normalizeSearchNumber(salesOrder.orderNumber) ===
          normalizeSearchNumber(orderBuild.orderNumber),
      );
    const customerId = String(
      orderBuild.customerId || linkedSalesOrder?.customerId || "",
    ).trim();
    const customer = customers.find(
      (currentCustomer) => currentCustomer.id === customerId,
    );
    const contactId = String(
      orderBuild.customerContactId || linkedSalesOrder?.contactId || "",
    ).trim();
    const contact = customer?.contacts?.find(
      (currentContact) => currentContact.id === contactId,
    );
    const deliveryDate = String(conversion.deliveryDate || "").trim();
    const deliveryAddress = String(
      conversion.deliveryAddress ||
        orderBuild.deliveryAddress ||
        linkedSalesOrder?.deliveryAddress ||
        customer?.address ||
        customer?.streetAddress ||
        "",
    ).trim();

    if (!deliveryDate) {
      throw new Error("Select a delivery date.");
    }

    if (!deliveryAddress) {
      throw new Error("Enter the delivery address.");
    }

    const now = new Date().toISOString();
    const orderNumber = String(
      orderBuild.orderNumber || linkedSalesOrder?.orderNumber || "",
    ).trim();
    const customerName = String(
      orderBuild.customerName ||
        linkedSalesOrder?.customerName ||
        contact?.name ||
        customer?.name ||
        "",
    ).trim();
    const businessName = String(
      orderBuild.businessName ||
        linkedSalesOrder?.businessName ||
        customer?.companyName ||
        "",
    ).trim();
    const customerDisplayName = businessName || customerName || "Customer";
    const contactLabel = String(
      orderBuild.customerContactLabel ||
        linkedSalesOrder?.contactLabel ||
        contact?.label ||
        "",
    ).trim();
    const contactEmail = String(
      orderBuild.customerContactEmail ||
        linkedSalesOrder?.contactEmail ||
        contact?.email ||
        customer?.email ||
        "",
    ).trim();
    const phoneNumber = String(
      orderBuild.phoneNumber ||
        linkedSalesOrder?.phoneNumber ||
        linkedSalesOrder?.phone ||
        contact?.phone ||
        "",
    ).trim();
    const waitingItems = Array.isArray(orderBuild.waitingItems)
      ? (orderBuild.waitingItems as Array<Record<string, unknown>>)
      : Array.isArray(orderBuild.items)
        ? (orderBuild.items as Array<Record<string, unknown>>).filter(
            (item) => item.path !== "inStock",
          )
        : [];
    const stockItems = Array.isArray(orderBuild.stockItems)
      ? (orderBuild.stockItems as Array<Record<string, unknown>>)
      : Array.isArray(orderBuild.items)
        ? (orderBuild.items as Array<Record<string, unknown>>).filter(
            (item) => item.path === "inStock",
          )
        : [];
    const cleanItems = normalizeOrderFlowItems([
      ...waitingItems,
      ...stockItems,
    ]);
    let linkedDeliveryId = String(orderBuild.linkedDeliveryId || "").trim();
    const linkedDelivery = linkedDeliveryId
      ? deliveries.find((delivery) => delivery.id === linkedDeliveryId)
      : undefined;

    if (linkedDelivery) {
      const updatedDeliveries = await updateDelivery(linkedDelivery.id, {
        deliveryDate,
        address: deliveryAddress,
        dispatchStatus: linkedDelivery.driver ? "assigned" : "needsDispatch",
        status: "open",
        updatedAt: now,
      });
      setDeliveries(updatedDeliveries);
    } else {
      linkedDeliveryId = createId();

      const delivery: Delivery = {
        id: linkedDeliveryId,
        orderNumber,
        customerId,
        deliveryTitle: customerDisplayName,
        customerName: customerDisplayName,
        address: deliveryAddress,
        contactId,
        contactLabel,
        contactName: customerName,
        contactEmail,
        contactPhone: phoneNumber,
        phoneNumber,
        customerTextUpdatesEnabled: Boolean(
          orderBuild.customerTextUpdatesEnabled ??
            linkedSalesOrder?.customerTextUpdatesEnabled,
        ),
        driver: "",
        drivers: [],
        dispatchAssignments: [],
        deliveryType: "Standard",
        routeStopType: "delivery",
        returnNumber: "",
        returnDate: "",
        returnNotes: "",
        unloadType: String(linkedSalesOrder?.unloadType || "Forklift"),
        hasHardware: Boolean(linkedSalesOrder?.hasHardware),
        needsTarp: Boolean(linkedSalesOrder?.needsTarp),
        hardwareChecked: false,
        deliveryLocationNotes: String(
          linkedSalesOrder?.deliveryLocationNotes || "",
        ),
        generalNotes: String(
          linkedSalesOrder?.deliveryNotes || linkedSalesOrder?.notes || "",
        ),
        deliveryNotes: String(
          linkedSalesOrder?.deliveryNotes || linkedSalesOrder?.notes || "",
        ),
        items: cleanItems.map((item) => ({
          id: String(item.id || createId()),
          quantity: item.quantity,
          itemNumber: item.itemNumber,
          description: item.description,
          vendor: item.vendor,
          poNumber: item.poNumber,
          fulfillmentPath: item.path,
          delivered: false,
        })),
        deliveryPhoto: null,
        deliveryPhotos: [],
        hardwarePhoto: null,
        hardwarePhotos: [],
        deliveredAt: "",
        dispatchStatus: "needsDispatch",
        deliveryScope: "full",
        deliveryScopeNotes: "",
        deliveryDate,
        deliveryTimeSlot: "",
        deliveryOriginName: "Capital Lumber",
        deliveryOriginAddress: capitalLumberAddress,
        status: "open",
        sourceOrderId: String(linkedSalesOrder?.id || orderBuild.orderId || ""),
        sourceOrderNumber: orderNumber,
        orderedBy: String(
          orderBuild.orderedBy || currentUserCreator.name || "",
        ),
        createdAt: now,
        updatedAt: now,
      };

      await handleAddDelivery(stripUndefinedFields(delivery));
    }

    const updatedOrderBuilds = await saveOrderBuild({
      ...orderBuild,
      handoffType: "delivery",
      deliveryDate,
      deliveryAddress,
      linkedDeliveryId,
      updatedAt: now,
    });
    setOrderBuilds(updatedOrderBuilds);

    if (linkedSalesOrder) {
      const updatedSalesOrders = await saveSalesOrder({
        ...linkedSalesOrder,
        handoffType: "delivery",
        deliveryDate,
        deliveryAddress,
        updatedAt: now,
      });
      setSalesOrders(updatedSalesOrders);
    }

    setSyncError("");
  }

  async function handleArchiveOrderBuild(orderBuildId: string) {
    const orderBuild = orderBuilds.find(
      (currentOrderBuild) => currentOrderBuild.id === orderBuildId,
    );
    const orderLabel = orderBuild?.orderNumber
      ? `order ${String(orderBuild.orderNumber)}`
      : "this order";

    if (!canArchiveRecord(orderLabel)) {
      return;
    }

    const updatedOrderBuilds = await saveOrderBuild({
      ...orderBuild,
      id: orderBuildId,
      status: "archived",
      archived: true,
      archivedAt: new Date().toISOString(),
      archivedBy: currentUserCreator,
    });

    setOrderBuilds(updatedOrderBuilds);
    setSyncError("");
  }

  async function handlePermanentlyDeleteOrder(orderNumber: string) {
    const targetOrderKey = normalizeOrderRecordKey(orderNumber);

    if (!targetOrderKey) {
      return false;
    }

    const matchingOrderBuilds = orderBuilds.filter(
      (orderBuild) => getRecordOrderKey(orderBuild) === targetOrderKey,
    );
    const matchingSalesOrders = salesOrders.filter(
      (salesOrder) => getRecordOrderKey(salesOrder) === targetOrderKey,
    );
    const linkedSourceOrderIds = new Set(
      [
        ...matchingSalesOrders.map((salesOrder) => salesOrder.id),
        ...matchingOrderBuilds.map((orderBuild) => orderBuild.orderId),
      ]
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    );
    const getLinkedIds = (fieldName: string) =>
      new Set(
        matchingOrderBuilds
          .flatMap((orderBuild) =>
            Array.isArray(orderBuild[fieldName])
              ? (orderBuild[fieldName] as unknown[])
              : orderBuild[fieldName]
                ? [orderBuild[fieldName]]
                : [],
          )
          .map((value) => String(value || "").trim())
          .filter(Boolean),
      );
    const linkedSouthRunIds = getLinkedIds("linkedSouthRunIds");
    const linkedTheirTruckPOIds = getLinkedIds("linkedTheirTruckPOIds");
    const linkedPodPickupIds = getLinkedIds("linkedPodPickupIds");
    const linkedDeliveryIds = getLinkedIds("linkedDeliveryId");
    const belongsToOrder = (record: Record<string, unknown>) =>
      getRecordOrderKey(record) === targetOrderKey ||
      linkedSourceOrderIds.has(String(record.sourceOrderId || "").trim());
    const matchingDeliveries = deliveries.filter(
      (delivery) =>
        belongsToOrder(delivery) || linkedDeliveryIds.has(delivery.id),
    );
    const matchingSupplierRuns = supplierRuns.filter(
      (supplierRun) =>
        belongsToOrder(supplierRun) || linkedSouthRunIds.has(supplierRun.id),
    );
    const matchingTheirTruckPOs = theirTruckPOs.filter(
      (theirTruckPO) =>
        belongsToOrder(theirTruckPO) ||
        linkedTheirTruckPOIds.has(theirTruckPO.id),
    );
    const matchingPodPickups = podPickups.filter(
      (podPickup) =>
        belongsToOrder(podPickup) || linkedPodPickupIds.has(String(podPickup.id)),
    );
    const matchingCheckIns = checkIns.filter((checkIn) => {
      const orderAssignment = checkIn.orderAssignment as
        | Record<string, unknown>
        | undefined;

      return (
        normalizeOrderRecordKey(
          orderAssignment?.internalReference ||
            checkIn.sourceTheirTruckOrderNumber,
        ) === targetOrderKey
      );
    });
    const recordCount =
      matchingOrderBuilds.length +
      matchingSalesOrders.length +
      matchingDeliveries.length +
      matchingSupplierRuns.length +
      matchingTheirTruckPOs.length +
      matchingPodPickups.length +
      matchingCheckIns.length;

    if (recordCount === 0) {
      window.alert(`Order ${orderNumber} could not be found.`);
      return false;
    }

    if (!canDeleteRecord(`order ${orderNumber} and all linked records`)) {
      return false;
    }

    if (
      !window.confirm(
        `Permanently delete order ${orderNumber} and its linked delivery and pickup records? This cannot be undone.`,
      )
    ) {
      return false;
    }

    try {
      for (const delivery of matchingDeliveries) {
        await deleteDeliveryRecord(delivery.id);
      }

      let updatedSupplierRuns = supplierRuns;
      for (const supplierRun of matchingSupplierRuns) {
        updatedSupplierRuns = await deleteSupplierRun(
          supplierRun.id,
          updatedSupplierRuns,
        );
      }
      setSupplierRuns(updatedSupplierRuns);

      let updatedTheirTruckPOs = theirTruckPOs;
      for (const theirTruckPO of matchingTheirTruckPOs) {
        updatedTheirTruckPOs = await deleteTheirTruckPO(theirTruckPO.id);
      }
      setTheirTruckPOs(updatedTheirTruckPOs);

      let updatedPodPickups = podPickups;
      for (const podPickup of matchingPodPickups) {
        updatedPodPickups = await deletePodPickup(String(podPickup.id));
      }
      setPodPickups(updatedPodPickups);

      let updatedCheckIns = checkIns;
      for (const checkIn of matchingCheckIns) {
        updatedCheckIns = await deleteCheckIn(String(checkIn.id));
      }
      setCheckIns(updatedCheckIns);

      let updatedSalesOrders = salesOrders;
      for (const salesOrder of matchingSalesOrders) {
        updatedSalesOrders = await deleteSalesOrder(salesOrder.id);
      }
      setSalesOrders(updatedSalesOrders);

      let updatedOrderBuilds = orderBuilds;
      for (const orderBuild of matchingOrderBuilds) {
        updatedOrderBuilds = await deleteOrderBuild(String(orderBuild.id));
      }
      setOrderBuilds(updatedOrderBuilds);
      setSyncError("");
      return true;
    } catch (error) {
      const errorMessage = getFirebaseErrorMessage(error);

      console.error(`Unable to permanently delete order ${orderNumber}:`, error);
      setSyncError(errorMessage);
      throw new Error(errorMessage);
    }
  }

  async function handleDeleteOrderBuild(orderBuildId: string) {
    const orderBuild = orderBuilds.find(
      (currentOrderBuild) => currentOrderBuild.id === orderBuildId,
    );

    if (orderBuild?.orderNumber) {
      await handlePermanentlyDeleteOrder(String(orderBuild.orderNumber));
      return;
    }

    const orderLabel = orderBuild?.orderNumber
      ? `order ${String(orderBuild.orderNumber)}`
      : "this order";

    if (!canDeleteRecord(orderLabel)) {
      return;
    }

    const updatedOrderBuilds = await deleteOrderBuild(orderBuildId);

    setOrderBuilds(updatedOrderBuilds);
    setSyncError("");
  }

  async function handleCompleteOrderBuild(orderBuildId: string) {
    const orderBuild = orderBuilds.find(
      (currentOrderBuild) => currentOrderBuild.id === orderBuildId,
    );

    if (!orderBuild) {
      return;
    }

    const completedAt = new Date().toISOString();
    const updatedOrderBuilds = await saveOrderBuild({
      ...orderBuild,
      status: "complete",
      completedAt,
      completedBy: currentUserCreator,
    });

    setOrderBuilds(updatedOrderBuilds);
    setSyncError("");
  }

  async function handleDeleteTheirTruckPO(theirTruckPOId: string) {
    const theirTruckPO = theirTruckPOs.find(
      (currentTheirTruckPO) => currentTheirTruckPO.id === theirTruckPOId,
    );
    const poNumber =
      typeof theirTruckPO?.poNumber === "string"
        ? `PO ${theirTruckPO.poNumber}`
        : "this Their Truck PO";

    if (!canDeleteRecord(poNumber)) {
      return;
    }

    const updatedTheirTruckPOs =
      await deleteTheirTruckPO(theirTruckPOId);
    setTheirTruckPOs(updatedTheirTruckPOs);
    setSyncError("");
  }

  async function handleSaveDeliverySettings(
    updatedDeliverySettings: DeliverySettings,
  ) {
    const savedDeliverySettings = await saveDeliverySettings(
      updatedDeliverySettings,
    );

    setDeliverySettings(savedDeliverySettings);
    setSyncError("");
  }

  async function handleSaveVendorSettings(
    updatedVendorSettings: VendorSettings,
  ) {
    const savedVendorSettings = await saveVendorSettings(updatedVendorSettings);

    setVendorSettings(savedVendorSettings);
    setSyncError("");
  }

  async function handleSaveRemovedInventoryItems(removedItemNumbers: string[]) {
    const savedInventorySettings = await saveInventorySettings({
      ...inventorySettings,
      removedItemNumbers,
    });

    setInventorySettings(savedInventorySettings);
    setSyncError("");
  }

  async function handleSaveCustomInventoryItems(
    customItems: Array<Record<string, unknown>>,
  ) {
    const savedInventorySettings = await saveInventorySettings({
      ...inventorySettings,
      customItems,
    });

    setInventorySettings(savedInventorySettings);
    setSyncError("");
  }

  async function handleSaveInventoryCount(
    inventoryCount: {
      itemNumber: string;
      description: string;
      onHand: number;
      unit?: string;
    },
  ) {
    const savedCount = await saveInventoryCount({
      ...inventoryCount,
      currentUser: currentUserCreator,
    });

    setInventoryCounts((currentCounts) => ({
      ...currentCounts,
      [String(savedCount.itemKey)]: savedCount,
    }));
    setSyncError("");
    return savedCount;
  }

  async function handleSaveInventoryValuation(
    inventoryValuation: {
      date: string;
      totalValue: number;
      itemCount: number;
      pricedItemCount: number;
      unpricedItemCount: number;
      items?: Array<Record<string, unknown>>;
    },
  ) {
    const savedValuation = await saveInventoryValuation({
      ...inventoryValuation,
      currentUser: currentUserCreator,
    });

    setInventoryValuations((currentValuations) => ({
      ...currentValuations,
      [String(savedValuation.date)]: savedValuation,
    }));
    setSyncError("");
    return savedValuation;
  }

  async function handleSaveInventoryItemDetails(
    inventoryItemDetailsUpdate: {
      itemNumber: string;
      locationDescription: string;
      locationNote: string;
      existingPhotos: Array<Record<string, unknown>>;
      photoFiles: File[];
    },
  ) {
    const savedDetails = await saveInventoryItemDetails({
      ...inventoryItemDetailsUpdate,
      currentUser: currentUserCreator,
    });

    setInventoryItemDetails((currentDetails) => ({
      ...currentDetails,
      [String(savedDetails.itemKey)]: savedDetails,
    }));
    setSyncError("");
    return savedDetails;
  }

  async function handleEnsureMonthlyPaymentLinks(month: string) {
    const updatedPaymentLinks = await ensureMonthlyPaymentLinks(
      customers,
      month,
      currentUserCreator,
    );

    setCustomerPaymentLinks(updatedPaymentLinks);
    setSyncError("");
  }

  async function handleUpdateCustomerPaymentLink(
    paymentLinkId: string,
    updates: Partial<CustomerPaymentLink>,
  ) {
    const updatedPaymentLinks = await updateCustomerPaymentLink(
      paymentLinkId,
      updates,
    );

    setCustomerPaymentLinks(updatedPaymentLinks);
    setSyncError("");
  }

  async function handleAddCheckIn(checkIn: CheckIn) {
    const updatedCheckIns = await addCheckIn(checkIn);
    setCheckIns(updatedCheckIns);

    const knownSupplierRuns =
      supplierRuns.length > 0 ? supplierRuns : receivingSouthLookupRuns;
    const southCompletionUpdates = getSouthCheckInCompletionUpdates(
      knownSupplierRuns,
      [checkIn],
    );

    if (southCompletionUpdates.length > 0) {
      try {
        const updatedSupplierRuns = await updateSupplierRunsBulk(
          southCompletionUpdates,
          knownSupplierRuns,
        );

        if (supplierRuns.length > 0) {
          setSupplierRuns(updatedSupplierRuns);
        } else {
          setReceivingSouthLookupRuns(updatedSupplierRuns);
        }
      } catch (error) {
        console.error(
          "Check-in saved, but the linked South PO could not be reconciled:",
          error,
        );
      }
    }

    const linkedTheirTruckPOId = String(
      checkIn.sourceTheirTruckPOId || "",
    ).trim();
    const linkedTheirTruckPO = theirTruckPOs.find(
      (theirTruckPO) => theirTruckPO.id === linkedTheirTruckPOId,
    );

    if (linkedTheirTruckPO) {
      try {
        const expectedItems = Array.isArray(linkedTheirTruckPO.items)
          ? linkedTheirTruckPO.items
          : [];
        const receivingSummary = getPOReceivingSummary(
          updatedCheckIns,
          linkedTheirTruckPO.poNumber,
          expectedItems.length,
        );
        const itemReceivingStates = getReceivingItemStates(
          expectedItems,
          receivingSummary.receivedItems,
        );
        const hasOutstandingItems =
          expectedItems.length === 0 ||
          itemReceivingStates.some(({ isReceived }) => !isReceived);
        const receivedAt = String(
          checkIn.checkedInAt || new Date().toISOString(),
        );
        const updatedTheirTruckPOs = await saveTheirTruckPO({
          ...linkedTheirTruckPO,
          status: hasOutstandingItems ? "partial" : "complete",
          completedAt: hasOutstandingItems ? "" : receivedAt,
          lastReceivedAt: receivedAt,
          receivedCheckInId: checkIn.id,
        });

        setTheirTruckPOs(updatedTheirTruckPOs);
      } catch (error) {
        console.error(
          "Check-in saved, but the linked Their Truck PO receiving status could not be reconciled:",
          error,
        );
      }
    }

    setSyncError("");
  }

  async function handleUpdateAssignment(
    checkInId: string,
    orderAssignment: OrderAssignment,
  ) {
    const updatedCheckIns = await updateCheckInAssignment(
      checkInId,
      orderAssignment,
    );

    setCheckIns(updatedCheckIns);
    setSyncError("");
  }

  async function handleUpdateCheckInReceivingDetails(
    checkInId: string,
    updates: Record<string, unknown>,
  ) {
    const updatedCheckIns = await updateCheckInReceivingDetails(
      checkInId,
      updates,
    );

    setCheckIns(updatedCheckIns);
    setSyncError("");

    return updatedCheckIns;
  }

  async function handleDeleteCheckIn(checkInId: string) {
    const checkIn = checkIns.find(
      (currentCheckIn) => currentCheckIn.id === checkInId,
    );
    const poNumber =
      typeof checkIn?.poNumber === "string"
        ? `PO ${checkIn.poNumber}`
        : "this check-in";

    if (!canDeleteRecord(poNumber)) {
      return;
    }

    const updatedCheckIns = await deleteCheckIn(checkInId);
    setCheckIns(updatedCheckIns);
    setSyncError("");
  }

  async function handleAddSupplierRun(
    supplierRun: SupplierRun,
  ) {
    const updatedSupplierRuns =
      await addSupplierRun(supplierRun, supplierRuns);

    setSupplierRuns(updatedSupplierRuns);
    setSyncError("");
  }

  async function handleUpdateSupplierRun(
    supplierRunId: string,
    supplierRunUpdates: Partial<SupplierRun>,
  ) {
    const updatedSupplierRuns = await updateSupplierRun(
      supplierRunId,
      supplierRunUpdates,
      supplierRuns,
    );

    setSupplierRuns(updatedSupplierRuns);
    setSyncError("");

    return updatedSupplierRuns;
  }

  async function handleSendOrderPOToSouthDispatch(payload: {
    poNumber: string;
    orderNumber?: string;
    sourceOrderId?: string;
    customerName?: string;
    vendor?: string;
    supplierAddress?: string;
    notes?: string;
    items?: Array<Record<string, unknown>>;
  }) {
    const poNumber = String(payload.poNumber || "").trim();

    if (!poNumber) {
      throw new Error("Choose a PO before sending it to South dispatch.");
    }

    const poKey = normalizeOrderRecordKey(poNumber);
    const orderNumber = String(payload.orderNumber || "").trim();
    const orderKey = normalizeOrderRecordKey(orderNumber);
    const matchingPOs = supplierRuns.filter(
      (supplierRun) =>
        normalizeOrderRecordKey(supplierRun.poNumber) === poKey,
    );
    const matchingSupplierRun =
      matchingPOs.find((supplierRun) => {
        const supplierRunOrderKey = normalizeOrderRecordKey(
          supplierRun.sourceOrderNumber || supplierRun.orderNumber,
        );

        return orderKey && supplierRunOrderKey === orderKey;
      }) ||
      [...matchingPOs].sort((leftRun, rightRun) =>
        String(rightRun.updatedAt || rightRun.createdAt || "").localeCompare(
          String(leftRun.updatedAt || leftRun.createdAt || ""),
        ),
      )[0];
    const now = new Date().toISOString();
    const today = getDateInputValue();
    const sourceItems = Array.isArray(payload.items) ? payload.items : [];
    const resetItems = (
      matchingSupplierRun?.items?.length
        ? matchingSupplierRun.items
        : sourceItems
    ).map((item, index) => {
      const sourceItem = item as Record<string, unknown>;

      return {
        id: String(sourceItem.id || `${poKey}-${index + 1}`),
        quantity: String(sourceItem.quantity || sourceItem.qty || "").trim(),
        itemNumber: String(
          sourceItem.itemNumber || sourceItem.itemCode || "",
        ).trim(),
        description: String(
          sourceItem.description ||
            sourceItem.materialDescription ||
            sourceItem.itemDescription ||
            sourceItem.name ||
            "PO pickup",
        ).trim(),
        materialUse: String(sourceItem.materialUse || "order"),
        orderNumber: String(sourceItem.orderNumber || orderNumber).trim(),
        customerName: String(
          sourceItem.customerName || payload.customerName || "",
        ).trim(),
        easilyDamaged: Boolean(sourceItem.easilyDamaged),
        pickedUp: false,
        pickedUpAt: null,
        pickupPhoto: null,
        pickupPhotos: [],
      };
    });
    const vendor = String(
      payload.vendor || matchingSupplierRun?.vendor || "Vendor not entered",
    ).trim();
    const supplierAddress = String(
      payload.supplierAddress ||
        matchingSupplierRun?.supplierAddress ||
        supplierAddressMap[vendor] ||
        "",
    ).trim();

    if (matchingSupplierRun) {
      const wasAlreadyWaiting =
        matchingSupplierRun.status !== "complete" &&
        matchingSupplierRun.dispatchStatus === "needsDispatch" &&
        !matchingSupplierRun.driver;

      await handleUpdateSupplierRun(matchingSupplierRun.id, {
        scheduledDate: today,
        pickupDate: today,
        driver: "",
        vehicleId: "",
        vehicleTitle: "",
        vehicleBadge: "",
        dispatchStatus: "needsDispatch",
        status: "open",
        stopArrivedAt: null,
        stopCompletedAt: null,
        completedAt: null,
        items: resetItems,
        resentToSouthDispatchAt: now,
        updatedAt: now,
      });

      return {
        action: wasAlreadyWaiting ? "refreshed" : "reopened",
        message: wasAlreadyWaiting
          ? `PO ${poNumber} is already in South Needs Dispatch and was refreshed for today.`
          : `PO ${poNumber} was reopened and sent to South Needs Dispatch for today.`,
      };
    }

    const supplierRun: SupplierRun = {
      id: createId(),
      poNumber,
      vendor,
      scheduledDate: today,
      pickupDate: today,
      orderedBy: currentUserCreator.name,
      customerName: String(payload.customerName || "").trim(),
      orderNumber,
      driver: "",
      supplierAddress,
      createdByName: currentUserCreator.name,
      createdByEmail: currentUserCreator.email,
      createdById: currentUserCreator.id,
      vehicleId: "",
      vehicleTitle: "",
      vehicleBadge: "",
      dispatchStatus: "needsDispatch",
      status: "open",
      source: "manual-delivery-po-resend",
      sourceOrderId: String(payload.sourceOrderId || "").trim(),
      sourceOrderNumber: orderNumber,
      notes: String(payload.notes || "").trim(),
      stopWorkflowVersion: 2,
      items:
        resetItems.length > 0
          ? resetItems
          : [
              {
                id: createId(),
                description: "PO pickup",
                orderNumber,
                customerName: String(payload.customerName || "").trim(),
                pickedUp: false,
                pickedUpAt: null,
                pickupPhoto: null,
                pickupPhotos: [],
              },
            ],
      createdAt: now,
      updatedAt: now,
    };

    await handleAddSupplierRun(stripUndefinedFields(supplierRun));

    return {
      action: "created",
      message: `PO ${poNumber} was created in South Needs Dispatch for pickup today.`,
    };
  }

  async function handleAddDelivery(delivery: Delivery) {
    const updatedDeliveries = await addDelivery({
      ...delivery,
      dispatchStatus: delivery.driver
        ? "assigned"
        : delivery.dispatchStatus || "needsDispatch",
    });

    setDeliveries(updatedDeliveries);
    setSyncError("");
  }

  function normalizeOrderFlowItems(items: Array<Record<string, unknown>>) {
    return (Array.isArray(items) ? items : [])
      .filter((item) => {
        const description = String(item.description || "").trim();
        const quantity = String(item.quantity || "").trim();
        const poNumber = String(item.poNumber || "").trim();

        return Boolean(description || quantity || poNumber);
      })
      .map((item, index) => ({
        ...item,
        id: String(item.id || createId()),
        quantity: String(item.quantity || "").trim(),
        itemNumber: String(item.itemNumber || "").trim(),
        description: String(item.description || "").trim(),
        path: String(item.path || "supplierDelivery"),
        vendor: String(item.vendor || "").trim(),
        supplierAddress: String(item.supplierAddress || "").trim(),
        poNumber: String(item.poNumber || "").trim(),
        routeDate: String(item.routeDate || "").trim(),
        supplierDate: String(item.supplierDate || "").trim(),
        supplierNote: String(item.supplierNote || "").trim(),
        driverNotes: item.driverNotesEnabled
          ? String(item.driverNotes || "").trim()
          : "",
        easilyDamaged: Boolean(item.easilyDamaged),
        sequence: index + 1,
      }));
  }

  function groupOrderFlowItems(
    items: ReturnType<typeof normalizeOrderFlowItems>,
    getGroupKey: (item: ReturnType<typeof normalizeOrderFlowItems>[number]) => string,
  ) {
    const groups = new Map<
      string,
      {
        key: string;
        items: ReturnType<typeof normalizeOrderFlowItems>;
      }
    >();

    items.forEach((item) => {
      const key = getGroupKey(item);

      if (!groups.has(key)) {
        groups.set(key, { key, items: [] });
      }

      groups.get(key)?.items.push(item);
    });

    return Array.from(groups.values());
  }

  function stripUndefinedFields<T>(value: T): T {
    if (Array.isArray(value)) {
      return value.map((item) => stripUndefinedFields(item)) as T;
    }

    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter(([, fieldValue]) => fieldValue !== undefined)
          .map(([key, fieldValue]) => [key, stripUndefinedFields(fieldValue)]),
      ) as T;
    }

    return value;
  }

  async function handleProcessOrderFlow(
    orderPayload: Record<string, unknown>,
    onProgress?: (stage: string) => void,
  ) {
    onProgress?.("saving");
    const now = new Date().toISOString();
    const orderId = createId();
    const cleanItems = normalizeOrderFlowItems(
      orderPayload.items as Array<Record<string, unknown>>,
    );
    const deliveryTitle = String(orderPayload.deliveryTitle || "").trim();
    const customerName = String(orderPayload.customerName || "").trim();
    const businessName = String(orderPayload.businessName || "").trim();
    const jobNumber = String(orderPayload.jobNumber || "").trim();
    const customerId = String(orderPayload.customerId || "").trim();
    const customerContactId = String(
      orderPayload.customerContactId || "",
    ).trim();
    const customerContactLabel = String(
      orderPayload.customerContactLabel || "",
    ).trim();
    const customerContactEmail = String(
      orderPayload.customerContactEmail || "",
    ).trim();
    const customerPhoneNumber = String(
      orderPayload.phoneNumber || "",
    ).trim();
    const customerTextUpdatesEnabled =
      orderPayload.customerTextUpdatesEnabled === true;
    const orderKind = String(orderPayload.orderKind || "customer");
    const isReturnOrder = orderKind === "return";
    const isVendorReturnOrder = orderKind === "vendorReturn";
    const isReturnWorkflow = isReturnOrder || isVendorReturnOrder;
    const vendorReturnVendor = String(
      orderPayload.vendorReturnVendor || customerName || businessName || "",
    ).trim();
    const vendorReturnPoNumber = String(
      orderPayload.vendorReturnPoNumber || "",
    ).trim();
    const customerDisplayName = isVendorReturnOrder
      ? vendorReturnVendor || "Vendor return"
      : businessName || customerName || "New customer";
    let sourceOrderNumber = String(orderPayload.orderNumber || "").trim();
    const handoffType = String(orderPayload.orderMethod || "willCall");
    const isDeliveryOrder = handoffType === "delivery" || isReturnWorkflow;
    const returnDate = isReturnWorkflow
      ? String(orderPayload.returnDate || orderPayload.deliveryDate || "").trim()
      : "";
    const returnNotes = isReturnWorkflow
      ? String(orderPayload.returnNotes || orderPayload.deliveryNotes || "").trim()
      : "";
    const scheduledDeliveryDate = isReturnWorkflow
      ? returnDate
      : String(orderPayload.deliveryDate || "").trim();
    const savedDeliveryNotes = isReturnWorkflow
      ? returnNotes
      : String(orderPayload.deliveryNotes || "").trim();

    if (isReturnOrder) {
      const usedReturnNumbers = new Set(
        [...salesOrders, ...deliveries]
          .map((record) => String(record.orderNumber || "").trim().toUpperCase())
          .filter(Boolean),
      );
      const requestedReturnNumber = sourceOrderNumber.toUpperCase();

      if (!/^R\d{6}$/.test(requestedReturnNumber) || usedReturnNumbers.has(requestedReturnNumber)) {
        const randomValues = new Uint32Array(1);
        let generatedReturnNumber = "";

        for (let attempt = 0; attempt < 100; attempt += 1) {
          globalThis.crypto.getRandomValues(randomValues);
          const candidate = `R${String(randomValues[0] % 1_000_000).padStart(6, "0")}`;

          if (!usedReturnNumbers.has(candidate)) {
            generatedReturnNumber = candidate;
            break;
          }
        }

        if (!generatedReturnNumber) {
          throw new Error("Unable to reserve a unique return number. Please try again.");
        }

        sourceOrderNumber = generatedReturnNumber;
      } else {
        sourceOrderNumber = requestedReturnNumber;
      }
    } else if (!isVendorReturnOrder) {
      const sourceOrderKey = normalizeSearchNumber(sourceOrderNumber);
      const duplicateOrder = [...orderBuilds, ...salesOrders].find(
        (record) =>
          normalizeSearchNumber(
            record.orderNumber || record.sourceOrderNumber,
          ) === sourceOrderKey,
      );

      if (
        sourceOrderKey.length === 6 &&
        duplicateOrder &&
        orderPayload.allowDuplicateOrder !== true
      ) {
        throw new Error(
          `Order ${sourceOrderNumber} already exists. Review it before creating another order with the same number.`,
        );
      }
    }
    const sourceOrderKey = normalizeSearchNumber(sourceOrderNumber);
    const linkedSourceOrder = [...orderBuilds, ...salesOrders].find(
      (record) =>
        normalizeSearchNumber(
          record.orderNumber || record.sourceOrderNumber,
        ) === sourceOrderKey,
    );
    const linkedSourceOrderId = String(
      linkedSourceOrder?.orderId || linkedSourceOrder?.id || orderId,
    );
    const poNumbers = Array.from(
      new Set(
        [...cleanItems.map((item) => item.poNumber), vendorReturnPoNumber].filter(
          Boolean,
        ),
      ),
    );
    const creator = {
      id: currentUserCreator.id,
      name: currentUserCreator.name,
      email: currentUserCreator.email,
    };
    const orderedBy =
      String(orderPayload.orderedBy || creator.name).trim() || creator.name;

    const salesOrder: SalesOrder = {
      id: orderId,
      orderNumber: sourceOrderNumber,
      customerId,
      customerName,
      businessName,
      jobNumber,
      contactId: customerContactId,
      contactLabel: customerContactLabel,
      contactName: customerName,
      contactEmail: customerContactEmail,
      contactPhone: customerPhoneNumber,
      phone: customerPhoneNumber,
      customerTextUpdatesEnabled,
      accountNumber: String(orderPayload.accountNumber || "").trim(),
      orderKind,
      handoffType,
      deliveryAddress: String(orderPayload.deliveryAddress || "").trim(),
      deliveryDate: scheduledDeliveryDate,
      returnDate,
      returnNotes,
      deliveryTitle,
      hasHardware: !isReturnWorkflow && isDeliveryOrder && Boolean(orderPayload.hasHardware),
      needsTarp: !isReturnWorkflow && isDeliveryOrder && Boolean(orderPayload.needsTarp),
      unloadType: isDeliveryOrder
        ? String(orderPayload.unloadType || "Forklift")
        : "",
      deliveryNotes: isDeliveryOrder
        ? savedDeliveryNotes
        : "",
      phoneNumber: customerPhoneNumber,
      poNumbers,
      items: cleanItems,
      status: "processed",
      source: "new-order-flow",
      orderedBy,
      createdBy: creator,
      createdByName: creator.name,
      createdByEmail: creator.email,
      createdAt: now,
      updatedAt: now,
    };

    if (!isVendorReturnOrder) {
      await handleSaveSalesOrder(salesOrder);
    }

    const createdSouthRuns: SupplierRun[] = [];
    const createdTheirTruckPOs: TheirTruckPO[] = [];
    const createdPodPickups: Array<Record<string, unknown>> = [];
    let createdDelivery: Delivery | null = null;

    const southGroups = groupOrderFlowItems(
      cleanItems.filter((item) => item.path === "wePickup"),
      (item) => `${item.vendor || "Unknown vendor"}|${item.poNumber || createId()}`,
    );

    for (const group of southGroups) {
      const firstItem = group.items[0];
      const driverNotes = Array.from(
        new Set(group.items.map((item) => item.driverNotes).filter(Boolean)),
      ).join("\n");
      const supplierRun: SupplierRun = {
        id: createId(),
        poNumber: firstItem.poNumber,
        vendor: firstItem.vendor,
        scheduledDate:
          firstItem.routeDate || String(orderPayload.deliveryDate || ""),
        pickupDate:
          firstItem.routeDate || String(orderPayload.deliveryDate || ""),
        orderedBy,
        customerName: customerDisplayName,
        businessName,
        jobNumber,
        orderNumber: sourceOrderNumber,
        driver: "",
        supplierAddress: firstItem.supplierAddress,
        createdByName: creator.name,
        createdByEmail: creator.email,
        createdById: creator.id,
        vehicleId: "",
        vehicleTitle: "",
        vehicleBadge: "",
        dispatchStatus: "needsDispatch",
        status: "open",
        notes: driverNotes,
        sourceOrderId: orderId,
        sourceOrderNumber,
        stopWorkflowVersion: 2,
        items: group.items.map((item) => ({
          id: String(item.id || createId()),
          quantity: item.quantity,
          itemNumber: item.itemNumber,
          description: item.description,
          materialUse: "order",
          easilyDamaged: Boolean(item.easilyDamaged),
          orderNumber: sourceOrderNumber,
          customerName: customerDisplayName,
          pickedUp: false,
          pickedUpAt: null,
          pickupPhoto: null,
          pickupPhotos: [],
        })),
        createdAt: now,
        updatedAt: now,
      };

      await handleAddSupplierRun(supplierRun);
      createdSouthRuns.push(supplierRun);
    }

    if (isVendorReturnOrder) {
      const supplierRun: SupplierRun = {
        id: createId(),
        poNumber: vendorReturnPoNumber,
        vendor: vendorReturnVendor,
        scheduledDate: returnDate,
        pickupDate: returnDate,
        orderedBy,
        customerName: vendorReturnVendor || "Vendor return",
        businessName: vendorReturnVendor || "Vendor return",
        jobNumber,
        orderNumber: sourceOrderNumber,
        driver: "",
        supplierAddress: String(orderPayload.deliveryAddress || "").trim(),
        createdByName: creator.name,
        createdByEmail: creator.email,
        createdById: creator.id,
        vehicleId: "",
        vehicleTitle: "",
        vehicleBadge: "",
        dispatchStatus: "needsDispatch",
        status: "open",
        source: "vendor-return",
        runType: "vendorReturn",
        routeStopType: "vendorReturn",
        isVendorReturn: true,
        notes: returnNotes,
        sourceOrderId: linkedSourceOrderId,
        sourceOrderNumber,
        stopWorkflowVersion: 2,
        items: cleanItems.map((item) => ({
          id: String(item.id || createId()),
          quantity: item.quantity,
          itemNumber: item.itemNumber,
          description: item.description,
          materialUse: "return",
          returnNotes,
          easilyDamaged: Boolean(item.easilyDamaged),
          orderNumber: sourceOrderNumber,
          customerName: vendorReturnVendor || "Vendor return",
          pickedUp: false,
          pickedUpAt: null,
          pickupPhoto: null,
          pickupPhotos: [],
        })),
        createdAt: now,
        updatedAt: now,
      };

      await handleAddSupplierRun(supplierRun);
      createdSouthRuns.push(supplierRun);
    }

    const theirTruckGroups = groupOrderFlowItems(
      cleanItems.filter((item) => item.path === "supplierDelivery"),
      (item) => `${item.vendor || "Unknown vendor"}|${item.poNumber || createId()}`,
    );

    for (const group of theirTruckGroups) {
      const firstItem = group.items[0];
      const theirTruckPO: TheirTruckPO = {
        id: createId(),
        poNumber: firstItem.poNumber,
        deliveryDate:
          firstItem.supplierDate || String(orderPayload.deliveryDate || ""),
        vendor: firstItem.vendor,
        vendorAddress: firstItem.supplierAddress,
        customerName: customerDisplayName,
        businessName,
        jobNumber,
        orderNumber: sourceOrderNumber,
        isStock: false,
        status: "scheduled",
        createdByName: creator.name,
        createdByEmail: creator.email,
        createdById: creator.id,
        orderedBy,
        sourceOrderId: orderId,
        sourceOrderNumber,
        sentToDeliveryCalendarAt: now,
        supplierNote: firstItem.supplierNote,
        items: group.items.map((item) => ({
          id: String(item.id || createId()),
          quantity: item.quantity,
          itemNumber: item.itemNumber,
          description: item.description,
          materialUse: "order",
          orderNumber: sourceOrderNumber,
          customerName: customerDisplayName,
        })),
        createdAt: now,
        updatedAt: now,
      };

      await handleSaveTheirTruckPO(theirTruckPO);
      createdTheirTruckPOs.push(theirTruckPO);
    }

    const podGroups = groupOrderFlowItems(
      cleanItems.filter((item) => item.path === "pod"),
      (item) => `${item.vendor || "Unknown vendor"}|${item.poNumber || createId()}`,
    );

    for (const group of podGroups) {
      const firstItem = group.items[0];
      const podPickup = {
        id: createId(),
        poNumber: firstItem.poNumber,
        vendor: firstItem.vendor,
        vendorAddress: firstItem.supplierAddress,
        podDate: firstItem.supplierDate || String(orderPayload.deliveryDate || ""),
        customerName: customerDisplayName,
        businessName,
        jobNumber,
        orderNumber: sourceOrderNumber,
        status: "open",
        sourceOrderId: orderId,
        sourceOrderNumber,
        createdByName: creator.name,
        createdByEmail: creator.email,
        createdById: creator.id,
        items: group.items.map((item) => ({
          id: String(item.id || createId()),
          quantity: item.quantity,
          itemNumber: item.itemNumber,
          description: item.description,
          orderNumber: sourceOrderNumber,
          customerName: customerDisplayName,
        })),
        createdAt: now,
        updatedAt: now,
      };

      await handleSavePodPickup(podPickup);
      createdPodPickups.push(podPickup);
    }

    if (orderPayload.orderMethod === "delivery" || isReturnOrder) {
      const routeEta = orderPayload.routeEta as
        | { durationValue?: number; durationText?: string; distanceText?: string }
        | null
        | undefined;
      const routeEtaSeconds = Number(routeEta?.durationValue);
      const oneWayDriveMinutes = Number.isFinite(routeEtaSeconds) && routeEtaSeconds > 0
        ? Math.round(routeEtaSeconds / 60)
        : undefined;
      const delivery: Delivery = {
        id: createId(),
        orderNumber: sourceOrderNumber,
        customerId,
        deliveryTitle,
        customerName: customerDisplayName,
        businessName,
        jobNumber,
        address: String(orderPayload.deliveryAddress || "").trim(),
        contactId: customerContactId,
        contactLabel: customerContactLabel,
        contactName: customerName,
        contactEmail: customerContactEmail,
        contactPhone: customerPhoneNumber,
        phoneNumber: customerPhoneNumber,
        customerTextUpdatesEnabled,
        driver: "",
        drivers: [],
        dispatchAssignments: [],
        deliveryType: isReturnOrder
            ? "return"
            : "Standard",
        routeStopType: isReturnOrder
            ? "returnPickup"
            : "delivery",
        returnNumber: isReturnWorkflow ? sourceOrderNumber : "",
        returnDate,
        returnNotes,
        unloadType: String(orderPayload.unloadType || "Forklift"),
        hasHardware: isReturnWorkflow ? false : Boolean(orderPayload.hasHardware),
        needsTarp: isReturnWorkflow ? false : Boolean(orderPayload.needsTarp),
        hardwareChecked: false,
        deliveryLocationNotes: "",
        generalNotes: savedDeliveryNotes,
        deliveryNotes: savedDeliveryNotes,
        items: cleanItems.map((item) => ({
          id: String(item.id || createId()),
          quantity: item.quantity,
          itemNumber: item.itemNumber,
          description: item.description,
          vendor: item.vendor,
          poNumber: item.poNumber,
          fulfillmentPath: item.path,
          delivered: false,
        })),
        deliveryPhoto: null,
        deliveryPhotos: [],
        hardwarePhoto: null,
        hardwarePhotos: [],
        deliveredAt: "",
        dispatchStatus: "needsDispatch",
        deliveryScope: isReturnOrder
            ? "return"
            : "full",
        deliveryScopeNotes: "",
        deliveryDate: scheduledDeliveryDate,
        deliveryTimeSlot: "",
        deliveryOriginName: "Capital Lumber",
        deliveryOriginAddress: capitalLumberAddress,
        oneWayDriveMinutes,
        routeEta: routeEta || undefined,
        status: "open",
        sourceOrderId: linkedSourceOrderId,
        sourceOrderNumber,
        orderedBy,
        createdAt: now,
        updatedAt: now,
      };

      await handleAddDelivery(stripUndefinedFields(delivery));
      createdDelivery = delivery;
    }

    const orderBuild = {
      id: createId(),
      orderId,
      orderNumber: sourceOrderNumber,
      customerId,
      customerName,
      businessName,
      jobNumber,
      customerContactId,
      customerContactLabel,
      customerContactEmail,
      phoneNumber: customerPhoneNumber,
      customerTextUpdatesEnabled,
      handoffType: String(orderPayload.orderMethod || "willCall"),
      orderKind,
      deliveryDate: scheduledDeliveryDate,
      returnDate,
      returnNotes,
      deliveryTitle,
      status: "waiting",
      waitingItems: isReturnWorkflow
        ? cleanItems
        : cleanItems.filter((item) => item.path !== "inStock"),
      stockItems: isReturnWorkflow
        ? []
        : cleanItems.filter((item) => item.path === "inStock"),
      linkedSouthRunIds: createdSouthRuns.map((run) => run.id),
      linkedTheirTruckPOIds: createdTheirTruckPOs.map((po) => po.id),
      linkedPodPickupIds: createdPodPickups.map((podPickup) =>
        String(podPickup.id || ""),
      ),
      linkedDeliveryId: createdDelivery?.id || "",
      orderedBy,
      createdBy: creator,
      createdAt: now,
      updatedAt: now,
    };

    if (!isVendorReturnOrder) {
      await handleSaveOrderBuild(orderBuild);
    }
    let orderSummarySent = false;
    let orderSummaryUrl = "";
    let orderSummaryError = "";

    if (!isReturnWorkflow && customerTextUpdatesEnabled) {
      try {
        const orderSummaryResult = await createAndSendOrderSummary(
          orderId,
          onProgress,
        );
        orderSummarySent = true;
        orderSummaryUrl = String(orderSummaryResult?.summaryUrl || "");
      } catch (error) {
        console.error("Unable to create or text the customer order summary:", error);
        orderSummaryError = getFirebaseErrorMessage(error);
      }
    }

    setSyncError(
      orderSummaryError
        ? `Order ${sourceOrderNumber} was saved, but its customer summary text was not sent: ${orderSummaryError}`
        : "",
    );

    onProgress?.("finishing");

    return {
      orderId,
      orderNumber: sourceOrderNumber,
      southCount: createdSouthRuns.length,
      theirTruckCount: createdTheirTruckPOs.length,
      podCount: createdPodPickups.length,
      deliveryCreated: Boolean(createdDelivery),
      returnCreated: isReturnOrder,
      vendorReturnCreated: isVendorReturnOrder,
      buildCreated: !isVendorReturnOrder,
      orderSummarySent,
      orderSummaryUrl,
      orderSummaryError,
    };
  }

  async function handleProcessStockPO(stockPayload: Record<string, unknown>) {
    const now = new Date().toISOString();
    const poNumber = String(stockPayload.poNumber || "").trim();
    const vendor = String(stockPayload.vendor || "").trim();
    const scheduledDate = String(stockPayload.scheduledDate || "").trim();
    const notes = String(stockPayload.notes || "").trim();
    const vendorAddress = String(stockPayload.vendorAddress || "").trim();
    const fulfillmentMethod = String(
      stockPayload.fulfillmentMethod || "wePickup",
    );
    const orderedBy =
      String(stockPayload.orderedBy || currentUserCreator.name).trim() ||
      currentUserCreator.name;
    const rawItems = Array.isArray(stockPayload.items)
      ? stockPayload.items
      : [
          {
            quantity: stockPayload.quantity,
            description: stockPayload.description,
            easilyDamaged: stockPayload.easilyDamaged,
          },
        ];
    const stockItems = rawItems
      .map((item) => {
        const stockItem =
          item && typeof item === "object"
            ? (item as Record<string, unknown>)
            : {};

        return {
          id: createId(),
          quantity: String(stockItem.quantity || "").trim(),
          itemNumber: String(stockItem.itemNumber || "").trim(),
          description: String(stockItem.description || "").trim(),
          materialUse: "stock",
          easilyDamaged: Boolean(stockItem.easilyDamaged),
          orderNumber: "",
          customerName: "Capital Lumber Stock",
        };
      })
      .filter((item) => item.description);

    if (stockItems.length === 0) {
      throw new Error("Add at least one material item to this Stock PO.");
    }

    if (fulfillmentMethod === "wePickup") {
      const supplierRun: SupplierRun = {
        id: createId(),
        poNumber,
        vendor,
        scheduledDate,
        pickupDate: scheduledDate,
        orderedBy,
        customerName: "Capital Lumber Stock",
        orderNumber: "",
        driver: "",
        supplierAddress: vendorAddress,
        createdByName: currentUserCreator.name,
        createdByEmail: currentUserCreator.email,
        createdById: currentUserCreator.id,
        vehicleId: "",
        vehicleTitle: "",
        vehicleBadge: "",
        dispatchStatus: "needsDispatch",
        status: "open",
        source: "stock-order",
        stopWorkflowVersion: 2,
        items: stockItems.map((stockItem) => ({
          ...stockItem,
          pickedUp: false,
          pickedUpAt: null,
          pickupPhoto: null,
          pickupPhotos: [],
        })),
        notes,
        createdAt: now,
        updatedAt: now,
      };

      await handleAddSupplierRun(supplierRun);
      return { destination: "South", poNumber, itemCount: stockItems.length };
    }

    const theirTruckPO: TheirTruckPO = {
      id: createId(),
      poNumber,
      deliveryDate: scheduledDate,
      vendor,
      vendorAddress,
      customerName: "Capital Lumber Stock",
      businessName: "Capital Lumber",
      orderNumber: "",
      isStock: true,
      status: "scheduled",
      source: "stock-order",
      createdByName: currentUserCreator.name,
      createdByEmail: currentUserCreator.email,
      createdById: currentUserCreator.id,
      orderedBy,
      supplierNote: notes,
      items: stockItems,
      createdAt: now,
      updatedAt: now,
    };

    await handleSaveTheirTruckPO(theirTruckPO);
    return {
      destination: "Their Truck",
      poNumber,
      itemCount: stockItems.length,
    };
  }

  async function handleAddCustomer(customer: Customer) {
    const updatedCustomers = await addCustomer(customer);

    setCustomers(updatedCustomers);
    setSyncError("");
  }

  async function handleUpdateCustomer(
    customerId: string,
    customerUpdates: Partial<Customer>,
  ) {
    const updatedCustomers = await updateCustomer(
      customerId,
      customerUpdates,
    );

    setCustomers(updatedCustomers);
    setSyncError("");
  }

  async function handleSaveCustomerStatement(
    customerStatement: CustomerStatement,
  ) {
    const updatedCustomerStatements =
      await saveCustomerStatement(customerStatement);

    setCustomerStatements(updatedCustomerStatements);
    setSyncError("");
  }

  async function handleUpdateDelivery(
    deliveryId: string,
    deliveryUpdates: Partial<Delivery>,
  ) {
    const updatedDeliveries = await updateDelivery(
      deliveryId,
      deliveryUpdates,
    );
    const updatedDelivery = updatedDeliveries.find(
      (delivery) => delivery.id === deliveryId,
    );

    setDeliveries((currentDeliveries) => {
      const deliveryExists = currentDeliveries.some(
        (delivery) => delivery.id === deliveryId,
      );

      if (!deliveryExists) {
        return updatedDelivery
          ? [...currentDeliveries, updatedDelivery]
          : currentDeliveries;
      }

      return currentDeliveries.map((delivery) =>
        delivery.id === deliveryId
          ? {
              ...delivery,
              ...deliveryUpdates,
              updatedAt:
                updatedDelivery?.updatedAt ||
                deliveryUpdates.updatedAt ||
                delivery.updatedAt,
            }
          : delivery,
      );
    });
    setSyncError("");
  }

  async function handleUpdateCompletedDeliveryTime(
    deliveryId: string,
    deliveredAt: string,
  ) {
    const delivery = deliveries.find(
      (currentDelivery) => currentDelivery.id === deliveryId,
    );
    const orderLabel = delivery?.orderNumber
      ? `the delivered date for order ${delivery.orderNumber}`
      : "this delivered date";

    if (!canEditRecord(orderLabel)) {
      return false;
    }

    await handleUpdateDelivery(deliveryId, {
      deliveredAt,
      deliveryOverrideAt: deliveredAt,
      deliveryTimeCorrectedAt: new Date().toISOString(),
    });

    return true;
  }

  async function handleRestorePastDelivery(deliveryId: string) {
    const delivery = deliveries.find(
      (currentDelivery) => currentDelivery.id === deliveryId,
    );

    if (!delivery) {
      return false;
    }

    const hasExistingAssignment =
      delivery.dispatchStatus === "assigned" ||
      Boolean(String(delivery.driver || "").trim()) ||
      (Array.isArray(delivery.dispatchAssignments) &&
        delivery.dispatchAssignments.some((assignment) =>
          Boolean(String(assignment?.driver || "").trim()),
        ));
    const reopenedAt = new Date().toISOString();

    await handleUpdateDelivery(deliveryId, {
      status: "open",
      delivered: false,
      deliveredAt: "",
      completedAt: null,
      deliveryCompletionSource: "",
      deliveryOverrideAt: "",
      deliveryTimeCorrectedAt: "",
      dispatchStatus: hasExistingAssignment ? "assigned" : "needsDispatch",
      hardwareChecked: false,
      items: Array.isArray(delivery.items)
        ? delivery.items.map((item) => ({
            ...item,
            delivered: false,
          }))
        : [],
      reopenedAt,
      reopenedFromDeliveredAt: String(delivery.deliveredAt || ""),
    });

    return true;
  }

  async function deleteDeliveryRecord(deliveryId: string) {
    const delivery = deliveries.find(
      (currentDelivery) => currentDelivery.id === deliveryId,
    );

    const deliveryOrderDocuments = Array.isArray(
      delivery?.deliveryOrderDocuments,
    )
      ? delivery.deliveryOrderDocuments.filter((document) => document?.path)
      : [];

    if (deliveryOrderDocuments.length > 0) {
      await Promise.all(
        deliveryOrderDocuments.map((document) =>
          deleteDeliveryOrderFile(document),
        ),
      );
    }

    const updatedDeliveries = await deleteDelivery(deliveryId);

    setDeliveries(updatedDeliveries);
    setEditingDeliveryId("");
    setSyncError("");
  }

  async function handleDeleteDelivery(deliveryId: string) {
    const delivery = deliveries.find(
      (currentDelivery) => currentDelivery.id === deliveryId,
    );
    const orderLabel =
      typeof delivery?.orderNumber === "string"
        ? `order ${delivery.orderNumber}`
        : "this delivery order";

    if (!canDeleteRecord(orderLabel)) {
      return;
    }

    await deleteDeliveryRecord(deliveryId);
  }

  async function handleDeletePastDelivery(deliveryId: string) {
    const delivery = deliveries.find(
      (currentDelivery) => currentDelivery.id === deliveryId,
    );
    const orderLabel =
      typeof delivery?.orderNumber === "string"
        ? `order ${delivery.orderNumber}`
        : "this past delivery";

    if (!canDeleteRecord(orderLabel, PAST_DELIVERY_DELETE_CODE)) {
      return;
    }

    await deleteDeliveryRecord(deliveryId);
  }

  function handleEditDelivery(deliveryId: string) {
    if (!canEditDeliveryDetails) {
      return;
    }

    setEditingDeliveryId(deliveryId);
    setCurrentPage("deliveries-add");
  }

  function handleEditOrderFromDelivery(delivery: Delivery) {
    if (!canReadOrderBuilds) {
      return;
    }

    try {
      sessionStorage.setItem(
        "dispatch-cl-edit-order-build",
        JSON.stringify({
          sourceOrderId: String(delivery.sourceOrderId || ""),
          orderNumber: String(
            delivery.sourceOrderNumber || delivery.orderNumber || "",
          ),
        }),
      );
    } catch {
      // Open Orders can still be reached if browser storage is unavailable.
    }

    setCurrentPage("order-builds");
  }

  function handleCancelEditDelivery() {
    setEditingDeliveryId("");
  }

  function navigateToPage(
    pageId: string,
    options: { navigationGroup?: string; expandTruckMap?: boolean } = {},
  ) {
    if (isSupplierPortalUser) {
      setIsNewAppShellActive(false);
      setNavigationGroupOverride("");
      setCurrentPage("supplier-chat");
      return;
    }

    if (pageId === "deliveries-add") {
      setEditingDeliveryId("");
    }

    if (pageId === "sales-leads") {
      setSelectedSalesLeadId("");
    }

    if (pageId === "new-home") {
      setIsNewAppShellActive(true);
    }

    setShouldOpenTruckMapExpanded(
      pageId === "dispatch-trucks" && Boolean(options.expandTruckMap),
    );
    setNavigationGroupOverride(options.navigationGroup || "");
    setCurrentPage(pageId);
  }

  function handleExitNewAppShell() {
    setIsNewAppShellActive(false);
    setCurrentPage("dashboard");
  }

  function handleTraceSearch(searchValue: string) {
    setTraceInitialSearch(searchValue);
    setCurrentPage("trace");
  }

  function handleDispatchDashboardSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextSearch = dispatchDashboardSearch.trim();

    if (nextSearch) {
      handleTraceSearch(nextSearch);
    }
  }

  function openReceivingCheckIn(poNumber = "") {
    setReceivingCheckInInitialPoNumber(poNumber.trim());
    setCurrentPage("check-in");
  }

  async function handleCopyReceivingQuickPO(poNumber: string) {
    const nextPONumber = poNumber.trim();

    if (!nextPONumber || nextPONumber === "No PO") {
      return;
    }

    await copyTextToClipboard(nextPONumber);
    setCopiedReceivingQuickPO(nextPONumber);
    window.setTimeout(() => {
      setCopiedReceivingQuickPO((currentPONumber) =>
        currentPONumber === nextPONumber ? "" : currentPONumber,
      );
    }, 1600);
  }

  function handleEditSouthPOFromCalendar(supplierRunId: string) {
    setCurrentPage("supplier-runs-calendar");

    try {
      sessionStorage.setItem("dispatch-cl-edit-south-po", supplierRunId);
    } catch {
      // Ignore storage failures; calendar navigation still works.
    }
  }

  async function handleSaveSupplierRunItemPickupPhoto(
    supplierRunId: string,
    itemId: string,
    pickupPhoto: unknown,
    options: { markPickedUp?: boolean } = {},
  ) {
    const supplierRun = supplierRuns.find(
      (currentSupplierRun) =>
        currentSupplierRun.id === supplierRunId,
    );

    if (!supplierRun || !Array.isArray(supplierRun.items)) {
      return;
    }

    const updatedItems = supplierRun.items.map((item) => {
      if (item.id !== itemId) {
        return item;
      }

      const existingPhotos = Array.isArray(item.pickupPhotos)
        ? item.pickupPhotos.filter(Boolean)
        : item.pickupPhoto
          ? [item.pickupPhoto]
          : [];
      const hasNewPickupPhoto = Boolean(
        pickupPhoto &&
          (typeof pickupPhoto !== "object" ||
            (pickupPhoto as { url?: unknown; dataUrl?: unknown })
              .url ||
            (pickupPhoto as { url?: unknown; dataUrl?: unknown })
              .dataUrl),
      );
      const shouldMarkPickedUp =
        options.markPickedUp && !item.pickedUp;

      return {
        ...item,
        ...(hasNewPickupPhoto
          ? {
              pickupPhoto,
              pickupPhotos: [...existingPhotos, pickupPhoto],
            }
          : {}),
        pickedUp: shouldMarkPickedUp ? true : item.pickedUp,
        pickedUpAt: shouldMarkPickedUp
          ? new Date().toISOString()
          : item.pickedUpAt,
      };
    });

    const allItemsPickedUp =
      updatedItems.length > 0 &&
      updatedItems.every(
        (item) =>
          item.pickedUp ||
          item.pickedUpAt ||
          (Array.isArray(item.pickupPhotos) &&
            item.pickupPhotos.some(Boolean)) ||
          Boolean(item.pickupPhoto),
      );
    const completedAt =
      allItemsPickedUp
        ? supplierRun.completedAt || new Date().toISOString()
        : null;
    const updatedAt = new Date().toISOString();

    if (options.markPickedUp) {
      await updateSupplierRunItems(
        supplierRunId,
        updatedItems,
        {
          status: allItemsPickedUp ? "complete" : "open",
          completedAt,
          stopWorkflowVersion: supplierRun.stopWorkflowVersion || 1,
          updatedAt,
        },
        supplierRuns,
      );
    } else {
      await updateSupplierRunItemPhotos(
        supplierRunId,
        updatedItems,
        supplierRuns,
      );
    }

    setSupplierRuns((currentSupplierRuns) =>
      currentSupplierRuns.map((currentSupplierRun) =>
        currentSupplierRun.id === supplierRunId
          ? {
              ...currentSupplierRun,
              items: updatedItems,
              updatedAt,
              ...(options.markPickedUp
                ? {
                    status: allItemsPickedUp ? "complete" : "open",
                    completedAt,
                    stopWorkflowVersion:
                      supplierRun.stopWorkflowVersion || 1,
                  }
                : {}),
            }
          : currentSupplierRun,
      ),
    );
    setSyncError("");
  }

  async function handleUpdateSupplierRunItemDescription(
    supplierRunId: string,
    itemId: string,
    description: string,
    internalReference?: string,
    quantity?: string,
    materialUse?: string,
    orderNumber?: string,
    customerName?: string,
    returnNotes?: string,
    easilyDamaged?: boolean,
  ) {
    const supplierRun = supplierRuns.find(
      (currentSupplierRun) =>
        currentSupplierRun.id === supplierRunId,
    );

    if (!supplierRun || !Array.isArray(supplierRun.items)) {
      return;
    }

    const updatedItems = supplierRun.items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            quantity:
              typeof quantity === "string" ? quantity : item.quantity,
            description,
            internalReference:
              typeof internalReference === "string"
                ? internalReference
                : item.internalReference,
            materialUse:
              typeof materialUse === "string"
                ? materialUse
                : item.materialUse,
            orderNumber:
              typeof orderNumber === "string"
                ? orderNumber
                : item.orderNumber,
            customerName:
              typeof customerName === "string"
                ? formatCustomerName(customerName)
                : item.customerName,
            returnNotes:
              typeof returnNotes === "string"
                ? returnNotes
                : item.returnNotes,
            easilyDamaged:
              typeof easilyDamaged === "boolean"
                ? easilyDamaged
                : item.easilyDamaged,
          }
        : item,
    );

    const updatedSupplierRuns =
      await updateSupplierRunItems(
        supplierRunId,
        updatedItems,
        {},
        supplierRuns,
      );

    setSupplierRuns(updatedSupplierRuns);
    setSyncError("");
  }

  async function handleDeleteSupplierRun(supplierRunId: string) {
    const supplierRun = supplierRuns.find(
      (currentSupplierRun) =>
        currentSupplierRun.id === supplierRunId,
    );
    const poNumber =
      typeof supplierRun?.poNumber === "string"
        ? `PO ${supplierRun.poNumber}`
        : "this South PO";

    if (!canDeleteRecord(poNumber)) {
      return;
    }

    const updatedSupplierRuns =
      await deleteSupplierRun(supplierRunId, supplierRuns);

    setSupplierRuns(updatedSupplierRuns);
    setSyncError("");
  }

  function renderDashboardPage(forcedWorkView = "") {
    const dashboardAllowedPageIds = effectiveAllowedPageIds;
    const dashboardWorkView = forcedWorkView || effectiveWorkView;
    const isForcedWorkView = Boolean(forcedWorkView);

    if (!isForcedWorkView && dashboardWorkView === "dispatch-ops") {
      const dispatchQuickLookupQuery = dispatchDashboardSearch.trim();
      const dispatchQuickLookupText = normalizeSearchText(
        dispatchQuickLookupQuery,
      );
      const dispatchQuickLookupNumber = normalizeSearchNumber(
        dispatchQuickLookupQuery,
      );
      const dispatchFulfillmentRecords = [...orderBuilds, ...deliveries];
      const dispatchQuickMatches = dispatchQuickLookupQuery
        ? [
            ...southLookupSupplierRuns.map((supplierRun) => {
              const items = Array.isArray(supplierRun.items)
                ? supplierRun.items
                : [];
              const orderNumbers = getLookupOrderNumbers(
                supplierRun as unknown as Record<string, unknown>,
                items as Record<string, unknown>[],
              );
              const receivingSummary = getPOReceivingSummary(
                checkIns,
                supplierRun.poNumber,
                items.length,
              );

              return {
                id: `dispatch-south-${supplierRun.id}`,
                source: "South",
                poNumber: supplierRun.poNumber || "No PO",
                vendor: supplierRun.vendor || "Vendor not entered",
                itemCount: items.length,
                items,
                orderNumbers,
                fulfillmentBadges: getOrderFulfillmentBadges(
                  orderNumbers,
                  dispatchFulfillmentRecords,
                ),
                receivingSummary,
                searchableText: normalizeSearchText(
                  [
                    supplierRun.poNumber,
                    supplierRun.vendor,
                    supplierRun.customerName,
                    supplierRun.driver,
                    ...orderNumbers,
                    ...items.map((item) => getLookupItemText(item)),
                  ].join(" "),
                ),
                searchableNumbers: normalizeSearchNumber(
                  [
                    supplierRun.poNumber,
                    ...orderNumbers,
                    ...items.map((item) => getLookupItemNumberText(item)),
                  ].join(" "),
                ),
              };
            }),
            ...theirTruckPOs.map((theirTruckPO) => {
              const items = Array.isArray(theirTruckPO.items)
                ? theirTruckPO.items
                : [];
              const orderNumbers = getLookupOrderNumbers(
                theirTruckPO as unknown as Record<string, unknown>,
                items as Record<string, unknown>[],
              );
              const receivingSummary = getPOReceivingSummary(
                checkIns,
                theirTruckPO.poNumber,
                items.length,
              );

              return {
                id: `dispatch-their-truck-${theirTruckPO.id}`,
                source: "Their Truck",
                poNumber: theirTruckPO.poNumber || "No PO",
                vendor: theirTruckPO.vendor || "Vendor not entered",
                itemCount: items.length,
                items,
                orderNumbers,
                fulfillmentBadges: getOrderFulfillmentBadges(
                  orderNumbers,
                  dispatchFulfillmentRecords,
                ),
                receivingSummary,
                searchableText: normalizeSearchText(
                  [
                    theirTruckPO.poNumber,
                    theirTruckPO.vendor,
                    theirTruckPO.customerName,
                    ...orderNumbers,
                    ...items.map((item) => getLookupItemText(item)),
                  ].join(" "),
                ),
                searchableNumbers: normalizeSearchNumber(
                  [
                    theirTruckPO.poNumber,
                    ...orderNumbers,
                    ...items.map((item) => getLookupItemNumberText(item)),
                  ].join(" "),
                ),
              };
            }),
          ]
            .filter(
              (match) =>
                (dispatchQuickLookupText &&
                  match.searchableText.includes(dispatchQuickLookupText)) ||
                (dispatchQuickLookupNumber &&
                  match.searchableNumbers.includes(dispatchQuickLookupNumber)),
            )
            .slice(0, 6)
        : [];

      return (
        <FeatureErrorBoundary
          fallback={
            <div className="mx-auto mt-8 max-w-6xl px-4 sm:px-6 lg:px-8">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-800">
                Dispatch Ops could not finish loading. Refresh the page and try
                again.
              </div>
            </div>
          }
        >
          <SectionHubPage
            eyebrow="Employee Dashboard"
            title="Dispatch Ops"
            description="Assign waiting work, monitor South pickups, and plan delivery routes from one place."
            icon={ClipboardCheck}
            stats={[]}
            actionsClassName="grid gap-4 lg:grid-cols-3"
            actions={[
            dashboardAllowedPageIds.includes("south-overview") || canReadSouth
              ? {
                  icon: Truck,
                  label: "South Route",
                  title: "Pickup Board",
                  description:
                    "View today’s stops, open pickup items, scheduled POs, and the South calendar.",
                  ctaLabel: "View Pickups",
                  solidIcon: true,
                  tone: "success",
                  variant: "default",
                  onClick: () => setCurrentPage("south-overview"),
                }
              : null,
            dashboardAllowedPageIds.includes("deliveries-route-planner")
              ? {
                  icon: Route,
                  label: "Delivery Planning",
                  title: "Route Planner",
                  description:
                    "Add delivery addresses, find the fastest stop order, and review the full route.",
                  ctaLabel: "Plan Route",
                  solidIcon: true,
                  tone: "dispatch",
                  variant: "default",
                  onClick: () => setCurrentPage("deliveries-route-planner"),
                }
              : null,
            dashboardAllowedPageIds.includes("receiving")
              ? {
                  icon: Package,
                  label: "Inbound Material",
                  title: "Receiving",
                  description:
                    "Check in incoming material, attach photos, and look up PO details.",
                  ctaLabel: "Open Receiving",
                  solidIcon: true,
                  tone: "receiving",
                  variant: "default",
                  onClick: () => setCurrentPage("receiving"),
                }
              : null,
            ]}
            topContent={
              <>
                <form
                  onSubmit={handleDispatchDashboardSearch}
                  className="mb-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
                >
                  <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                        Vendor and PO lookup
                      </p>
                      <h2 className="mt-1 text-xl font-black text-slate-950">
                        Find the complete PO chain
                      </h2>
                    </div>
                    <p className="text-sm font-semibold text-slate-500">
                      See South and Their Truck POs together with all pickup details.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <label className="relative flex-1">
                      <span className="sr-only">
                        Search by PO, vendor, customer, item, or order
                      </span>
                      <Search
                        aria-hidden="true"
                        className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                        strokeWidth={2.5}
                      />
                      <input
                        type="search"
                        value={dispatchDashboardSearch}
                        onChange={(event) =>
                          setDispatchDashboardSearch(event.target.value)
                        }
                        placeholder="Search PO, vendor, customer, item, or order..."
                        className="min-h-[52px] w-full rounded-2xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-base font-bold text-slate-950 outline-none transition placeholder:font-semibold placeholder:text-slate-400 focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={!dispatchDashboardSearch.trim()}
                      className="inline-flex min-h-[52px] items-center justify-center rounded-2xl bg-slate-950 px-6 text-sm font-black text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      Search POs
                    </button>
                  </div>

                  {dispatchQuickLookupQuery ? (
                    <div className="mt-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-400">
                          Quick PO matches
                        </p>
                        <p className="text-xs font-bold text-slate-400">
                          {dispatchQuickMatches.length} shown
                        </p>
                      </div>
                      {dispatchQuickMatches.length > 0 ? (
                        <div className="grid gap-2 lg:grid-cols-2">
                          {dispatchQuickMatches.map((match) => (
                            <button
                              key={match.id}
                              type="button"
                              onClick={() =>
                                handleTraceSearch(String(match.poNumber))
                              }
                              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left transition hover:border-blue-200 hover:bg-white"
                            >
                              <span
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                                  match.source === "South"
                                    ? "bg-red-50 text-[#FC2C38]"
                                    : "bg-blue-50 text-blue-700"
                                }`}
                              >
                                PO
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className="group/po relative text-sm font-black text-slate-950"
                                    title={`Vendor: ${match.vendor || "Vendor not listed"}`}
                                  >
                                    PO {match.poNumber}
                                    <span className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-xl bg-slate-950 px-3 py-2 text-[11px] font-black text-white shadow-xl group-hover/po:block">
                                      {match.vendor || "Vendor not listed"}
                                    </span>
                                  </span>
                                  {match.orderNumbers.map((orderNumber) => (
                                    <span
                                      key={`${match.id}-order-${orderNumber}`}
                                      role="button"
                                      tabIndex={0}
                                      title={`View complete order ${orderNumber}`}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        setViewingDashboardOrderNumber(orderNumber);
                                      }}
                                      onKeyDown={(event) => {
                                        if (
                                          event.key === "Enter" ||
                                          event.key === " "
                                        ) {
                                          event.preventDefault();
                                          event.stopPropagation();
                                          setViewingDashboardOrderNumber(
                                            orderNumber,
                                          );
                                        }
                                      }}
                                      className="cursor-pointer rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.08em] text-violet-700 transition hover:border-violet-400 hover:bg-violet-100 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-violet-300"
                                    >
                                      Order {orderNumber}
                                    </span>
                                  ))}
                                  {match.fulfillmentBadges.map((fulfillment) => (
                                    <span
                                      key={`${match.id}-fulfillment-${fulfillment.orderNumber}-${fulfillment.key}`}
                                      className="contents"
                                    >
                                      <span
                                        title={`Order ${fulfillment.orderNumber}: ${fulfillment.label}`}
                                        className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.08em] ${getOrderFulfillmentBadgeClass(
                                          fulfillment.key,
                                        )}`}
                                      >
                                        {fulfillment.label}
                                      </span>
                                      {fulfillment.isDelivered ? (
                                        <span
                                          role="button"
                                          tabIndex={0}
                                          title={`View delivered order ${fulfillment.orderNumber}`}
                                          onMouseDown={(event) => event.preventDefault()}
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            setViewingDashboardDelivery(
                                              fulfillment.deliveryRecord,
                                            );
                                          }}
                                          onKeyDown={(event) => {
                                            if (event.key === "Enter" || event.key === " ") {
                                              event.preventDefault();
                                              event.stopPropagation();
                                              setViewingDashboardDelivery(
                                                fulfillment.deliveryRecord,
                                              );
                                            }
                                          }}
                                          className="cursor-pointer rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.08em] text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-300"
                                        >
                                          Delivered
                                          {fulfillment.deliveredDateLabel
                                            ? ` · ${fulfillment.deliveredDateLabel}`
                                            : ""}
                                        </span>
                                      ) : null}
                                    </span>
                                  ))}
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.08em] ${
                                      match.receivingSummary.key === "received"
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                        : match.receivingSummary.key === "partial"
                                          ? "border-orange-200 bg-orange-50 text-orange-700"
                                          : "border-amber-200 bg-amber-50 text-amber-800"
                                    }`}
                                  >
                                    {match.receivingSummary.label}
                                    {match.receivingSummary.receivedDateLabel
                                      ? ` · ${match.receivingSummary.receivedDateLabel}`
                                      : ""}
                                  </span>
                                  {match.receivingSummary.locationLabel ? (
                                    <span
                                      role="button"
                                      tabIndex={0}
                                      title={`View receiving photo for ${match.receivingSummary.locationLabel}`}
                                      onMouseDown={(event) => event.preventDefault()}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        setViewingReceivingQuickPhotos({
                                          poNumber: String(match.poNumber || ""),
                                          locationLabel: match.receivingSummary.locationLabel,
                                          photos: match.receivingSummary.receivingPhotos || [],
                                        });
                                      }}
                                      onKeyDown={(event) => {
                                        if (event.key === "Enter" || event.key === " ") {
                                          event.preventDefault();
                                          event.stopPropagation();
                                          setViewingReceivingQuickPhotos({
                                            poNumber: String(match.poNumber || ""),
                                            locationLabel: match.receivingSummary.locationLabel,
                                            photos: match.receivingSummary.receivingPhotos || [],
                                          });
                                        }
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.08em] text-blue-700 transition hover:border-blue-400 hover:bg-blue-100 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                                    >
                                      <MapPin
                                        aria-hidden="true"
                                        className="h-3 w-3"
                                      />
                                      {match.receivingSummary.locationLabel}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="mt-1 block truncate text-xs font-bold text-slate-500">
                                  {match.source} · {match.vendor} · {match.itemCount}{" "}
                                  {match.itemCount === 1 ? "item" : "items"}
                                </span>
                                {match.items.length > 0 ? (
                                  <span className="mt-1.5 flex flex-wrap gap-1">
                                    {match.items.slice(0, 2).map((item, itemIndex) => {
                                      const itemLabel = getLookupItemLabel(
                                        item as Record<string, unknown>,
                                      );

                                      return (
                                        <span
                                          key={`${match.id}-item-${itemIndex}`}
                                          className="max-w-full truncate rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700"
                                        >
                                          {itemLabel.quantity
                                            ? `Qty ${itemLabel.quantity} · `
                                            : ""}
                                          {itemLabel.description}
                                        </span>
                                      );
                                    })}
                                    {match.items.length > 2 ? (
                                      <span className="rounded-lg bg-slate-200 px-2 py-1 text-[10px] font-black text-slate-600">
                                        +{match.items.length - 2} more
                                      </span>
                                    ) : null}
                                  </span>
                                ) : null}
                              </span>
                              <ArrowRight
                                aria-hidden="true"
                                className="h-4 w-4 shrink-0 text-slate-400"
                                strokeWidth={2.7}
                              />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm font-bold text-slate-500">
                          No quick PO match yet. Use Search POs for the full PO chain.
                        </div>
                      )}
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                    <label
                      htmlFor="dispatch-vendor-quick-select"
                      className="flex shrink-0 items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-slate-600"
                    >
                      <Building2
                        aria-hidden="true"
                        className="h-4 w-4 text-[#FC2C38]"
                        strokeWidth={2.5}
                      />
                      Quick select vendor
                    </label>
                    <select
                      id="dispatch-vendor-quick-select"
                      defaultValue=""
                      onChange={(event) => {
                        const vendorName = event.target.value;

                        if (vendorName) {
                          handleTraceSearch(vendorName);
                        }
                      }}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-black text-slate-900 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                    >
                      <option value="">Choose a vendor to see all POs...</option>
                      {vendorOptions.map((vendorName) => (
                        <option key={vendorName} value={vendorName}>
                          {vendorName}
                        </option>
                      ))}
                    </select>
                    <span className="shrink-0 text-xs font-bold text-slate-400">
                      {activeVendors.length} vendors
                    </span>
                  </div>
                </form>

                <FeatureErrorBoundary
                  fallback={
                    <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-800">
                      The delivery lineup could not load. The Dispatch Ops links
                      below are still available.
                    </div>
                  }
                >
                  <DispatchOpsDeliveryOverview
                    deliveries={deliveries}
                    canAddDelivery={dashboardAllowedPageIds.includes(
                      "deliveries-add",
                    )}
                    canOpenDispatch={dashboardAllowedPageIds.includes(
                      "deliveries-dispatch",
                    )}
                    onPageChange={navigateToPage}
                  />
                </FeatureErrorBoundary>

                {viewingDashboardOrderNumber ? (
                  <OrderDetailsModal
                    orderNumber={viewingDashboardOrderNumber}
                    sources={{
                      orderBuilds,
                      supplierRuns: southLookupSupplierRuns,
                      theirTruckPOs,
                      deliveries,
                      checkIns,
                    }}
                    onDeleteOrder={handlePermanentlyDeleteOrder}
                    onSendPoToSouthDispatch={
                      canReadSouth
                        ? handleSendOrderPOToSouthDispatch
                        : undefined
                    }
                    onClose={() => setViewingDashboardOrderNumber("")}
                  />
                ) : null}
                {viewingDashboardDelivery ? (
                  <DeliveryDetailsModal
                    delivery={viewingDashboardDelivery}
                    onClose={() => setViewingDashboardDelivery(null)}
                  />
                ) : null}

              </>
            }
          />
        </FeatureErrorBoundary>
      );
    }

    if (!isForcedWorkView && dashboardWorkView === "main") {
      return (
        <FeatureErrorBoundary
          fallback={
            <div className="mx-auto mt-8 max-w-6xl px-4 sm:px-6 lg:px-8">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-800">
                The Main dashboard could not finish loading. Refresh the page
                and try again.
              </div>
            </div>
          }
        >
          <SalesConverterPage
            dashboardMode
            onPageChange={navigateToPage}
            onTraceSearch={handleTraceSearch}
            removedInventoryItemNumbers={inventorySettings.removedItemNumbers}
            onDeleteOrder={handlePermanentlyDeleteOrder}
            searchSources={{
              supplierRuns: southLookupSupplierRuns,
              theirTruckPOs,
              checkIns,
              deliveries:
                canReadDeliveries || canReadOrderLifecycle ? deliveries : [],
              orderBuilds,
              customers,
              vendors: activeVendors,
            }}
            onSendPoToSouthDispatch={
              canReadSouth ? handleSendOrderPOToSouthDispatch : undefined
            }
          />
        </FeatureErrorBoundary>
      );
    }

    if (
      !isForcedWorkView &&
      shouldShowDriverDashboard &&
      (canReadSouth || canReadDeliveries)
    ) {
      return (
        <DriverDashboardPage
          supplierRuns={driverDashboardSupplierRuns}
          deliveries={deliveries}
          users={users}
          employeeOptions={approvedEmployeeNames}
          driverName={driverName}
          isSuperAdmin={false}
          onPageChange={navigateToPage}
        />
      );
    }

    if (
      !isForcedWorkView &&
      (dashboardWorkView === "operations" ||
        effectiveUserRole === "superAdmin" ||
        effectiveUserRole === "admin")
    ) {
      return (
        <DashboardPage
          operations={adminDashboardOperations}
          onPageChange={navigateToPage}
          allowedPageIds={dashboardAllowedPageIds}
          checkIns={checkIns}
          supplierRuns={supplierRuns}
          theirTruckPOs={theirTruckPOs}
          deliveries={deliveries}
          onTraceSearch={handleTraceSearch}
        />
      );
    }

    if (dashboardWorkView === "receiving" && canReadReceiving) {
      const todayCheckIns = checkIns.filter((checkIn) => {
        const checkedAt =
          typeof checkIn.checkedInAt === "string"
            ? checkIn.checkedInAt
            : "";

        return checkedAt.slice(0, 10) === new Date().toISOString().slice(0, 10);
      });
      const todayDateKey = new Date().toISOString().slice(0, 10);
      const receivingDashboardSouthRuns = southLookupSupplierRuns;
      const todaySouthRuns = receivingDashboardSouthRuns.filter((supplierRun) => {
        const runDate =
          typeof supplierRun.scheduledDate === "string"
            ? supplierRun.scheduledDate
            : typeof supplierRun.pickupDate === "string"
              ? supplierRun.pickupDate
              : typeof supplierRun.createdAt === "string"
                ? supplierRun.createdAt.slice(0, 10)
                : "";

        return runDate === todayDateKey;
      });
      const completedSouthRuns = receivingDashboardSouthRuns.filter(
        (supplierRun) => supplierRun.status === "complete",
      );
      const openYardTasks = yardTasks.filter(
        (yardTask) => yardTask.status !== "complete",
      );
      const receivingQuickLookupQuery = receivingDashboardSearch.trim();
      const receivingQuickLookupText = normalizeSearchText(
        receivingQuickLookupQuery,
      );
      const receivingQuickLookupNumber = normalizeSearchNumber(
        receivingQuickLookupQuery,
      );
      const quickReceivingCheckIns =
        checkIns as unknown as Array<Record<string, unknown>>;
      const receivingQuickRawMatches = receivingQuickLookupQuery
        ? [
            ...orderBuilds.map((orderBuild) => {
              const waitingItems = Array.isArray(orderBuild.waitingItems)
                ? orderBuild.waitingItems.map(
                    (item) => item as Record<string, unknown>,
                  )
                : [];
              const stockItems = Array.isArray(orderBuild.stockItems)
                ? orderBuild.stockItems.map(
                    (item) => item as Record<string, unknown>,
                  )
                : [];
              const fallbackItems = Array.isArray(orderBuild.items)
                ? orderBuild.items.map(
                    (item) => item as Record<string, unknown>,
                  )
                : [];
              const items =
                waitingItems.length > 0 || stockItems.length > 0
                  ? [...waitingItems, ...stockItems]
                  : fallbackItems;
              const orderNumber = String(
                orderBuild.orderNumber || orderBuild.sourceOrderNumber || "",
              ).trim();
              const poNumbers = Array.from(
                new Set(
                  items
                    .map((item) => String(item.poNumber || "").trim())
                    .filter(Boolean),
                ),
              );
              const vendorNames = Array.from(
                new Set(
                  items
                    .map((item) => String(item.vendor || "").trim())
                    .filter(Boolean),
                ),
              );
              const customerName = String(
                orderBuild.businessName || orderBuild.customerName || "",
              ).trim();
              const recordText = [
                orderNumber,
                orderBuild.businessName,
                orderBuild.customerName,
                orderBuild.phoneNumber,
                ...poNumbers,
                ...vendorNames,
                ...items.map(getLookupItemText),
              ]
                .map((value) => normalizeSearchText(value))
                .filter(Boolean)
                .join(" ");
              const recordNumberText = [
                orderNumber,
                ...poNumbers,
                ...items.map(getLookupItemNumberText),
              ]
                .map((value) => normalizeSearchNumber(value))
                .filter(Boolean)
                .join(" ");
              const matchingItems = items.filter((item) => {
                const itemText = getLookupItemText(item);
                const itemNumberText = getLookupItemNumberText(item);

                return (
                  (receivingQuickLookupText &&
                    itemText.includes(receivingQuickLookupText)) ||
                  (receivingQuickLookupNumber &&
                    itemNumberText.includes(receivingQuickLookupNumber))
                );
              });

              return {
                id: `order-${String(orderBuild.id || orderNumber)}`,
                recordKind: "order",
                source: "Order",
                tone: "violet",
                orderNumber,
                poNumber: "",
                poNumbers,
                vendor: vendorNames.join(" · ") || "Capital Lumber order",
                date: formatQuickLookupDate(
                  orderBuild.deliveryDate || orderBuild.createdAt,
                ),
                customerName,
                orderNumbers: orderNumber ? [orderNumber] : [],
                receivingStatus: null,
                receivingSummary: {
                  receivedDateLabel: "",
                  locationLabel: "",
                },
                photos: poNumbers.flatMap((poNumber) =>
                  getQuickPOPhotosForPO(quickReceivingCheckIns, poNumber),
                ),
                items,
                matchingItems,
                recordText,
                recordNumberText,
              };
            }),
            ...receivingDashboardSouthRuns.map((supplierRun) => {
              const items = Array.isArray(supplierRun.items)
                ? supplierRun.items.map((item) => item as Record<string, unknown>)
                : [];
              const orderNumbers = getLookupOrderNumbers(
                supplierRun as unknown as Record<string, unknown>,
                items,
              );
              const receivingSummary = getPOReceivingSummary(
                checkIns,
                supplierRun.poNumber,
                items.length,
              );
              const recordText = [
                supplierRun.poNumber,
                supplierRun.vendor,
                supplierRun.customerName,
                ...orderNumbers,
                supplierRun.driver,
                supplierRun.orderedBy,
                supplierRun.createdByName,
                supplierRun.supplierAddress,
                ...items.map(getLookupItemText),
              ]
                .map((value) => normalizeSearchText(value))
                .filter(Boolean)
                .join(" ");
              const recordNumberText = [
                supplierRun.poNumber,
                ...orderNumbers,
                ...items.map(getLookupItemNumberText),
              ]
                .map((value) => normalizeSearchNumber(value))
                .filter(Boolean)
                .join(" ");
              const matchingItems = items.filter((item) => {
                const itemText = getLookupItemText(item);
                const itemNumberText = getLookupItemNumberText(item);

                return (
                  (receivingQuickLookupText &&
                    itemText.includes(receivingQuickLookupText)) ||
                  (receivingQuickLookupNumber &&
                    itemNumberText.includes(receivingQuickLookupNumber))
                );
              });

              return {
                id: `south-${supplierRun.id}`,
                recordKind: "po",
                source: "South",
                tone: "red",
                orderNumber: "",
                poNumber: supplierRun.poNumber || "No PO",
                poNumbers: supplierRun.poNumber ? [supplierRun.poNumber] : [],
                vendor: supplierRun.vendor || "Vendor not entered",
                date: formatQuickLookupDate(
                  supplierRun.scheduledDate ||
                    supplierRun.pickupDate ||
                    supplierRun.createdAt,
                ),
                customerName: supplierRun.customerName || "",
                orderNumbers,
                receivingStatus: getQuickReceivingStatusForPO(
                  quickReceivingCheckIns,
                  supplierRun.poNumber,
                  items.length,
                ),
                receivingSummary,
                photos: getQuickPOPhotosForPO(
                  quickReceivingCheckIns,
                  supplierRun.poNumber,
                ),
                items,
                matchingItems,
                recordText,
                recordNumberText,
              };
            }),
            ...theirTruckPOs.map((theirTruckPO) => {
              const items = Array.isArray(theirTruckPO.items)
                ? theirTruckPO.items.map((item) => item as Record<string, unknown>)
                : [];
              const orderNumbers = getLookupOrderNumbers(
                theirTruckPO as unknown as Record<string, unknown>,
                items,
              );
              const receivingSummary = getPOReceivingSummary(
                checkIns,
                theirTruckPO.poNumber,
                items.length,
              );
              const recordText = [
                theirTruckPO.poNumber,
                theirTruckPO.vendor,
                theirTruckPO.customerName,
                ...orderNumbers,
                ...items.map(getLookupItemText),
              ]
                .map((value) => normalizeSearchText(value))
                .filter(Boolean)
                .join(" ");
              const recordNumberText = [
                theirTruckPO.poNumber,
                ...orderNumbers,
                ...items.map(getLookupItemNumberText),
              ]
                .map((value) => normalizeSearchNumber(value))
                .filter(Boolean)
                .join(" ");
              const matchingItems = items.filter((item) => {
                const itemText = getLookupItemText(item);
                const itemNumberText = getLookupItemNumberText(item);

                return (
                  (receivingQuickLookupText &&
                    itemText.includes(receivingQuickLookupText)) ||
                  (receivingQuickLookupNumber &&
                    itemNumberText.includes(receivingQuickLookupNumber))
                );
              });

              return {
                id: `their-truck-${theirTruckPO.id}`,
                recordKind: "po",
                source: "Their Truck",
                tone: "blue",
                orderNumber: "",
                poNumber: theirTruckPO.poNumber || "No PO",
                poNumbers: theirTruckPO.poNumber ? [theirTruckPO.poNumber] : [],
                vendor: theirTruckPO.vendor || "Vendor not entered",
                date: formatQuickLookupDate(
                  theirTruckPO.deliveryDate || theirTruckPO.createdAt,
                ),
                customerName: theirTruckPO.customerName || "",
                orderNumbers,
                receivingStatus: getQuickReceivingStatusForPO(
                  quickReceivingCheckIns,
                  theirTruckPO.poNumber,
                  items.length,
                ),
                receivingSummary,
                photos: getQuickPOPhotosForPO(
                  quickReceivingCheckIns,
                  theirTruckPO.poNumber,
                ),
                items,
                matchingItems,
                recordText,
                recordNumberText,
              };
            }),
            ...checkIns.map((checkIn) => {
              const checkInPONumber = String(
                checkIn.poNumber ||
                  checkIn.sourceSupplierRunPoNumber ||
                  checkIn.sourceTheirTruckPONumber ||
                  "No PO",
              );
              const rawItems =
                Array.isArray(checkIn.materials)
                  ? checkIn.materials
                  : Array.isArray(checkIn.items)
                    ? checkIn.items
                    : [];
              const items = rawItems.map(
                (item) => item as Record<string, unknown>,
              );
              const orderNumbers = getLookupOrderNumbers(
                checkIn as unknown as Record<string, unknown>,
                items,
              );
              const receivingSummary = getPOReceivingSummary(
                checkIns,
                checkInPONumber,
                items.length,
              );
              const recordText = [
                checkInPONumber,
                checkIn.vendor,
                checkIn.customerName,
                ...orderNumbers,
                ...items.map(getLookupItemText),
              ]
                .map((value) => normalizeSearchText(value))
                .filter(Boolean)
                .join(" ");
              const recordNumberText = [
                checkInPONumber,
                ...orderNumbers,
                ...items.map(getLookupItemNumberText),
              ]
                .map((value) => normalizeSearchNumber(value))
                .filter(Boolean)
                .join(" ");
              const matchingItems = items.filter((item) => {
                const itemText = getLookupItemText(item);
                const itemNumberText = getLookupItemNumberText(item);

                return (
                  (receivingQuickLookupText &&
                    itemText.includes(receivingQuickLookupText)) ||
                  (receivingQuickLookupNumber &&
                    itemNumberText.includes(receivingQuickLookupNumber))
                );
              });

              return {
                id: `receiving-${checkIn.id}`,
                recordKind: "po",
                source: "Receiving",
                tone: "slate",
                orderNumber: "",
                poNumber: checkInPONumber,
                poNumbers:
                  checkInPONumber && checkInPONumber !== "No PO"
                    ? [checkInPONumber]
                    : [],
                vendor: String(checkIn.vendor || "Vendor not entered"),
                date: formatQuickLookupDate(
                  checkIn.checkedInAt || checkIn.createdAt,
                ),
                customerName: String(checkIn.customerName || ""),
                orderNumbers,
                receivingStatus: {
                  key: "received",
                  label: "Checked In",
                  className: QUICK_RECEIVING_STATUS_STAMPS.received,
                },
                receivingSummary,
                photos: getQuickPOPhotosForPO(
                  quickReceivingCheckIns,
                  checkIn.poNumber ||
                    checkIn.sourceSupplierRunPoNumber ||
                    checkIn.sourceTheirTruckPONumber,
                ),
                items,
                matchingItems,
                recordText,
                recordNumberText,
              };
            }),
          ]
            .filter((match) => {
              const textMatch =
                receivingQuickLookupText &&
                match.recordText.includes(receivingQuickLookupText);
              const numberMatch =
                receivingQuickLookupNumber &&
                match.recordNumberText.includes(receivingQuickLookupNumber);

              return textMatch || numberMatch;
            })
        : [];
      const exactReceivingOrderMatches = receivingQuickRawMatches.filter(
        (match) =>
          match.recordKind === "order" &&
          receivingQuickLookupNumber.length >= 6 &&
          normalizeSearchNumber(match.orderNumber) ===
            receivingQuickLookupNumber,
      );
      const receivingQuickCandidates =
        exactReceivingOrderMatches.length > 0
          ? exactReceivingOrderMatches
          : receivingQuickRawMatches;
      const seenReceivingQuickRecords = new Set<string>();
      const receivingQuickMatches = receivingQuickCandidates
        .filter((match) => {
          const recordKey =
            match.recordKind === "order"
              ? `order:${normalizeSearchNumber(match.orderNumber) || match.id}`
              : `po:${normalizeSearchNumber(match.poNumber) || match.id}`;

          if (seenReceivingQuickRecords.has(recordKey)) {
            return false;
          }

          seenReceivingQuickRecords.add(recordKey);
          return true;
        })
        .slice(0, 6);

      return (
        <SectionHubPage
          title="Receiving Dashboard"
          eyebrow="Receiving"
          description="Check in incoming material, see South POs, and look up stock details."
          icon={Package}
          primaryAction={
            dashboardAllowedPageIds.includes("check-in")
              ? {
                  label: "Check In Items",
                  icon: Plus,
                  onClick: () => openReceivingCheckIn(),
                }
              : null
          }
          stats={[
            {
              icon: ClipboardCheck,
              label: "Today",
              value: todayCheckIns.length,
              note: "Checked in",
            },
            {
              icon: Truck,
              label: "South",
              value: todaySouthRuns.length,
              note: "POs today",
            },
            {
              icon: ClipboardList,
              label: "Yard",
              value: openYardTasks.length,
              note: "Open tasks",
            },
          ]}
          statsClassName="hidden sm:grid"
          statsVariant="compact"
          actionsClassName="grid gap-4 xl:grid-cols-2"
          actions={[
            dashboardAllowedPageIds.includes("check-in")
              ? {
                  icon: ClipboardCheck,
                  label: "Receive",
                  title: "Check In Items",
                  description:
                    "Record where material landed and attach photos or notes.",
                  metric: "+",
                  metricLabel: "PO",
                  tone: "success",
                  variant: "live",
                  onClick: () => openReceivingCheckIn(),
                }
              : null,
            dashboardAllowedPageIds.includes("today")
              ? {
                  icon: PackageCheck,
                  label: "Received",
                  title: "View Checked In Items",
                  description:
                    "Review POs and materials that have already been checked in today.",
                  metric: todayCheckIns.length,
                  metricLabel: "Items",
                  tone: "success",
                  variant: "default",
                  onClick: () => setCurrentPage("today"),
                }
              : null,
            dashboardAllowedPageIds.includes("search")
              ? {
                  icon: History,
                  label: "History",
                  title: "Receiving History",
                  description:
                    "Search and review every checked-in PO by date, vendor, item, customer, or yard location.",
                  metric: checkIns.length,
                  metricLabel: "POs",
                  tone: "archive",
                  variant: "default",
                  onClick: () => setCurrentPage("search"),
                }
              : null,
            dashboardAllowedPageIds.includes("trace")
              ? {
                  icon: Search,
                  label: "Trace",
                  title: "Find PO Chain",
                  description:
                    "Follow a PO or order across South, Their Truck, receiving, and deliveries.",
                  metric: "→",
                  metricLabel: "Trace",
                  tone: "dispatch",
                  variant: "default",
                  onClick: () => setCurrentPage("trace"),
                }
              : null,
            dashboardAllowedPageIds.includes("supplier-runs-check") ||
            dashboardAllowedPageIds.includes("supplier-runs-calendar") ||
            dashboardAllowedPageIds.includes("south-calendar")
              ? {
                  icon: Truck,
                  label: "South Run",
                  title: "Today's South Run",
                  description:
                    "See all South POs expected back from the current route.",
                  metric: todaySouthRuns.length,
                  metricLabel: "POs",
                  tone: "marketing",
                  variant: "default",
                  onClick: () => setCurrentPage("supplier-runs-check"),
                }
              : null,
            dashboardAllowedPageIds.includes("supplier-runs-history")
              ? {
                  icon: History,
                  label: "Archive",
                  title: "South PO History",
                  description:
                    "Review completed South runs and the POs picked up on each route.",
                  metric: completedSouthRuns.length,
                  metricLabel: "Done",
                  tone: "archive",
                  variant: "quiet",
                  onClick: () => setCurrentPage("supplier-runs-history"),
                }
              : null,
            dashboardAllowedPageIds.includes("yard-tasks")
              ? {
                  icon: ClipboardList,
                  label: "Yard",
                  title: "Yard Tasks",
                  description:
                    "Keep loose yard work prioritized without a giant checklist.",
                  metric: openYardTasks.length,
                  metricLabel: "Open",
                  tone: "warning",
                  variant: "default",
                  onClick: () => setCurrentPage("yard-tasks"),
                }
              : null,
            dashboardAllowedPageIds.includes("stocking-handbook")
              ? {
                  icon: BookOpen,
                  label: "Stock Reference",
                  title: "Stocking Handbook",
                  description:
                    "Look up stocked items, lengths, and item numbers.",
                  metric: stockingHandbookItems.length,
                  metricLabel: "Items",
                  tone: "dispatch",
                  variant: "compact",
                  onClick: () => setCurrentPage("stocking-handbook"),
                }
              : null,
          ]}
        >
          {dashboardAllowedPageIds.includes("search") ? (
            <section
              className="mb-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                    Receiving lookup
                  </p>
                  <h2 className="mt-1 text-xl font-black text-slate-950">
                    Find a PO, order, or item
                  </h2>
                </div>
                <p className="text-sm font-semibold text-slate-500">
                  One result shows the full PO with its receiving status, location, and items.
                </p>
              </div>

              <div>
                <div className="relative flex-1">
                  <Search
                    aria-hidden="true"
                    className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                    strokeWidth={2.5}
                  />
                  <input
                    type="search"
                    value={receivingDashboardSearch}
                    onChange={(event) =>
                      setReceivingDashboardSearch(event.target.value)
                    }
                    placeholder="Search PO, order, item #, vendor, or customer..."
                    className="min-h-[52px] w-full rounded-2xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-base font-bold text-slate-950 outline-none transition placeholder:font-semibold placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
                  />
                </div>

              </div>

              <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                <label
                  htmlFor="receiving-vendor-quick-select"
                  className="flex shrink-0 items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-slate-600"
                >
                  <Building2
                    aria-hidden="true"
                    className="h-4 w-4 text-[#FC2C38]"
                    strokeWidth={2.5}
                  />
                  Quick select vendor
                </label>
                <select
                  id="receiving-vendor-quick-select"
                  defaultValue=""
                  onChange={(event) => {
                    const vendorName = event.target.value;

                    if (vendorName) {
                      handleTraceSearch(vendorName);
                    }
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-black text-slate-900 outline-none transition focus:border-[#FC2C38] focus:ring-4 focus:ring-red-100"
                >
                  <option value="">Choose a vendor to see all POs...</option>
                  {vendorOptions.map((vendorName) => (
                    <option key={vendorName} value={vendorName}>
                      {vendorName}
                    </option>
                  ))}
                </select>
                <span className="shrink-0 text-xs font-bold text-slate-400">
                  {activeVendors.length} vendors
                </span>
              </div>

              {receivingQuickLookupQuery ? (
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">
                      Quick matches
                    </p>
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                      {receivingQuickMatches.length} shown
                    </p>
                  </div>

                  {receivingQuickMatches.length > 0 ? (
                    <div className="grid gap-3">
                      {receivingQuickMatches.map((match) => {
                        const visibleItems =
                          match.matchingItems.length > 0
                            ? match.matchingItems
                            : match.items;
                        const hiddenItemCount = Math.max(
                          match.items.length - visibleItems.slice(0, 3).length,
                          0,
                        );
                        const isSouth = match.tone === "red";
                        const isTheirTruck = match.tone === "blue";
                        const isOrder = match.recordKind === "order";
                        const linkedOrderNumber = String(
                          isOrder
                            ? match.orderNumber
                            : match.orderNumbers[0] || "",
                        ).trim();
                        const isCopied =
                          copiedReceivingQuickPO === String(match.poNumber);
                        const matchPhotos = Array.isArray(match.photos)
                          ? match.photos
                          : [];
                        const receivingSummary = match.receivingSummary;
                        const isFullyReceived =
                          match.receivingStatus?.key === "received";

                        return (
                          <article
                            key={match.id}
                            className={`rounded-3xl border bg-white p-4 shadow-sm ${
                              isSouth
                                ? "border-red-100"
                                : isTheirTruck
                                  ? "border-blue-100"
                                  : isOrder
                                    ? "border-violet-100"
                                  : "border-slate-200"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] ${
                                      isSouth
                                        ? "bg-red-50 text-[#FC2C38]"
                                        : isTheirTruck
                                          ? "bg-blue-50 text-blue-700"
                                          : isOrder
                                            ? "bg-violet-50 text-violet-700"
                                          : "bg-slate-100 text-slate-600"
                                    }`}
                                  >
                                    {match.source}
                                  </span>
                                  {match.receivingStatus ? (
                                    <span
                                      className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] ${match.receivingStatus.className}`}
                                    >
                                      {match.receivingStatus.label}
                                    </span>
                                  ) : null}
                                  {match.date &&
                                  match.source !== "Receiving" &&
                                  !isOrder ? (
                                    <span className="text-xs font-black uppercase tracking-[0.12em] text-slate-400">
                                      Expected {match.date}
                                    </span>
                                  ) : null}
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                  {isOrder ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewingDashboardOrderNumber(
                                          String(match.orderNumber),
                                        )
                                      }
                                      className="text-left text-2xl font-black leading-none text-slate-950 transition hover:text-violet-700 sm:text-3xl"
                                    >
                                      Order {match.orderNumber}
                                    </button>
                                  ) : (
                                    <>
                                      <h3 className="text-2xl font-black leading-none text-slate-950 sm:text-3xl">
                                        PO {match.poNumber}
                                      </h3>
                                      <button
                                        type="button"
                                        disabled={!match.poNumber || match.poNumber === "No PO"}
                                        onClick={() => {
                                          void handleCopyReceivingQuickPO(
                                            String(match.poNumber),
                                          );
                                        }}
                                        className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border shadow-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                          isCopied
                                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                            : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                                        }`}
                                        aria-label={
                                          isCopied
                                            ? `Copied PO number ${match.poNumber}`
                                            : `Copy PO number ${match.poNumber}`
                                        }
                                        title={isCopied ? "Copied" : "Copy PO"}
                                      >
                                        {isCopied ? (
                                          <Check
                                            aria-hidden="true"
                                            className="h-4 w-4"
                                            strokeWidth={3}
                                          />
                                        ) : (
                                          <Copy
                                            aria-hidden="true"
                                            className="h-4 w-4"
                                            strokeWidth={2.5}
                                          />
                                        )}
                                      </button>
                                      {isCopied ? (
                                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-emerald-700">
                                          Copied
                                        </span>
                                      ) : null}
                                    </>
                                  )}
                                  {matchPhotos.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewingReceivingQuickPhotos({
                                          poNumber: String(match.poNumber),
                                          photos: matchPhotos,
                                        })
                                      }
                                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-slate-600 shadow-sm transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
                                      aria-label={`View ${matchPhotos.length} photos for PO ${match.poNumber}`}
                                      title={`View ${matchPhotos.length} photos`}
                                    >
                                      <Images
                                        aria-hidden="true"
                                        className="h-4 w-4"
                                        strokeWidth={2.5}
                                      />
                                      <span className="text-xs font-black">
                                        {matchPhotos.length}
                                      </span>
                                    </button>
                                  ) : null}
                                </div>
                                <p className="mt-1 truncate text-sm font-black text-slate-600">
                                  {match.vendor}
                                </p>
                              </div>

                              <span className="shrink-0 rounded-2xl bg-slate-100 px-3 py-2 text-sm font-black text-slate-700">
                                {match.items.length}{" "}
                                {match.items.length === 1 ? "item" : "items"}
                              </span>
                            </div>

                            {receivingSummary.receivedDateLabel ||
                            receivingSummary.locationLabel ? (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {receivingSummary.receivedDateLabel ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-black uppercase tracking-[0.08em] text-emerald-700">
                                    <CalendarDays
                                      aria-hidden="true"
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2.5}
                                    />
                                    Received {receivingSummary.receivedDateLabel}
                                  </span>
                                ) : null}
                                {receivingSummary.locationLabel ? (
                                  <button
                                    type="button"
                                    disabled={matchPhotos.length === 0}
                                    onClick={() => {
                                      if (matchPhotos.length > 0) {
                                        setViewingReceivingQuickPhotos({
                                          poNumber: String(match.poNumber),
                                          locationLabel:
                                            receivingSummary.locationLabel,
                                          photos: matchPhotos,
                                        });
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-[0.08em] text-blue-700 ${
                                      matchPhotos.length > 0
                                        ? "transition hover:border-blue-300 hover:bg-blue-100"
                                        : "cursor-default"
                                    }`}
                                    title={
                                      matchPhotos.length > 0
                                        ? "View receiving location photos"
                                        : undefined
                                    }
                                  >
                                    <MapPin
                                      aria-hidden="true"
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2.5}
                                    />
                                    {receivingSummary.locationLabel}
                                  </button>
                                ) : null}
                              </div>
                            ) : null}

                            {match.customerName || match.orderNumbers.length > 0 ? (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {match.customerName ? (
                                  <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-black uppercase tracking-[0.08em] text-orange-700">
                                    Customer:{" "}
                                    {formatCustomerName(
                                      String(match.customerName),
                                    )}
                                  </span>
                                ) : null}
                                {match.orderNumbers
                                  .filter(
                                    (orderNumber) =>
                                      !isOrder ||
                                      normalizeSearchNumber(orderNumber) !==
                                        normalizeSearchNumber(match.orderNumber),
                                  )
                                  .map((orderNumber) => (
                                  <button
                                    key={`${match.id}-order-${orderNumber}`}
                                    type="button"
                                    onClick={() =>
                                      setViewingDashboardOrderNumber(
                                        String(orderNumber),
                                      )
                                    }
                                    className="rounded-full bg-violet-50 px-3 py-1 text-xs font-black uppercase tracking-[0.08em] text-violet-700 transition hover:bg-violet-100"
                                  >
                                    Order {String(orderNumber)}
                                  </button>
                                  ))}
                                {isOrder
                                  ? match.poNumbers.map((poNumber) => (
                                      <span
                                        key={`${match.id}-po-${poNumber}`}
                                        className="rounded-full bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-[0.08em] text-blue-700"
                                      >
                                        PO {String(poNumber)}
                                      </span>
                                    ))
                                  : null}
                              </div>
                            ) : null}

                            <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-3">
                              {visibleItems.length > 0 ? (
                                <ul className="space-y-2">
                                  {visibleItems.slice(0, 3).map((item, index) => {
                                    const itemLabel = getLookupItemLabel(item);

                                    return (
                                      <li
                                        key={`${match.id}-item-${index}`}
                                        className="flex items-start justify-between gap-3 border-b border-slate-200/70 pb-2 last:border-0 last:pb-0"
                                      >
                                        <div className="min-w-0">
                                          <p className="text-sm font-black text-slate-950">
                                            {itemLabel.quantity
                                              ? `${itemLabel.quantity} `
                                              : ""}
                                            {itemLabel.description}
                                          </p>
                                          {itemLabel.itemNumber ? (
                                            <p className="mt-0.5 text-xs font-black uppercase tracking-[0.08em] text-blue-700">
                                              Item / SO #: {itemLabel.itemNumber}
                                            </p>
                                          ) : null}
                                          {isOrder && item.poNumber ? (
                                            <p className="mt-0.5 text-xs font-black uppercase tracking-[0.08em] text-slate-500">
                                              PO {String(item.poNumber)}
                                            </p>
                                          ) : null}
                                        </div>
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : (
                                <p className="text-sm font-bold text-slate-500">
                                  No item lines saved on this PO yet.
                                </p>
                              )}

                              {hiddenItemCount > 0 ? (
                                <p className="mt-2 text-sm font-black text-blue-700">
                                  + {hiddenItemCount} more{" "}
                                  {hiddenItemCount === 1 ? "item" : "items"}
                                </p>
                              ) : null}
                            </div>

                            <div className="mt-3 border-t border-slate-200 pt-3">
                              {isOrder && match.poNumbers.length > 0 ? (
                                <div>
                                  <p className="mb-2 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
                                    Choose a PO to receive
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    {match.poNumbers.map((poNumber) => {
                                      const expectedPOItemCount = match.items.filter(
                                        (item) =>
                                          normalizeSearchNumber(item.poNumber) ===
                                          normalizeSearchNumber(poNumber),
                                      ).length;
                                      const poReceivingStatus =
                                        getQuickReceivingStatusForPO(
                                          quickReceivingCheckIns,
                                          poNumber,
                                          expectedPOItemCount,
                                        );
                                      const isPOReceived =
                                        poReceivingStatus.key === "received";

                                      return (
                                        <button
                                          key={`${match.id}-receive-${poNumber}`}
                                          type="button"
                                          disabled={isPOReceived}
                                          onClick={() =>
                                            openReceivingCheckIn(String(poNumber))
                                          }
                                          className={`inline-flex min-h-[46px] flex-1 basis-[150px] items-center justify-center gap-2 rounded-2xl px-4 text-sm font-black shadow-sm transition focus:outline-none focus:ring-4 ${
                                            isPOReceived
                                              ? "cursor-default border border-slate-200 bg-slate-100 text-slate-500 focus:ring-slate-100"
                                              : poReceivingStatus.key === "partial"
                                                ? "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 focus:ring-amber-100"
                                                : "bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-100"
                                          }`}
                                        >
                                          <ClipboardCheck
                                            aria-hidden="true"
                                            className="h-4 w-4"
                                            strokeWidth={2.5}
                                          />
                                          {isPOReceived
                                            ? `Checked In · PO ${String(poNumber)}`
                                            : poReceivingStatus.key === "partial"
                                              ? `Continue PO ${String(poNumber)}`
                                              : `Receive PO ${String(poNumber)}`}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : !isOrder && match.poNumber !== "No PO" ? (
                                <button
                                  type="button"
                                  disabled={isFullyReceived}
                                  onClick={() =>
                                    openReceivingCheckIn(String(match.poNumber))
                                  }
                                  className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-black shadow-sm transition focus:outline-none focus:ring-4 sm:w-auto ${
                                    isFullyReceived
                                      ? "cursor-default border border-slate-200 bg-slate-100 text-slate-500 focus:ring-slate-100"
                                      : match.receivingStatus?.key === "partial"
                                        ? "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 focus:ring-amber-100"
                                        : "bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-100"
                                  }`}
                                >
                                  <ClipboardCheck
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                    strokeWidth={2.5}
                                  />
                                  {isFullyReceived
                                    ? "Items Checked In"
                                    : match.receivingStatus?.key === "partial"
                                      ? "Continue Check-In"
                                      : "Receive Items"}
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => {
                                  if (linkedOrderNumber) {
                                    setViewingDashboardOrderNumber(
                                      linkedOrderNumber,
                                    );
                                    return;
                                  }

                                  handleTraceSearch(String(match.poNumber));
                                }}
                                className={`inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-100 sm:w-auto ${
                                  isOrder && match.poNumbers.length > 0
                                    ? "mt-2"
                                    : !isOrder && match.poNumber !== "No PO"
                                      ? "mt-2 sm:ml-2 sm:mt-0"
                                      : ""
                                }`}
                              >
                                View Details
                                <ArrowRight
                                  aria-hidden="true"
                                  className="h-4 w-4"
                                  strokeWidth={2.5}
                                />
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm font-bold text-slate-500">
                      No matching order, PO, or item yet. Keep typing to refine
                      the receiving results.
                    </div>
                  )}
                </div>
              ) : null}

              {viewingReceivingQuickPhotos ? (
                <ReceivingLocationPhotosModal
                  {...viewingReceivingQuickPhotos}
                  locationLabel={
                    viewingReceivingQuickPhotos.locationLabel || "PO photos"
                  }
                  onClose={() => setViewingReceivingQuickPhotos(null)}
                />
              ) : null}
              {viewingDashboardOrderNumber ? (
                <OrderDetailsModal
                  orderNumber={viewingDashboardOrderNumber}
                  sources={{
                    orderBuilds,
                    supplierRuns: southLookupSupplierRuns,
                    theirTruckPOs,
                    deliveries,
                    checkIns,
                  }}
                  onDeleteOrder={handlePermanentlyDeleteOrder}
                  onSendPoToSouthDispatch={
                    canReadSouth
                      ? handleSendOrderPOToSouthDispatch
                      : undefined
                  }
                  onClose={() => setViewingDashboardOrderNumber("")}
                />
              ) : null}
            </section>
          ) : null}
        </SectionHubPage>
      );
    }

    if (dashboardWorkView === "south" && canReadSouth) {
      const needsDispatchRuns = visibleSupplierRuns.filter(
        (supplierRun) => isUnassignedSouthRun(supplierRun),
      );
      const scheduledOpenRuns = visibleSupplierRuns.filter(
        isOpenSupplierRun,
      );
      const openRuns = scheduledOpenRuns.filter(
        (supplierRun) =>
          isAssignedOpenSupplierRun(supplierRun) &&
          supplierRun.scheduledDate === getDateInputValue(),
      );
      const completeRuns = visibleSupplierRuns.filter(
        (supplierRun) => supplierRun.status === "complete",
      );

      return (
        <SectionHubPage
          title="South Dashboard"
          eyebrow="South"
          description="Dispatch and pickup work for South runs."
          icon={Truck}
          primaryAction={null}
          stats={[
            {
              icon: ShieldCheck,
              label: "Dispatch",
              value: needsDispatchRuns.length,
              note: "Waiting",
            },
            {
              icon: PackageCheck,
              label: "Open",
              value: openRuns.length,
              note: "POs to pick up",
            },
            {
              icon: History,
              label: "Complete",
              value: completeRuns.length,
              note: "South history",
            },
          ]}
          actions={[
            dashboardAllowedPageIds.includes("supplier-runs-dispatch")
              ? {
                  icon: ShieldCheck,
                  label: "Dispatch",
                  title: "Needs Dispatch",
                  description: "Assign driver and truck before pickup.",
                  metric: needsDispatchRuns.length,
                  metricLabel: "Waiting",
                  tone: "warning",
                  variant: "alert",
                  onClick: () => setCurrentPage("supplier-runs-dispatch"),
                }
              : null,
            dashboardAllowedPageIds.includes("supplier-runs-check")
              ? {
                  icon: PackageCheck,
                  label: "Driver Board",
                  title: "POs To Pick Up",
                  description: "Open supplier stops and item checkoffs.",
                  metric: openRuns.length,
                  metricLabel: "Open",
                  tone: "success",
                  variant: "live",
                  onClick: () => setCurrentPage("supplier-runs-check"),
                }
              : null,
            dashboardAllowedPageIds.includes("supplier-runs-calendar")
              ? {
                  icon: CalendarDays,
                  label: "Schedule",
                  title: "South Calendar",
                  description: "View scheduled South POs by route date.",
                  metric: scheduledOpenRuns.length,
                  metricLabel: "Scheduled",
                  tone: "dispatch",
                  variant: "default",
                  onClick: () => setCurrentPage("supplier-runs-calendar"),
                }
              : null,
            dashboardAllowedPageIds.includes("supplier-runs-history")
              ? {
                  icon: History,
                  label: "Archive",
                  title: "South History",
                  description: "Review completed South pickups.",
                  metric: completeRuns.length,
                  metricLabel: "Done",
                  tone: "archive",
                  variant: "quiet",
                  onClick: () => setCurrentPage("supplier-runs-history"),
                }
              : null,
          ]}
        />
      );
    }

    if (dashboardWorkView === "delivery" && canReadDeliveries) {
      return (
        <DeliveryDashboardPage
          deliveries={visibleDeliveries}
          allowedPageIds={dashboardAllowedPageIds}
          isDriverView={isDeliveryDriverScopedView}
          canEditDeliveries={canEditDeliveryDetails}
          onUpdateDelivery={handleUpdateDelivery}
          orderSources={{
            orderBuilds,
            supplierRuns,
            theirTruckPOs,
            deliveries,
            checkIns,
          }}
          onSendPoToSouthDispatch={
            canReadSouth ? handleSendOrderPOToSouthDispatch : undefined
          }
          onDeleteOrder={
            isDeliveryDriverScopedView
              ? undefined
              : handlePermanentlyDeleteOrder
          }
          onPageChange={navigateToPage}
        />
      );
    }

    if (dashboardWorkView === "sales" && canReadSales) {
      return (
        <SectionHubPage
          title="Sales Dashboard"
          eyebrow="Sales"
          description="Quick access to PO entry, PO lookup, pricing, and stock reference."
          icon={UsersRound}
          primaryAction={
            dashboardAllowedPageIds.includes("customers-add")
              ? {
                  label: "Add Customer",
                  icon: Plus,
                  onClick: () => setCurrentPage("customers-add"),
                }
              : null
          }
          stats={[]}
          actions={[
            dashboardAllowedPageIds.includes("sales-converter")
              ? {
                  icon: Calculator,
                  label: "Pricing",
                  title: "Pricing Converter",
                  description:
                    "Convert sheet goods, board footage, and target margins.",
                  metric: "$",
                  metricLabel: "Margin",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("sales-converter"),
                }
              : null,
            dashboardAllowedPageIds.includes("stocking-handbook")
              ? {
                  icon: BookOpen,
                  label: "Stock Reference",
                  title: "Stocking Handbook",
                  description:
                    "Look up stocked items, lengths, item numbers, and notes.",
                  metric: stockingHandbookItems.length,
                  metricLabel: "Items",
                  tone: "archive",
                  onClick: () => setCurrentPage("stocking-handbook"),
                }
              : null,
            dashboardAllowedPageIds.includes("trace")
              ? {
                  icon: Search,
                  label: "Lookup",
                  title: "PO Lookup",
                  description:
                    "Search PO and order history across South, receiving, and deliveries.",
                  metric: "PO",
                  metricLabel: "Lookup",
                  tone: "success",
                  onClick: () => setCurrentPage("trace"),
                }
              : null,
          ]}
        />
      );
    }

    return (
      <DashboardPage
        operations={adminDashboardOperations}
        onPageChange={navigateToPage}
        allowedPageIds={effectiveAllowedPageIds}
        checkIns={checkIns}
        supplierRuns={southLookupSupplierRuns}
        theirTruckPOs={theirTruckPOs}
        deliveries={canReadDeliveries ? deliveries : []}
        onTraceSearch={handleTraceSearch}
      />
    );
  }

  function renderCurrentPage() {
    if (isSupplierPortalUser) {
      return (
        <SupplierChatPage
          currentUserProfile={{
            ...userProfile,
            role: "supplier",
            workView: "supplier",
            employeeActive: false,
            driverName: "",
            permissions: ["supplier-chat"],
            id: currentUser?.uid || userProfile?.id || "",
            uid: currentUser?.uid || userProfile?.uid || "",
            email: currentUser?.email || userProfile?.email || "",
          }}
          users={users}
          vendors={activeVendors}
          onPageChange={navigateToPage}
        />
      );
    }

    if (
      PROTECTED_OFFICE_PAGE_IDS.has(currentPage) &&
      (canReadAdmin || canReadAccounting) &&
      !isProtectedOfficeUnlocked
    ) {
      const protectedAreaLabel = currentPage.startsWith("accounting") ||
        currentPage === "customer-payment-links"
        ? "Accounting"
        : "Admin";

      return (
        <AdminAccessGate
          areaLabel={protectedAreaLabel}
          onUnlock={() => setIsProtectedOfficeUnlocked(true)}
          onCancel={() => navigateToPage("dashboard")}
        />
      );
    }

    if (currentPage === "receiving" && canReadReceiving) {
      return renderDashboardPage("receiving");
    }

    if (currentPage === "yard-documents" && canReadYardDocuments) {
      return (
        <YardDocumentsPage
          onPageChange={navigateToPage}
          currentUser={currentUserCreator}
          users={users}
        />
      );
    }

    if (currentPage === "south" && canReadSouth) {
      if (isSouthDriverScopedView) {
        return (
          <SupplierRunsPage
            mode="check"
            supplierRuns={checkBoardSupplierRuns}
            vehicleOptions={southVehicleOptions}
            employeeOptions={approvedEmployeeNames}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            vendorRouteOrder={vendorRouteOptions}
            vendorDisplayNameMap={vendorDisplayNameMap}
            employeeAliasMap={employeeAliasMap}
            viewerRole={southViewerRole}
            canReorderRoute={canAssignSouthRoutes}
            canEditSupplierRuns={canManageAllSouthSupplierRuns}
            canReadAllRouteOrders={false}
            routeOrderDriverName={driverName}
            createdBy={currentUserCreator}
            onAddSupplierRun={handleAddSupplierRun}
            onUpdateSupplierRun={handleUpdateSupplierRun}
            onSaveSupplierRunItemPickupPhoto={
              handleSaveSupplierRunItemPickupPhoto
            }
            onUpdateSupplierRunItemDescription={
              handleUpdateSupplierRunItemDescription
            }
            onDeleteSupplierRun={handleDeleteSupplierRun}
            onPageChange={setCurrentPage}
            onRefreshPage={() => refreshAndRestorePage("south")}
          />
        );
      }

      return (
        <SouthHubPage
          supplierRuns={visibleSupplierRuns}
          theirTruckPOs={theirTruckPOs}
          allowedPageIds={effectiveAllowedPageIds}
          isDriverView={isSouthDriverScopedView}
          onPageChange={navigateToPage}
        />
      );
    }

    if (currentPage === "south-overview" && canReadSouth) {
      return (
        <SouthOverviewPage
          supplierRuns={visibleSupplierRuns}
          allowedPageIds={effectiveAllowedPageIds}
          onPageChange={navigateToPage}
        />
      );
    }

    if (currentPage === "their-truck-overview" && canReadSouth) {
      return (
        <TheirTruckOverviewPage
          theirTruckPOs={theirTruckPOs}
          allowedPageIds={effectiveAllowedPageIds}
          onPageChange={navigateToPage}
        />
      );
    }

    if (currentPage === "deliveries" && canReadDeliveries) {
      return (
        <DeliveryDashboardPage
          deliveries={visibleDeliveries}
          allowedPageIds={effectiveAllowedPageIds}
          isDriverView={isDeliveryDriverScopedView}
          canEditDeliveries={canEditDeliveryDetails}
          onUpdateDelivery={handleUpdateDelivery}
          orderSources={{
            orderBuilds,
            supplierRuns,
            theirTruckPOs,
            deliveries,
            checkIns,
          }}
          onSendPoToSouthDispatch={
            canReadSouth ? handleSendOrderPOToSouthDispatch : undefined
          }
          onDeleteOrder={
            isDeliveryDriverScopedView
              ? undefined
              : handlePermanentlyDeleteOrder
          }
          onPageChange={navigateToPage}
        />
      );
    }

    if (currentPage === "sales" && canReadSales) {
      return (
        <SectionHubPage
          title="Sales"
          description="Customer records, orders, and quick pricing tools."
          icon={UsersRound}
          primaryAction={
            effectiveAllowedPageIds.includes("sales-orders")
              ? {
                  label: "Add Order",
                  icon: Plus,
                  onClick: () => setCurrentPage("sales-orders"),
                }
              : null
          }
          stats={[
            {
              icon: ClipboardList,
              label: "Orders",
              value: salesOrders.length,
              note: "Linked sales orders",
            },
            {
              icon: UsersRound,
              label: "Customers",
              value: customers.length,
              note: "Saved accounts",
            },
            {
              icon: ClipboardCheck,
              label: "Open leads",
              value: salesLeads.filter(
                (lead) => !["won", "lost"].includes(String(lead.status || "")),
              ).length,
              note: "Active opportunities",
            },
            {
              icon: Calculator,
              label: "Converter",
              value:
                effectiveAllowedPageIds.includes("sales-converter") ? 1 : 0,
              note: "Pricing tool",
            },
          ]}
          actions={[
            effectiveAllowedPageIds.includes("customers-view")
              ? {
                  icon: Search,
                  label: "Customer Lookup",
                  title: "View Customers",
                  description: "Search customer records, account numbers, contacts, and addresses.",
                  metric: customers.length,
                  metricLabel: "Customers",
                  onClick: () => setCurrentPage("customers-view"),
                }
              : null,
            effectiveAllowedPageIds.includes("sales-orders")
              ? {
                  icon: ClipboardList,
                  label: "Orders",
                  title: "Add Orders",
                  description: "Create sales orders, attach customers, and link related PO numbers.",
                  metric: salesOrders.length,
                  metricLabel: "Orders",
                  tone: "marketing",
                  onClick: () => setCurrentPage("sales-orders"),
                }
              : null,
            effectiveAllowedPageIds.includes("sales-leads")
              ? {
                  icon: ClipboardCheck,
                  label: "Leads",
                  title: "Lead CRM",
                  description: "Track opportunities, ownership, transfers, and print/takeoff work.",
                  metric: salesLeads.length,
                  metricLabel: "Leads",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("sales-leads"),
                }
              : null,
            effectiveAllowedPageIds.includes("sales-tools") ||
            effectiveAllowedPageIds.includes("sales-converter")
              ? {
                  icon: Calculator,
                  label: "Pricing",
                  title: "Price Converter",
                  description: "Convert panels, boards, and item pricing with margin targets.",
                  metric: "$",
                  metricLabel: "Margin",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("sales-converter"),
                }
              : null,
          ].filter(Boolean)}
        />
      );
    }

    if (currentPage === "sales-tools" && canReadSales) {
      return (
        <SectionHubPage
          title="Sales Tools"
          description="Fast pricing tools for the sales counter."
          icon={Calculator}
          stats={[
            {
              icon: Calculator,
              label: "Converter",
              value: "$",
              note: "Margin targets",
            },
          ]}
          actions={[
            effectiveAllowedPageIds.includes("sales-converter")
              ? {
                  icon: Calculator,
                  label: "Pricing",
                  title: "Converter",
                  description: "Convert panels, boards, and item pricing with margin targets.",
                  metric: "$",
                  metricLabel: "Margin",
                  tone: "marketing",
                  onClick: () => setCurrentPage("sales-converter"),
                }
              : null,
          ].filter(Boolean)}
        />
      );
    }

    if (currentPage === "documents" && canReadDocuments) {
      return (
        <SectionHubPage
          title="Documents"
          description="Shared reference material for the yard, counter, and office."
          icon={BookOpen}
          stats={[
            {
              icon: BookOpen,
              label: "Handbook",
              value: stockingHandbookItems.length,
              note: "Stock items",
            },
            {
              icon: Database,
              label: "Inventory",
              value: INVENTORY_ITEM_COUNT,
              note: "Usage items",
            },
            {
              icon: Percent,
              logoSrc: "/brands/trex.png",
              logoAlt: "Trex",
              label: "Trex",
              value: TREX_COLLECTION_COUNT,
              note: "Collections",
            },
            {
              icon: Package,
              logoSrc: "/brands/timbertech.png",
              logoAlt: "TimberTech",
              label: "TimberTech",
              value: TIMBERTECH_COLLECTION_COUNT,
              note: "Collections",
            },
            {
              icon: Trees,
              logoSrc: "/brands/woodgrain.png",
              logoAlt: "Woodgrain",
              label: "Woodgrain",
              value: WOODGRAIN_CATEGORY_COUNT,
              note: "Categories",
            },
          ]}
          actions={[
            effectiveAllowedPageIds.includes("stocking-handbook")
              ? {
                  icon: BookOpen,
                  label: "Stock Reference",
                  title: "Stocking Handbook",
                  description:
                    "Search stocked items, lengths, item numbers, grades, unit sizes, and notes.",
                  metric: stockingHandbookItems.length,
                  metricLabel: "Items",
                  tone: "dispatch",
                  variant: "compact",
                  onClick: () => setCurrentPage("stocking-handbook"),
                }
              : null,
            effectiveAllowedPageIds.includes("inventory")
              ? {
                  icon: Database,
                  label: "Item Database",
                  title: "Inventory",
                  description:
                    "Search item numbers, descriptions, on-hand quantities, and current YTD usage.",
                  metric: INVENTORY_ITEM_COUNT,
                  metricLabel: "Items",
                  tone: "dispatch",
                  variant: "compact",
                  onClick: () => setCurrentPage("inventory"),
                }
              : null,
            effectiveAllowedPageIds.includes("trex-price-book")
              ? {
                  icon: Percent,
                  logoSrc: "/brands/trex.png",
                  logoAlt: "Trex",
                  label: "Price Book",
                  title: "Trex",
                  description:
                    "Search Job Pack pricing and see sell prices at 22.5%, 25%, and 30% margin.",
                  metric: TREX_COLLECTION_COUNT,
                  metricLabel: "Collections",
                  tone: "success",
                  variant: "compact",
                  onClick: () => setCurrentPage("trex-price-book"),
                }
              : null,
            effectiveAllowedPageIds.includes("timbertech-price-book")
              ? {
                  icon: Package,
                  logoSrc: "/brands/timbertech.png",
                  logoAlt: "TimberTech",
                  label: "Price Book",
                  title: "TimberTech",
                  description:
                    "Compare decking collections and see sell prices at 22.5%, 25%, and 30% margin.",
                  metric: TIMBERTECH_COLLECTION_COUNT,
                  metricLabel: "Collections",
                  tone: "receiving",
                  variant: "compact",
                  onClick: () => setCurrentPage("timbertech-price-book"),
                }
              : null,
            effectiveAllowedPageIds.includes("woodgrain-price-book")
              ? {
                  icon: Trees,
                  logoSrc: "/brands/woodgrain.png",
                  logoAlt: "Woodgrain",
                  label: "Price Book",
                  title: "Woodgrain",
                  description:
                    "Search the complete stocking catalog, Capital net pricing, and sell prices at 40%, 45%, and 55% margin.",
                  metric: WOODGRAIN_CATEGORY_COUNT,
                  metricLabel: "Categories",
                  tone: "marketing",
                  variant: "compact",
                  onClick: () => setCurrentPage("woodgrain-price-book"),
                }
              : null,
          ].filter(Boolean)}
        />
      );
    }

    if (currentPage === "accounting" && canReadAccounting) {
      const currentMonthPaymentLinkCount = customerPaymentLinks.filter(
        (paymentLink) =>
          paymentLink.month === new Date().toISOString().slice(0, 7),
      ).length;

      return (
        <SectionHubPage
          title="Accounting"
          description="Expenses, statements, and account collection tools."
          icon={DollarSign}
          stats={[
            {
              icon: UsersRound,
              label: "Customer Statements",
              value: customerStatements.length,
              note: "Saved balances",
            },
            {
              icon: MailCheck,
              label: "Payment Links",
              value: currentMonthPaymentLinkCount,
              note: "This month",
            },
          ]}
          actions={[
            canReadAccountingInventoryValue
              ? {
                  icon: Database,
                  label: "Inventory value",
                  title: "Inventory Valuation",
                  description:
                    "Review total on-hand inventory value and compare saved daily snapshots.",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("accounting-inventory-value"),
                }
              : null,
            canReadAccountingExpenses
              ? {
                  icon: ReceiptText,
                  label: "Expenses",
                  title: "Fixed Expenses",
                  description:
                    "Maintain recurring monthly costs and review the yearly projection.",
                  tone: "warning",
                  onClick: () => setCurrentPage("accounting-expenses"),
                }
              : null,
            canReadAccountingCustomers
              ? {
                  icon: UsersRound,
                  label: "Statements",
                  title: "Customer Statements",
                  description:
                    "View customers with statement balances and monthly history.",
                  metric: customerStatements.length,
                  metricLabel: "Balances",
                  tone: "schedule",
                  onClick: () => setCurrentPage("accounting-customers"),
                }
              : null,
            canReadCustomerPaymentLinks
              ? {
                  icon: MailCheck,
                  label: "A/R",
                  title: "Payment Links",
                  description:
                    "Build and check off monthly customer payment link reminders.",
                  metric: currentMonthPaymentLinkCount,
                  metricLabel: "This Month",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("customer-payment-links"),
                }
              : null,
          ].filter(Boolean)}
        />
      );
    }

    if (currentPage === "admin" && canReadAdmin) {
      const pendingUsers = users.filter((user) => user.status === "pending");
      const selectedPreviewUserId =
        selectedPreviewProfile?.uid ||
        selectedPreviewProfile?.id ||
        selectedPreviewProfile?.email ||
        "";

      return (
        <SectionHubPage
          title="Admin"
          description="Control user access, employee records, and office settings."
          icon={ShieldCheck}
          headerAccessory={
            isSuperAdmin && dashboardPreviewUsers.length > 0 ? (
              <label className="flex min-w-[250px] items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                  <UserRound aria-hidden="true" className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">
                    View App As
                  </span>
                  <select
                    aria-label="View app as user"
                    value={selectedPreviewUserId}
                    onChange={(event) => {
                      setPreviewUserId(event.target.value);
                      setCurrentPage("dashboard");
                    }}
                    className="mt-0.5 w-full bg-transparent text-sm font-black text-slate-900 outline-none"
                  >
                    {dashboardPreviewUsers.map((previewUser) => {
                      const nextPreviewUserId =
                        previewUser.uid ||
                        previewUser.id ||
                        previewUser.email ||
                        "";
                      const previewUserName =
                        previewUser.displayName || previewUser.email || "User";
                      const previewRole = previewUser.role || "pending";

                      return (
                        <option key={nextPreviewUserId} value={nextPreviewUserId}>
                          {previewUserName} ({previewRole})
                        </option>
                      );
                    })}
                  </select>
                </span>
              </label>
            ) : null
          }
          stats={[
            {
              icon: UsersRound,
              label: "Users",
              value: users.length,
              note: "Known sign-ins",
            },
            {
              icon: UserRound,
              label: "Employees",
              value: employeeRecords.filter(
                (record) => record.status !== "archived",
              ).length,
              note: "Active records",
            },
            {
              icon: ShieldCheck,
              label: "Pending",
              value: pendingUsers.length,
              note: "Need approval",
            },
            {
              icon: Mail,
              label: "Emails",
              value: emailList.length,
              note: "List entries",
            },
            {
              icon: Warehouse,
              label: "Vendors",
              value: activeVendors.length,
              note: "Suppliers",
            },
            ...(canReadSalesReport
              ? [
                  {
                    icon: DollarSign,
                    label: "Sales Pulse",
                    value:
                      currentSalesTotal > 0
                        ? `$${Math.round(currentSalesTotal).toLocaleString()}`
                        : "$0",
                    note: "This month",
                  },
                ]
              : []),
          ]}
          actions={[
            effectiveAllowedPageIds.includes("user-admin")
              ? {
                  icon: ShieldCheck,
                  label: "Access",
                  title: "User Access",
                  description: "Approve people, assign roles, and manage page access.",
                  metric: pendingUsers.length,
                  metricLabel: "Pending",
                  tone: pendingUsers.length > 0 ? "warning" : "dispatch",
                  onClick: () => setCurrentPage("user-admin"),
                }
              : null,
            effectiveAllowedPageIds.includes("employee-records")
              ? {
                  icon: UsersRound,
                  label: "People",
                  title: "Employees",
                  description:
                    "Track start dates, 90-day reviews, anniversaries, and departures.",
                  metric: employeeRecords.filter(
                    (record) => record.status !== "archived",
                  ).length,
                  metricLabel: "Active",
                  tone: "schedule",
                  onClick: () => setCurrentPage("employee-records"),
                }
              : null,
            effectiveAllowedPageIds.includes("email-list")
              ? {
                  icon: Mail,
                  label: "Marketing",
                  title: "Email List",
                  description: "Build groups, add email contacts, and export CSV lists.",
                  metric: emailList.length,
                  metricLabel: "Emails",
                  tone: "marketing",
                  onClick: () => setCurrentPage("email-list"),
                }
              : null,
            effectiveAllowedPageIds.includes("delivery-settings")
              ? {
                  icon: CalendarDays,
                  label: "Schedule",
                  title: "Delivery Settings",
                  description: "Adjust default unload times used by the delivery calendar.",
                  metric: "Min",
                  metricLabel: "Defaults",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("delivery-settings"),
                }
              : null,
            effectiveAllowedPageIds.includes("route-areas")
              ? {
                  icon: MapPin,
                  label: "Routing",
                  title: "Route Areas",
                  description:
                    "Draw named map zones and categorize delivery addresses for route planning.",
                  metric: "Map",
                  metricLabel: "Zones",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("route-areas"),
                }
              : null,
            effectiveAllowedPageIds.includes("twilio-settings")
              ? {
                  icon: MessageSquareText,
                  label: "Messaging",
                  title: "Twilio Messaging",
                  description:
                    "Manage customer text credentials, senders, and message templates.",
                  metric: "SMS",
                  metricLabel: "Setup",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("twilio-settings"),
                }
              : null,
            effectiveAllowedPageIds.includes("vendor-settings")
              ? {
                  icon: Warehouse,
                  label: "Suppliers",
                  title: "Vendor Settings",
                  description: "Edit supplier names, addresses, and South route order.",
                  metric: activeVendors.length,
                  metricLabel: "Active",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("vendor-settings"),
                }
              : null,
            canReadSalesReport
              ? {
                  icon: DollarSign,
                  label: "Reports",
                  title: "Sales Pulse",
                  description: "Monthly cash/card sales, charge sales, and top spenders.",
                  metric:
                    currentSalesTotal > 0
                      ? `$${Math.round(currentSalesTotal).toLocaleString()}`
                      : "$0",
                  metricLabel: "Month",
                  tone: "marketing",
                  onClick: () => setCurrentPage("sales-report"),
                }
              : null,
          ].filter(Boolean)}
        />
      );
    }

    if (currentPage === "fleet" && canReadFleet) {
      return (
        <SectionHubPage
          title="Fleet"
          description="Vehicle location, Bouncie connection, truck names, and map badges."
          icon={Truck}
          stats={[
            {
              icon: Truck,
              label: "Vehicles",
              value: vehicleSettings.length,
              note: "Saved settings",
            },
          ]}
          actions={[
            effectiveAllowedPageIds.includes("bouncie")
              ? {
                  icon: Truck,
                  label: "Bouncie",
                  title: "Vehicles",
                  description: "Connect Bouncie, name trucks, and manage map badges.",
                  metric: "GPS",
                  metricLabel: "Fleet",
                  tone: "fleet",
                  onClick: () => setCurrentPage("bouncie"),
                }
              : null,
          ].filter(Boolean)}
        />
      );
    }

    if (
      !effectiveAllowedPageIds.includes(currentPage) &&
      !(currentPage === "dispatch-trucks" && canReadDispatch)
    ) {
      return (
        <SectionHubPage
          title="Dashboard"
          description="That page is not available for this login. Choose a section below."
          icon={Package}
          stats={[]}
          actions={[
            effectiveAllowedPageIds.includes("dashboard")
              ? {
                  icon: Package,
                  label: "Home",
                  title: "Open Dashboard",
                  description: "Return to your main dashboard.",
                  metric: "",
                  metricLabel: "Open",
                  tone: "dispatch",
                  onClick: () => setCurrentPage("dashboard"),
                }
              : null,
          ].filter(Boolean)}
        />
      );
    }

    switch (currentPage) {
      case "dashboard":
        return renderDashboardPage();

      case "new-home":
        return isSuperAdmin ? (
          <NewHomePage onPageChange={navigateToPage} />
        ) : null;

      case "new-fulfillment":
        return isSuperAdmin ? (
          <SectionHubPage
            eyebrow="New Flow"
            title="Fulfillment"
            description="A lab view for everything coming into the yard: South pickups, supplier trucks, PODs, and receiving."
            icon={Truck}
            stats={[
              {
                icon: Truck,
                label: "South",
                value: visibleSupplierRuns.filter(
                  (supplierRun) => supplierRun.status !== "complete",
                ).length,
                note: "Open POs",
              },
              {
                icon: PackageCheck,
                label: "Their Truck",
                value: theirTruckPOs.length,
                note: "Inbound POs",
              },
              {
                icon: Warehouse,
                label: "Receiving",
                value: checkIns.length,
                note: "Checked in",
              },
            ]}
            actions={[
              {
                icon: Truck,
                label: "We Pick Up",
                title: "South",
                description:
                  "View current South pickup work and supplier stops.",
                metric: visibleSupplierRuns.length,
                metricLabel: "POs",
                tone: "dispatch",
                onClick: () => navigateToPage("south-overview"),
              },
              {
                icon: Package,
                label: "Supplier Delivery",
                title: "Their Truck",
                description:
                  "Track inbound supplier-delivered POs and calendars.",
                metric: theirTruckPOs.length,
                metricLabel: "Inbound",
                tone: "schedule",
                onClick: () => navigateToPage("their-truck-overview"),
              },
              {
                icon: ClipboardCheck,
                label: "Check In",
                title: "Receiving",
                description:
                  "Receive materials into the yard and attach locations/photos.",
                metric: checkIns.length,
                metricLabel: "Records",
                tone: "success",
                onClick: () => navigateToPage("receiving"),
              },
              {
                icon: PackageCheck,
                label: "Customer Pickup",
                title: "POD",
                description:
                  "Track supplier pickup orders handled by customers.",
                metric: podPickups.length,
                metricLabel: "PODs",
                tone: "warning",
                onClick: () => navigateToPage("pod-pickups"),
              },
            ]}
          />
        ) : null;

      case "new-build":
        return isSuperAdmin ? (
          <SectionHubPage
            eyebrow="New Flow"
            title="Build"
            description="A lab view for build work connected to orders, stocked items, and materials still waiting on POs."
            icon={Package}
            stats={[
              {
                icon: ClipboardList,
                label: "Order Builds",
                value: orderBuilds.length,
                note: "Tracked",
              },
            ]}
            actions={[
              {
                icon: ClipboardList,
                label: "Build Queue",
                title: "Order Builds",
                description:
                  "See what can be built now and what is waiting on POs.",
                metric: orderBuilds.length,
                metricLabel: "Builds",
                tone: "warning",
                onClick: () => navigateToPage("order-builds"),
              },
            ]}
          />
        ) : null;

      case "order-builds":
        return effectiveAllowedPageIds.includes("order-builds") ? (
          <OrderBuildsPage
            builds={orderBuilds}
            customers={customers}
            salesOrders={salesOrders}
            deliveries={deliveries}
            podPickups={podPickups}
            supplierRuns={supplierRuns}
            theirTruckPOs={theirTruckPOs}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            onArchiveOrder={handleArchiveOrderBuild}
            onCompleteOrder={handleCompleteOrderBuild}
            onDeleteOrder={handleDeleteOrderBuild}
            onUpdateOrder={handleUpdateOpenOrder}
            onConvertToDelivery={handleConvertWillCallToDelivery}
            onPageChange={navigateToPage}
          />
        ) : null;

      case "driver-dashboard":
        return (
          <DriverDashboardPage
            supplierRuns={driverDashboardSupplierRuns}
            deliveries={visibleDeliveries}
            users={users}
            employeeOptions={approvedEmployeeNames}
            driverName={driverName}
            isSuperAdmin={isSuperAdmin}
            onPageChange={navigateToPage}
          />
        );

      case "user-admin":
        return (
          <UserAdminPage
            users={users}
            vendors={activeVendors}
            currentUserProfile={userProfile}
            onUpdateUserProfile={handleUpdateUserProfile}
            onPageChange={navigateToPage}
          />
        );

      case "employee-records":
        return (
          <EmployeeRecordsPage
            records={employeeRecords}
            users={users}
            activitySources={{
              checkIns,
              deliveries,
              orderBuilds,
              podPickups,
              salesOrders,
              supplierRuns,
              theirTruckPOs,
              yardTasks,
            }}
            currentUser={currentUserCreator}
            onPageChange={navigateToPage}
          />
        );

      case "quote-requests":
        return (
          <UserAdminPage
            users={users}
            vendors={activeVendors}
            currentUserProfile={userProfile}
            onUpdateUserProfile={handleUpdateUserProfile}
            onPageChange={navigateToPage}
            quoteRequestsOnly
          />
        );

      case "supplier-chat":
        return (
          <SupplierChatPage
            currentUserProfile={{
              ...userProfile,
              id: currentUser?.uid || userProfile?.id || "",
              uid: currentUser?.uid || userProfile?.uid || "",
              email: currentUser?.email || userProfile?.email || "",
            }}
            users={users}
            vendors={activeVendors}
            onPageChange={navigateToPage}
          />
        );

      case "email-list":
        return (
          <EmailListPage
            customers={customers}
            emailList={emailList}
            onAddEmailListEntry={handleAddEmailListEntry}
            onDeleteEmailListEntry={handleDeleteEmailListEntry}
            onPageChange={navigateToPage}
          />
        );

      case "delivery-settings":
        return (
          <DeliverySettingsPage
            deliverySettings={deliverySettings}
            onSaveDeliverySettings={handleSaveDeliverySettings}
            onPageChange={navigateToPage}
          />
        );

      case "route-areas":
        return <RouteAreasPage onPageChange={navigateToPage} />;

      case "twilio-settings":
        return (
          <TwilioSettingsPage
            deliveries={visibleDeliveries}
            onPageChange={navigateToPage}
          />
        );

      case "vendor-settings":
        return (
          <VendorSettingsPage
            vendorSettings={vendorSettings}
            onSaveVendorSettings={handleSaveVendorSettings}
            onPageChange={navigateToPage}
          />
        );

      case "order-flow":
        return effectiveAllowedPageIds.includes("order-flow") ? (
          <OrderFlowPage
            currentUser={currentUserCreator}
            employeeOptions={approvedEmployeeNames}
            customers={customers}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            removedInventoryItemNumbers={inventorySettings.removedItemNumbers}
            customInventoryItems={inventorySettings.customItems || []}
            calendarBlockOffs={deliverySettings.calendarBlockOffs || []}
            existingOrderSources={{
              salesOrders,
              orderBuilds,
              supplierRuns: southLookupSupplierRuns,
              theirTruckPOs,
              deliveries,
              checkIns,
            }}
            onSendPoToSouthDispatch={
              canReadSouth ? handleSendOrderPOToSouthDispatch : undefined
            }
            onProcessOrder={handleProcessOrderFlow}
            onPreviewOrderSummary={createOrderSummaryPreview}
            onProcessStockPO={handleProcessStockPO}
            onDeleteExistingOrder={handlePermanentlyDeleteOrder}
            onPageChange={navigateToPage}
          />
        ) : null;

      case "pod-pickups":
        return canReadSouth ? (
          <PodPickupsPage
            podPickups={podPickups}
            onCompletePodPickup={handleCompletePodPickup}
            onDeletePodPickup={
              isSuperAdmin ? handleDeletePodPickup : undefined
            }
            onPageChange={navigateToPage}
          />
        ) : null;

      case "bouncie":
        return <BounciePage onPageChange={setCurrentPage} />;

      case "yard-team-board":
        return canReadYardTeamBoard ? (
          <YardTeamBoardPage
            employeeNames={approvedEmployeeNames}
            deliveries={deliveries}
            supplierRuns={supplierRuns}
            checkIns={checkIns}
            yardTasks={yardTasks}
            orderBuilds={orderBuilds}
            employeeAliasMap={employeeAliasMap}
            currentUser={currentUserCreator}
            onPageChange={setCurrentPage}
            onSaveOrderBuild={handleSaveOrderBuild}
            onSaveTask={handleSaveYardTask}
          />
        ) : null;

      case "yard-tasks":
        return canReadYardTasks ? (
          <YardTasksPage
            yardTasks={yardTasks}
            currentUser={currentUserCreator}
            employeeOptions={approvedEmployeeNames}
            employeeAliasMap={employeeAliasMap}
            canManageTasks={canManageYardTasks}
            onSaveTask={handleSaveYardTask}
            onUpdateTask={handleUpdateYardTask}
            onDeleteTask={handleDeleteYardTask}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "yard-map":
        return canReadYardMap ? (
          <YardMapPage canManage={canManageYardTasks} />
        ) : null;

      case "dispatch":
        return canReadDispatch ? (
          <FeatureErrorBoundary
            fallback={
              <div className="mx-auto mt-8 max-w-6xl px-4 sm:px-6 lg:px-8">
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-800">
                  Dispatch could not finish loading. Refresh the page and try
                  again.
                </div>
              </div>
            }
          >
            <DispatchPage
              supplierRuns={supplierRuns}
              deliveries={deliveries}
              allowedPageIds={effectiveAllowedPageIds}
              currentUser={currentUserCreator}
              onPageChange={(pageId: string) =>
                navigateToPage(pageId, {
                  navigationGroup:
                    pageId === "deliveries-dispatch" ? "Dispatch" : "",
                })
              }
            />
          </FeatureErrorBoundary>
        ) : null;

      case "dispatch-trucks":
        return canReadDispatch ? (
          <DispatchTrucksPage
            deliveries={deliveries}
            initialMapExpanded={shouldOpenTruckMapExpanded}
            onInitialMapExpandedHandled={() =>
              setShouldOpenTruckMapExpanded(false)
            }
            onPageChange={navigateToPage}
          />
        ) : null;

      case "today":
        return (
          <TodayPage
            checkIns={checkIns}
            customers={customers}
            supplierRuns={southLookupSupplierRuns}
            theirTruckPOs={theirTruckPOs}
            onDeleteCheckIn={handleDeleteCheckIn}
            onUpdateAssignment={
              handleUpdateAssignment
            }
            onUpdateReceivingDetails={handleUpdateCheckInReceivingDetails}
            onPageChange={navigateToPage}
          />
        );

      case "search":
        return (
          <SearchPage
            checkIns={checkIns}
            supplierRuns={southLookupSupplierRuns}
            theirTruckPOs={theirTruckPOs}
            onDeleteCheckIn={handleDeleteCheckIn}
            onUpdateAssignment={
              handleUpdateAssignment
            }
            onUpdateReceivingDetails={handleUpdateCheckInReceivingDetails}
            onPageChange={setCurrentPage}
          />
        );

      case "trace":
        return (
          <TracePage
            checkIns={checkIns}
            supplierRuns={southLookupSupplierRuns}
            theirTruckPOs={theirTruckPOs}
            vendors={activeVendors}
            deliveries={
              canReadDeliveries || canReadOrderLifecycle ? deliveries : []
            }
            initialSearch={traceInitialSearch}
            onPageChange={navigateToPage}
          />
        );

      case "supplier-runs-add":
        return (
          <SupplierRunsPage
            mode="add"
            supplierRuns={supplierRuns}
            createdBy={currentUserCreator}
            vehicleOptions={southVehicleOptions}
            employeeOptions={approvedEmployeeNames}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            vendorRouteOrder={vendorRouteOptions}
            vendorDisplayNameMap={vendorDisplayNameMap}
            employeeAliasMap={employeeAliasMap}
            viewerRole={southViewerRole}
            canAssignRoute={false}
            onAddSupplierRun={handleAddSupplierRun}
            onUpdateSupplierRun={handleUpdateSupplierRun}
            onSaveSupplierRunItemPickupPhoto={
              handleSaveSupplierRunItemPickupPhoto
            }
            onUpdateSupplierRunItemDescription={
              handleUpdateSupplierRunItemDescription
            }
            onDeleteSupplierRun={handleDeleteSupplierRun}
            onPageChange={setCurrentPage}
            onRefreshPage={() => refreshAndRestorePage("supplier-runs-add")}
          />
        );

      case "supplier-runs-dispatch":
        return (
          <SupplierRunsPage
            mode="dispatch"
            supplierRuns={supplierRuns}
            vehicleOptions={southVehicleOptions}
            employeeOptions={approvedEmployeeNames}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            vendorRouteOrder={vendorRouteOptions}
            vendorDisplayNameMap={vendorDisplayNameMap}
            employeeAliasMap={employeeAliasMap}
            viewerRole={southViewerRole}
            canAssignRoute
            canReorderRoute={canAssignSouthRoutes}
            canEditSupplierRuns={canManageAllSouthSupplierRuns}
            createdBy={currentUserCreator}
            onAddSupplierRun={handleAddSupplierRun}
            onUpdateSupplierRun={handleUpdateSupplierRun}
            onSaveSupplierRunItemPickupPhoto={
              handleSaveSupplierRunItemPickupPhoto
            }
            onUpdateSupplierRunItemDescription={
              handleUpdateSupplierRunItemDescription
            }
            onDeleteSupplierRun={handleDeleteSupplierRun}
            onPageChange={setCurrentPage}
            onRefreshPage={() =>
              refreshAndRestorePage("supplier-runs-dispatch")
            }
          />
        );

      case "supplier-runs-check":
        return (
          <SupplierRunsPage
            mode="check"
            supplierRuns={checkBoardSupplierRuns}
            vehicleOptions={southVehicleOptions}
            employeeOptions={approvedEmployeeNames}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            vendorRouteOrder={vendorRouteOptions}
            vendorDisplayNameMap={vendorDisplayNameMap}
            employeeAliasMap={employeeAliasMap}
            viewerRole={southViewerRole}
            canAssignRoute={canAssignSouthRoutes}
            canReorderRoute={canAssignSouthRoutes}
            canEditSupplierRuns={canManageAllSouthSupplierRuns}
            createdBy={currentUserCreator}
            canReadAllRouteOrders={
              !isSouthDriverScopedView && canReadSouth
            }
            routeOrderDriverName={driverName}
            onAddSupplierRun={handleAddSupplierRun}
            onUpdateSupplierRun={handleUpdateSupplierRun}
            onSaveSupplierRunItemPickupPhoto={
              handleSaveSupplierRunItemPickupPhoto
            }
            onUpdateSupplierRunItemDescription={
              handleUpdateSupplierRunItemDescription
            }
            onDeleteSupplierRun={handleDeleteSupplierRun}
            onPageChange={setCurrentPage}
            onRefreshPage={() => refreshAndRestorePage("supplier-runs-check")}
          />
        );

      case "supplier-runs-calendar":
        return (
          <SupplierRunsPage
            mode="check"
            supplierRuns={checkBoardSupplierRuns}
            vehicleOptions={southVehicleOptions}
            employeeOptions={approvedEmployeeNames}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            vendorRouteOrder={vendorRouteOptions}
            vendorDisplayNameMap={vendorDisplayNameMap}
            employeeAliasMap={employeeAliasMap}
            viewerRole={southViewerRole}
            canAssignRoute={canAssignSouthRoutes}
            canReorderRoute={canAssignSouthRoutes}
            canEditSupplierRuns={canManageAllSouthSupplierRuns}
            createdBy={currentUserCreator}
            canReadAllRouteOrders={
              !isSouthDriverScopedView && canReadSouth
            }
            routeOrderDriverName={driverName}
            initialCheckViewMode="calendar"
            onAddSupplierRun={handleAddSupplierRun}
            onUpdateSupplierRun={handleUpdateSupplierRun}
            onSaveSupplierRunItemPickupPhoto={
              handleSaveSupplierRunItemPickupPhoto
            }
            onUpdateSupplierRunItemDescription={
              handleUpdateSupplierRunItemDescription
            }
            onDeleteSupplierRun={handleDeleteSupplierRun}
            onPageChange={setCurrentPage}
            onRefreshPage={() =>
              refreshAndRestorePage("supplier-runs-calendar")
            }
          />
        );

      case "supplier-runs-history":
        return (
          <SupplierRunsPage
            mode="history"
            supplierRuns={southAssignedLookupSupplierRuns}
            vehicleOptions={southVehicleOptions}
            employeeOptions={approvedEmployeeNames}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            vendorRouteOrder={vendorRouteOptions}
            vendorDisplayNameMap={vendorDisplayNameMap}
            employeeAliasMap={employeeAliasMap}
            viewerRole={southViewerRole}
            canEditSupplierRuns={canManageAllSouthSupplierRuns}
            createdBy={currentUserCreator}
            onAddSupplierRun={handleAddSupplierRun}
            onUpdateSupplierRun={handleUpdateSupplierRun}
            onSaveSupplierRunItemPickupPhoto={
              handleSaveSupplierRunItemPickupPhoto
            }
            onUpdateSupplierRunItemDescription={
              handleUpdateSupplierRunItemDescription
            }
            onDeleteSupplierRun={handleDeleteSupplierRun}
            onPageChange={setCurrentPage}
            onRefreshPage={() =>
              refreshAndRestorePage("supplier-runs-history")
            }
          />
        );

      case "their-truck-pos":
        return canReadSouth ? (
          <TheirTruckPOPage
            theirTruckPOs={theirTruckPOs}
            vendorOptions={vendorOptions}
            supplierAddressMap={supplierAddressMap}
            vendorDeliveryCadenceMap={vendorDeliveryCadenceMap}
            createdBy={currentUserCreator}
            employeeOptions={approvedEmployeeNames}
            onSaveTheirTruckPO={handleSaveTheirTruckPO}
            onDeleteTheirTruckPO={handleDeleteTheirTruckPO}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "their-truck-calendar":
        return canReadSouth ? (
          <POCalendarPage
            supplierRuns={[]}
            theirTruckPOs={theirTruckPOs}
            mode="theirTruck"
            onSaveTheirTruckPO={handleSaveTheirTruckPO}
            onDeleteTheirTruckPO={handleDeleteTheirTruckPO}
            onAuthorizeTheirTruckPOEdit={(theirTruckPO: TheirTruckPO) =>
              canEditRecord(`PO ${theirTruckPO.poNumber || "number"}`)
            }
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "their-truck-history":
        return canReadSouth ? (
          <TheirTruckHistoryPage
            theirTruckPOs={theirTruckPOs}
            onDeleteTheirTruckPO={handleDeleteTheirTruckPO}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "south-calendar":
        return canReadSouth ? (
          <POCalendarPage
            supplierRuns={visibleSupplierRuns}
            theirTruckPOs={[]}
            mode="south"
            onEditSouthPO={handleEditSouthPOFromCalendar}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "po-calendar":
        return canReadSouth ? (
          <POCalendarPage
            supplierRuns={visibleSupplierRuns}
            theirTruckPOs={theirTruckPOs}
            mode="all"
            onEditSouthPO={handleEditSouthPOFromCalendar}
            onSaveTheirTruckPO={handleSaveTheirTruckPO}
            onDeleteTheirTruckPO={handleDeleteTheirTruckPO}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "deliveries-add":
        return (
          <DeliveriesPage
            deliveries={deliveries}
            customers={customers}
            orders={salesOrders}
            deliverySettings={deliverySettings}
            deliveryOriginOptions={deliveryOriginOptions}
            canEditDeliveries={canEditDeliveryDetails}
            onAddDelivery={handleAddDelivery}
            onUpdateDelivery={handleUpdateDelivery}
            onDeleteDelivery={handleDeleteDelivery}
            editingDeliveryId={editingDeliveryId}
            onEditDelivery={handleEditDelivery}
            onCancelEditDelivery={handleCancelEditDelivery}
            onPageChange={navigateToPage}
          />
        );

      case "deliveries-queue":
        return (
          <DeliveryQueuePage
            deliveries={visibleDeliveries}
            onUpdateDelivery={handleUpdateDelivery}
            canEditDeliveries={canEditDeliveryDetails}
            employeeOptions={deliveryDriverOptions}
            onEditDelivery={handleEditDelivery}
            onDeleteDelivery={handleDeleteDelivery}
            onPageChange={navigateToPage}
            isDriverView={isDeliveryDriverScopedView}
          />
        );

      case "deliveries-queued-upcoming":
        return (
          <QueuedUpcomingDeliveriesPage
            deliveries={visibleDeliveries}
            orderBuilds={orderBuilds}
            supplierRuns={southLookupSupplierRuns}
            theirTruckPOs={theirTruckPOs}
            checkIns={checkIns}
            driverOptions={deliveryDriverOptions}
            vehicleOptions={southVehicleOptions}
            isDriverView={isDeliveryDriverScopedView}
            canEditDeliveries={canEditDeliverySchedule}
            isEditAccessUnlocked={isDeliveryScheduleAccessUnlocked}
            onRequestEditAccess={
              isDeliverySchedulePasswordExempt
                ? undefined
                : () => setIsDeliveryScheduleAccessOpen(true)
            }
            onLockEditAccess={
              isDeliverySchedulePasswordExempt
                ? undefined
                : () => setIsDeliveryScheduleEditUnlocked(false)
            }
            onUpdateDelivery={
              canEditDeliverySchedule ? handleUpdateDelivery : undefined
            }
            onDeleteOrder={
              isDeliveryDriverScopedView || !canEditDeliverySchedule
                ? undefined
                : handlePermanentlyDeleteOrder
            }
            onSendPoToSouthDispatch={
              canEditDeliverySchedule && canReadSouth
                ? handleSendOrderPOToSouthDispatch
                : undefined
            }
            onPageChange={navigateToPage}
          />
        );

      case "deliveries-route-planner":
        return (
          <DeliveryRoutePlannerPage
            onPageChange={navigateToPage}
            deliveries={deliveries}
            driverOptions={deliveryDriverOptions}
            currentDriverName={driverName}
            canShareRoute={canShareDeliveryRoutes}
            createdBy={currentUserCreator}
          />
        );

      case "deliveries-dispatch":
        return (
          <DeliveryDispatchPage
            deliveries={deliveries}
            vehicleOptions={southVehicleOptions}
            employeeOptions={deliveryDriverOptions}
            orderBuilds={orderBuilds}
            supplierRuns={southLookupSupplierRuns}
            theirTruckPOs={theirTruckPOs}
            checkIns={checkIns}
            deliveryOriginOptions={deliveryOriginOptions}
            canEditDeliveries={canEditDeliveryDetails}
            onUpdateDelivery={handleUpdateDelivery}
            onEditDelivery={handleEditDelivery}
            onDeleteOrder={handlePermanentlyDeleteOrder}
            onSendPoToSouthDispatch={
              canReadSouth ? handleSendOrderPOToSouthDispatch : undefined
            }
            onPageChange={navigateToPage}
          />
        );

      case "deliveries-calendar":
        return (
          <>
            <DeliveryCalendarPage
              deliveries={visibleDeliveries}
              orderBuilds={orderBuilds}
              supplierRuns={southLookupSupplierRuns}
              theirTruckPOs={theirTruckPOs}
              checkIns={checkIns}
              calendarBlockOffs={deliverySettings.calendarBlockOffs || []}
              vehicleOptions={southVehicleOptions}
              employeeOptions={deliveryDriverOptions}
              canEditDeliveries={canEditDeliverySchedule}
              isEditAccessUnlocked={isDeliveryScheduleAccessUnlocked}
              onRequestEditAccess={
                isDeliverySchedulePasswordExempt
                  ? undefined
                  : () => setIsDeliveryScheduleAccessOpen(true)
              }
              onLockEditAccess={
                isDeliverySchedulePasswordExempt
                  ? undefined
                  : () => setIsDeliveryScheduleEditUnlocked(false)
              }
              canViewDispatchNotes={canReadDispatch}
              onEditDelivery={
                canEditDeliverySchedule ? handleEditDelivery : undefined
              }
              onViewOrder={(delivery: Delivery) =>
                setViewingDeliveryCalendarOrderNumber(
                  String(
                    delivery.sourceOrderNumber || delivery.orderNumber || "",
                  ),
                )
              }
              onEditOrder={
                canEditDeliverySchedule && canReadOrderBuilds
                  ? handleEditOrderFromDelivery
                  : undefined
              }
              onUpdateDelivery={
                canEditDeliverySchedule ? handleUpdateDelivery : undefined
              }
              canManageDayLocks={
                isSuperAdmin || isDeliverySchedulePasswordExempt
              }
              dayLockCodeRequired={!isDeliverySchedulePasswordExempt}
              onUpdateCalendarBlockOffs={
                isSuperAdmin || isDeliverySchedulePasswordExempt
                  ? (calendarBlockOffs: NonNullable<
                      DeliverySettings["calendarBlockOffs"]
                    >) =>
                      handleSaveDeliverySettings({
                        ...deliverySettings,
                        calendarBlockOffs,
                      })
                  : undefined
              }
              onPageChange={navigateToPage}
            />

            {viewingDeliveryCalendarOrderNumber ? (
              <OrderDetailsModal
                orderNumber={viewingDeliveryCalendarOrderNumber}
                sources={{
                  orderBuilds,
                  supplierRuns: southLookupSupplierRuns,
                  theirTruckPOs,
                  deliveries,
                  checkIns,
                }}
                onDeleteOrder={
                  canEditDeliverySchedule
                    ? handlePermanentlyDeleteOrder
                    : undefined
                }
                onMarkDeliveryDelivered={
                  canEditDeliverySchedule
                    ? (deliveryId: string, deliveredAt: string) =>
                        handleUpdateDelivery(deliveryId, {
                          status: "complete",
                          deliveredAt,
                          deliveryCompletionSource: "calendarOverride",
                          deliveryOverrideAt: deliveredAt,
                        })
                    : undefined
                }
                onRequestDeliveryEditAccess={
                  isDeliverySchedulePasswordExempt
                    ? undefined
                    : () => setIsDeliveryScheduleAccessOpen(true)
                }
                onSendPoToSouthDispatch={
                  canEditDeliverySchedule && canReadSouth
                    ? handleSendOrderPOToSouthDispatch
                    : undefined
                }
                onClose={() => setViewingDeliveryCalendarOrderNumber("")}
              />
            ) : null}
          </>
        );

      case "deliveries-history":
        return (
          <DeliveryHistoryPage
            deliveries={visibleDeliveries}
            customers={customers}
            onPageChange={navigateToPage}
            onUpdateDelivery={handleUpdateDelivery}
            onUpdateDeliveredAt={handleUpdateCompletedDeliveryTime}
            onRestoreDelivery={handleRestorePastDelivery}
            onDeleteDelivery={
              isSuperAdmin ? handleDeletePastDelivery : undefined
            }
            isSuperAdmin={isSuperAdmin}
          />
        );

      case "customers-add":
        return (
          <CustomersPage
            mode="add"
            customers={customers}
            customerStatements={[]}
            canManageCustomerStatements={false}
            parentLabel="Sales"
            parentPage="sales"
            onAddCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onSaveCustomerStatement={handleSaveCustomerStatement}
            onPageChange={setCurrentPage}
          />
        );

      case "customers-view":
        return (
          <CustomersPage
            mode="view"
            customers={customers}
            customerStatements={[]}
            canManageCustomerStatements={false}
            parentLabel="Sales"
            parentPage="sales"
            onAddCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onSaveCustomerStatement={handleSaveCustomerStatement}
            onPageChange={setCurrentPage}
          />
        );

      case "accounting-customers":
        return (
          <CustomersPage
            mode="view"
            customers={customers}
            customerStatements={
              canManageCustomerStatements ? customerStatements : []
            }
            canManageCustomerStatements={canManageCustomerStatements}
            parentLabel="Accounting"
            parentPage="accounting"
            onAddCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onSaveCustomerStatement={handleSaveCustomerStatement}
            onPageChange={setCurrentPage}
          />
        );

      case "accounting-inventory-value":
        return canReadAccountingInventoryValue ? (
          <InventoryPage
            valueOnly
            removedItemNumbers={inventorySettings.removedItemNumbers}
            customItems={inventorySettings.customItems || []}
            deliveries={deliveries}
            inventoryCounts={inventoryCounts}
            inventoryItemDetails={inventoryItemDetails}
            inventoryValuations={inventoryValuations}
            selectedValuationDate={inventoryValueDate}
            onSelectedValuationDateChange={setInventoryValueDate}
            currentUser={currentUserCreator}
            onSaveInventoryValuation={handleSaveInventoryValuation}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "accounting-inventory-value-items":
        return canReadAccountingInventoryValue ? (
          <InventoryPage
            valueItemsOnly
            removedItemNumbers={inventorySettings.removedItemNumbers}
            customItems={inventorySettings.customItems || []}
            deliveries={deliveries}
            inventoryCounts={inventoryCounts}
            inventoryItemDetails={inventoryItemDetails}
            inventoryValuations={inventoryValuations}
            selectedValuationDate={inventoryValueDate}
            onSelectedValuationDateChange={setInventoryValueDate}
            currentUser={currentUserCreator}
            onSaveInventoryValuation={handleSaveInventoryValuation}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "accounting-expenses":
        return canReadAccountingExpenses ? (
          <AccountingPage
            currentUser={currentUserCreator}
            onBack={() => setCurrentPage("accounting")}
          />
        ) : null;

      case "customer-payment-links":
        return canReadCustomerPaymentLinks ? (
          <CustomerPaymentLinksPage
            customers={customers}
            paymentLinks={customerPaymentLinks}
            currentUser={currentUserCreator}
            onEnsureMonth={handleEnsureMonthlyPaymentLinks}
            onUpdatePaymentLink={handleUpdateCustomerPaymentLink}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "sales-orders":
        return canReadSalesOrders ? (
          <SalesOrdersPage
            orders={salesOrders}
            customers={customers}
            currentUser={currentUserCreator}
            onSaveOrder={handleSaveSalesOrder}
            onAddCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "sales-leads": {
        const selectedSalesLead = selectedSalesLeadId
          ? salesLeads.find((lead) => lead.id === selectedSalesLeadId)
          : null;

        if (!canReadSalesLeads) return null;
        if (selectedSalesLead || selectedSalesLeadId === "__new__") {
          return (
            <SalesLeadDetailsPage
              lead={selectedSalesLead}
              users={users}
              currentUser={currentUserCreator}
              onSaveLead={handleSaveSalesLead}
              onBack={() => setSelectedSalesLeadId("")}
              isNew={selectedSalesLeadId === "__new__"}
            />
          );
        }

        return (
          <SalesLeadsPage
            leads={salesLeads}
            users={users}
            currentUser={currentUserCreator}
            onSaveLead={handleSaveSalesLead}
            onPageChange={navigateToPage}
            onOpenLead={setSelectedSalesLeadId}
          />
        );
      }

      case "sales-converter":
        return (
          <SalesConverterPage
            onPageChange={setCurrentPage}
            removedInventoryItemNumbers={inventorySettings.removedItemNumbers}
            onDeleteOrder={handlePermanentlyDeleteOrder}
            searchSources={{
              supplierRuns: southLookupSupplierRuns,
              theirTruckPOs,
              checkIns,
              deliveries:
                canReadDeliveries || canReadOrderLifecycle ? deliveries : [],
              orderBuilds,
              customers,
              vendors: activeVendors,
            }}
            onSendPoToSouthDispatch={
              canReadSouth ? handleSendOrderPOToSouthDispatch : undefined
            }
          />
        );

      case "documents":
        return canReadDocuments ? (
          <SectionHubPage
            title="Documents"
            description="Shared reference material for the yard, counter, and office."
            icon={BookOpen}
            stats={[
              {
                icon: BookOpen,
                label: "Handbook",
                value: stockingHandbookItems.length,
                note: "Stock items",
              },
              {
                icon: Database,
                label: "Inventory",
                value: INVENTORY_ITEM_COUNT,
                note: "Usage items",
              },
              {
                icon: Percent,
                logoSrc: "/brands/trex.png",
                logoAlt: "Trex",
                label: "Trex",
                value: TREX_COLLECTION_COUNT,
                note: "Collections",
              },
              {
                icon: Package,
                logoSrc: "/brands/timbertech.png",
                logoAlt: "TimberTech",
                label: "TimberTech",
                value: TIMBERTECH_COLLECTION_COUNT,
                note: "Collections",
              },
              {
                icon: Trees,
                logoSrc: "/brands/woodgrain.png",
                logoAlt: "Woodgrain",
                label: "Woodgrain",
                value: WOODGRAIN_CATEGORY_COUNT,
                note: "Categories",
              },
            ]}
            actions={[
              effectiveAllowedPageIds.includes("stocking-handbook")
                ? {
                    icon: BookOpen,
                    label: "Stock Reference",
                    title: "Stocking Handbook",
                    description:
                      "Search stocked items, lengths, item numbers, grades, unit sizes, and notes.",
                    metric: stockingHandbookItems.length,
                    metricLabel: "Items",
                    tone: "dispatch",
                    variant: "compact",
                    onClick: () => setCurrentPage("stocking-handbook"),
                  }
                : null,
              effectiveAllowedPageIds.includes("inventory")
                ? {
                    icon: Database,
                    label: "Item Database",
                    title: "Inventory",
                    description:
                      "Search item numbers, descriptions, on-hand quantities, and current YTD usage.",
                    metric: INVENTORY_ITEM_COUNT,
                    metricLabel: "Items",
                    tone: "dispatch",
                    variant: "compact",
                    onClick: () => setCurrentPage("inventory"),
                  }
                : null,
              effectiveAllowedPageIds.includes("trex-price-book")
                ? {
                    icon: Percent,
                    logoSrc: "/brands/trex.png",
                    logoAlt: "Trex",
                    label: "Price Book",
                    title: "Trex",
                    description:
                      "Search Job Pack pricing and see sell prices at 22.5%, 25%, and 30% margin.",
                    metric: TREX_COLLECTION_COUNT,
                    metricLabel: "Collections",
                    tone: "success",
                    variant: "compact",
                    onClick: () => setCurrentPage("trex-price-book"),
                  }
                : null,
              effectiveAllowedPageIds.includes("timbertech-price-book")
                ? {
                    icon: Package,
                    logoSrc: "/brands/timbertech.png",
                    logoAlt: "TimberTech",
                    label: "Price Book",
                    title: "TimberTech",
                    description:
                      "Compare decking collections and see sell prices at 22.5%, 25%, and 30% margin.",
                    metric: TIMBERTECH_COLLECTION_COUNT,
                    metricLabel: "Collections",
                    tone: "receiving",
                    variant: "compact",
                    onClick: () => setCurrentPage("timbertech-price-book"),
                  }
                : null,
              effectiveAllowedPageIds.includes("woodgrain-price-book")
                ? {
                    icon: Trees,
                    logoSrc: "/brands/woodgrain.png",
                    logoAlt: "Woodgrain",
                    label: "Price Book",
                    title: "Woodgrain",
                    description:
                      "Search the complete stocking catalog, Capital net pricing, and sell prices at 40%, 45%, and 55% margin.",
                    metric: WOODGRAIN_CATEGORY_COUNT,
                    metricLabel: "Categories",
                    tone: "marketing",
                    variant: "compact",
                    onClick: () => setCurrentPage("woodgrain-price-book"),
                  }
                : null,
            ].filter(Boolean)}
          />
        ) : null;

      case "stocking-handbook":
        return canReadDocuments ? (
          <StockingHandbookPage
            items={stockingHandbookItems}
            canManage={["superAdmin", "admin"].includes(effectiveUserRole)}
            currentUser={currentUserCreator}
            onSaveItem={handleSaveStockingHandbookItem}
            onDeleteItem={handleDeleteStockingHandbookItem}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "inventory":
        return canReadDocuments ? (
          <InventoryPage
            removedItemNumbers={inventorySettings.removedItemNumbers}
            customItems={inventorySettings.customItems || []}
            deliveries={deliveries}
            inventoryCounts={inventoryCounts}
            inventoryItemDetails={inventoryItemDetails}
            inventoryValuations={inventoryValuations}
            currentUser={currentUserCreator}
            canManage={canManageInventory}
            canUpdateInventory={isApproved}
            onSaveRemovedItemNumbers={handleSaveRemovedInventoryItems}
            onSaveCustomItems={handleSaveCustomInventoryItems}
            onSaveInventoryCount={handleSaveInventoryCount}
            onSaveInventoryValuation={handleSaveInventoryValuation}
            onSaveInventoryItemDetails={handleSaveInventoryItemDetails}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "trex-price-book":
        return canReadDocuments ? (
          <TrexPriceBookPage onPageChange={setCurrentPage} />
        ) : null;

      case "timbertech-price-book":
        return canReadDocuments ? (
          <TimberTechPriceBookPage onPageChange={setCurrentPage} />
        ) : null;

      case "woodgrain-price-book":
        return canReadDocuments ? <WoodgrainPriceBookPage /> : null;

      case "sales-report":
        return canReadSalesReport ? (
          <SalesReportPage
            reports={salesReports}
            isSuperAdmin={isSuperAdmin}
            onSaveReport={handleSaveSalesReport}
            onPageChange={setCurrentPage}
          />
        ) : null;

      case "check-in":
      default:
        return (
          <CheckInPage
            key={receivingCheckInInitialPoNumber || "manual-check-in"}
            initialPoNumber={receivingCheckInInitialPoNumber}
            onAddCheckIn={handleAddCheckIn}
            onViewToday={() =>
              setCurrentPage("today")
            }
            onPageChange={setCurrentPage}
            vendorOptions={vendorOptions}
            supplierRuns={southLookupSupplierRuns}
            theirTruckPOs={theirTruckPOs}
            checkedInByDefault={currentUserDisplayName}
            teamMemberOptions={approvedEmployeeNames}
          />
        );
    }
  }

  if (isCustomerPortalActive) {
    return (
      <CustomerAccountOnboarding
        currentUser={currentUser}
        onBackToEmployeeLogin={async () => {
          const isCustomerEmailUser = currentUser?.providerData?.some(
            (provider) => provider.providerId === "password",
          );

          if (isCustomerEmailUser && auth) {
            await signOut(auth);
          }

          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.set("portal", "employee");
          window.history.pushState(
            {},
            "",
            `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`,
          );
          setIsCustomerPortalActive(false);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F7F5]">
      <PullToRefresh />

      {isAuthLoading || isProfileLoading ? (
        <div className="flex min-h-screen items-center justify-center px-4">
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-600 shadow-sm">
            Loading login...
          </div>
        </div>
      ) : !currentUser ? (
        <LoginPage
          onOpenCustomerPortal={() => {
            const nextUrl = new URL(window.location.href);
            nextUrl.searchParams.delete("portal");
            window.history.pushState(
              {},
              "",
              `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`,
            );
            setIsCustomerPortalActive(true);
          }}
        />
      ) : !isApproved ? (
        <PendingApproval
          currentUser={currentUser}
          userProfile={userProfile}
          syncError={syncError}
          onSignOut={handleSignOut}
        />
      ) : (
        <>
          <AppHeader
            currentPage={currentPage}
            navigationGroupOverride={
              currentPage === "deliveries-dispatch"
                ? navigationGroupOverride
                : ""
            }
            onPageChange={navigateToPage}
            currentUser={currentUser}
            currentUserProfile={userProfile}
            effectiveUserRole={effectiveUserRole}
            effectiveWorkView={effectiveWorkView}
            allowedPageIds={effectiveAllowedPageIds}
            isDriverView={isSouthDriverScopedView || isDeliveryDriverScopedView}
            isSuperAdmin={isSuperAdmin}
            isNewAppShell={isNewAppShellActive}
            onExitNewAppShell={handleExitNewAppShell}
            isPreviewMode={Boolean(
              isSuperAdmin &&
                selectedPreviewProfile &&
                !(
                  selectedPreviewProfile.uid === currentUser?.uid ||
                  selectedPreviewProfile.id === currentUser?.uid ||
                  selectedPreviewProfile.email === currentUser?.email
                ),
            )}
            onExitPreview={() => {
              setPreviewUserId(
                currentUser?.uid || currentUser?.email || userProfile?.id || "",
              );
              setCurrentPage("admin");
            }}
            onSignOut={handleSignOut}
          />

          {effectiveWorkView !== "receiving" &&
          effectiveWorkView !== "driver" ? (
            <ActivityNotificationBell
              key={currentUser?.uid || currentUser?.email || "activity-alerts"}
              currentUserKey={
                currentUser?.uid ||
                currentUser?.email ||
                userProfile?.id ||
                "activity-alerts"
              }
              supplierRuns={canReadSouth ? supplierRuns : []}
              checkIns={canReadReceiving ? checkIns : []}
              deliveries={canReadDeliveries ? deliveries : []}
              employeeRecords={canReadAdmin ? employeeRecords : []}
            />
          ) : null}

          <main className="md:pl-72">
            <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 lg:px-8">
              {!isFirebaseConfigured ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
                  Firebase is not configured yet. Add your Vite
                  Firebase environment values to use Firestore.
                </div>
              ) : null}

              {syncError ? (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                  {syncError}
                </div>
              ) : null}

              <AppUpdateNotice currentPage={currentPage} />

              {isLoading ? (
                <RecordsLoadingStatus
                  isReceiving={
                    currentPage === "receiving" ||
                    effectiveWorkView === "receiving"
                  }
                />
              ) : null}
            </div>

            <Suspense fallback={<PageLoadingFallback />}>
              {renderCurrentPage()}
            </Suspense>
          </main>

          <DeliveryScheduleAccessModal
            isOpen={isDeliveryScheduleAccessOpen}
            onClose={() => setIsDeliveryScheduleAccessOpen(false)}
            onUnlock={() => {
              setIsDeliveryScheduleEditUnlocked(true);
              setIsDeliveryScheduleAccessOpen(false);
            }}
          />
        </>
      )}
    </div>
  );
}
