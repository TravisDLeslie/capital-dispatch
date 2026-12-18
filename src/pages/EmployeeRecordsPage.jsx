import { useMemo, useState } from "react";
import {
  Activity,
  Archive,
  BellRing,
  CalendarCheck2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Link2,
  PartyPopper,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import EmployeeActivityModal from "../components/EmployeeActivityModal";
import PageContainer from "../components/PageContainer";
import { getFirebaseErrorMessage } from "../utils/firebaseErrorMessages";
import { buildEmployeeHistoricalActivity } from "../utils/employeeActivityHistory";
import {
  getEmployeeReviewDate,
  saveEmployeeRecord,
} from "../utils/employeeRecordStorage";

const REVIEW_REMINDER_DAYS = 14;
const ANNIVERSARY_REMINDER_DAYS = 14;
const BENEFIT_OPTIONS = [
  { id: "medical", label: "Medical" },
  { id: "dental", label: "Dental" },
  { id: "vision", label: "Vision" },
  { id: "lifeInsurance", label: "Life insurance" },
  { id: "disability", label: "Disability" },
  { id: "retirement401k", label: "401(k) / retirement" },
  { id: "hsaFsa", label: "HSA / FSA" },
];

function getTodayValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateOnly(value) {
  const [year, month, day] = String(value || "")
    .split("-")
    .map(Number);

  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

function toDateValue(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getDaysUntil(dateValue) {
  const date = parseDateOnly(dateValue);
  const today = parseDateOnly(getTodayValue());

  if (!date || !today) return null;
  return Math.round((date.getTime() - today.getTime()) / 86_400_000);
}

function formatDate(value, fallback = "Not set") {
  const date = parseDateOnly(value);

  if (!date) return fallback;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function getNextAnniversary(startDate) {
  const start = parseDateOnly(startDate);
  const today = parseDateOnly(getTodayValue());

  if (!start || !today || start > today) return null;

  let anniversaryYear = today.getFullYear();
  let anniversaryDate = new Date(
    anniversaryYear,
    start.getMonth(),
    start.getDate(),
    12,
  );

  if (anniversaryDate < today) {
    anniversaryYear += 1;
    anniversaryDate = new Date(
      anniversaryYear,
      start.getMonth(),
      start.getDate(),
      12,
    );
  }

  let years = anniversaryYear - start.getFullYear();

  if (years < 1) {
    anniversaryYear = start.getFullYear() + 1;
    anniversaryDate = new Date(
      anniversaryYear,
      start.getMonth(),
      start.getDate(),
      12,
    );
    years = 1;
  }

  return {
    date: toDateValue(anniversaryDate),
    daysUntil: getDaysUntil(toDateValue(anniversaryDate)),
    years,
  };
}

function getTenure(startDate, endDate = getTodayValue()) {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);

  if (!start || !end || start > end) return "—";

  let months =
    (end.getFullYear() - start.getFullYear()) * 12 +
    end.getMonth() -
    start.getMonth();

  if (end.getDate() < start.getDate()) months -= 1;
  months = Math.max(0, months);

  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;

  if (!years) return `${remainingMonths} mo`;
  if (!remainingMonths) return `${years} yr${years === 1 ? "" : "s"}`;
  return `${years} yr${years === 1 ? "" : "s"}, ${remainingMonths} mo`;
}

function getReviewState(record) {
  if (record.review90Completed) {
    return {
      label: "Completed",
      className: "bg-emerald-100 text-emerald-800",
      daysUntil: null,
    };
  }

  const daysUntil = getDaysUntil(
    record.review90Date || getEmployeeReviewDate(record.startDate),
  );

  if (daysUntil === null) {
    return {
      label: "Start date needed",
      className: "bg-slate-100 text-slate-600",
      daysUntil,
    };
  }

  if (daysUntil < 0) {
    return {
      label: `${Math.abs(daysUntil)} day${Math.abs(daysUntil) === 1 ? "" : "s"} overdue`,
      className: "bg-red-100 text-red-800",
      daysUntil,
    };
  }

  if (daysUntil === 0) {
    return {
      label: "Due today",
      className: "bg-amber-100 text-amber-800",
      daysUntil,
    };
  }

  return {
    label: `Due in ${daysUntil} days`,
    className:
      daysUntil <= REVIEW_REMINDER_DAYS
        ? "bg-amber-100 text-amber-800"
        : "bg-blue-50 text-blue-700",
    daysUntil,
  };
}

function getActor(currentUser) {
  return {
    id: currentUser?.id || currentUser?.uid || "",
    name: currentUser?.name || currentUser?.displayName || "",
    email: currentUser?.email || "",
  };
}

function getBlankEmployee() {
  return {
    id: "",
    fullName: "",
    appUserId: "",
    appUserEmail: "",
    appUserDisplayName: "",
    startDate: "",
    review90Date: "",
    review90Notes: "",
    review90Completed: false,
    reviewNotificationEnabled: true,
    anniversaryNotificationEnabled: true,
    benefits: {
      medical: false,
      dental: false,
      vision: false,
      lifeInsurance: false,
      disability: false,
      retirement401k: false,
      hsaFsa: false,
    },
    benefitsStartDate: "",
    benefitsNotes: "",
    status: "active",
  };
}

function normalizeEmployeeIdentity(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getAppUserId(user) {
  return String(user?.id || user?.uid || "");
}

function findEmployeeAppUser(record, users) {
  if (!record) return null;

  const savedUserId = String(record.appUserId || "");
  if (savedUserId) {
    const savedUser = users.find((user) => getAppUserId(user) === savedUserId);
    if (savedUser) return savedUser;
  }

  const savedEmail = String(record.appUserEmail || "").trim().toLowerCase();
  if (savedEmail) {
    const emailUser = users.find(
      (user) => String(user.email || "").trim().toLowerCase() === savedEmail,
    );
    if (emailUser) return emailUser;
  }

  const employeeName = normalizeEmployeeIdentity(record.fullName);
  if (!employeeName) return null;

  const nameMatches = users.filter((user) =>
    [user.displayName, user.driverName]
      .map(normalizeEmployeeIdentity)
      .filter(Boolean)
      .includes(employeeName),
  );

  return nameMatches.length === 1 ? nameMatches[0] : null;
}

function getEmployeeBenefits(record) {
  return BENEFIT_OPTIONS.filter(
    (option) => record?.benefits?.[option.id] === true,
  );
}

function ModalShell({ title, subtitle, onClose, children, maxWidth = "max-w-2xl" }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-[28px] bg-white shadow-2xl ${maxWidth}`}
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-5 sm:px-7">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#FC2C38]">
              Employee record
            </p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-950">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1 text-sm font-semibold text-slate-500">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value, note, tone = "slate" }) {
  const tones = {
    slate: "bg-slate-950 text-white",
    amber: "bg-amber-50 text-amber-900 border-amber-200",
    blue: "bg-blue-50 text-blue-900 border-blue-200",
    rose: "bg-rose-50 text-rose-900 border-rose-200",
  };

  return (
    <div className={`rounded-2xl border border-transparent p-4 ${tones[tone]}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.17em] opacity-70">
            {label}
          </p>
          <p className="mt-1 text-3xl font-black tracking-tight">{value}</p>
          <p className="mt-1 text-xs font-bold opacity-70">{note}</p>
        </div>
        <Icon className="h-5 w-5 opacity-70" />
      </div>
    </div>
  );
}

/**
 * @param {{
 *   records?: any[];
 *   users?: any[];
 *   activitySources?: Record<string, any[]>;
 *   currentUser?: any;
 *   onPageChange?: (pageId: string) => void;
 * }} props
 */
export default function EmployeeRecordsPage({
  records = [],
  users = [],
  activitySources = {},
  currentUser,
  onPageChange,
}) {
  const [activeView, setActiveView] = useState("active");
  const [searchTerm, setSearchTerm] = useState("");
  const [editingRecord, setEditingRecord] = useState(null);
  const [archiveRecord, setArchiveRecord] = useState(null);
  const [activityRecord, setActivityRecord] = useState(null);
  const [archiveForm, setArchiveForm] = useState({
    departureDate: getTodayValue(),
    departureType: "left",
    departureNotes: "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const appUsers = useMemo(
    () =>
      users
        .filter(
          (user) =>
            user.role !== "supplier" && user.workView !== "supplier",
        )
        .sort((firstUser, secondUser) =>
          String(firstUser.displayName || firstUser.email || "").localeCompare(
            String(secondUser.displayName || secondUser.email || ""),
          ),
        ),
    [users],
  );

  const activeRecords = useMemo(
    () => records.filter((record) => record.status !== "archived"),
    [records],
  );
  const archivedRecords = useMemo(
    () => records.filter((record) => record.status === "archived"),
    [records],
  );

  const reviewReminders = useMemo(
    () =>
      activeRecords
        .map((record) => ({ record, state: getReviewState(record) }))
        .filter(
          ({ record, state }) =>
            record.reviewNotificationEnabled !== false &&
            !record.review90Completed &&
            state.daysUntil !== null &&
            state.daysUntil <= REVIEW_REMINDER_DAYS,
        )
        .sort(
          (first, second) =>
            first.state.daysUntil - second.state.daysUntil,
        ),
    [activeRecords],
  );

  const anniversaryReminders = useMemo(
    () =>
      activeRecords
        .map((record) => ({
          record,
          anniversary: getNextAnniversary(record.startDate),
        }))
        .filter(
          ({ record, anniversary }) =>
            record.anniversaryNotificationEnabled !== false &&
            anniversary &&
            anniversary.daysUntil >= 0 &&
            anniversary.daysUntil <= ANNIVERSARY_REMINDER_DAYS,
        )
        .sort(
          (first, second) =>
            first.anniversary.daysUntil - second.anniversary.daysUntil,
        ),
    [activeRecords],
  );

  const visibleRecords = useMemo(() => {
    const source = activeView === "archived" ? archivedRecords : activeRecords;
    const query = searchTerm.trim().toLowerCase();

    if (!query) return source;
    return source.filter((record) =>
      [
        record.fullName,
        record.appUserEmail,
        record.review90Notes,
        record.departureNotes,
        record.benefitsNotes,
        ...getEmployeeBenefits(record).map((benefit) => benefit.label),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [activeRecords, activeView, archivedRecords, searchTerm]);

  function openAddEmployee() {
    setEditingRecord(getBlankEmployee());
    setErrorMessage("");
    setMessage("");
  }

  function openEditEmployee(record) {
    const blankEmployee = getBlankEmployee();
    const linkedUser = findEmployeeAppUser(record, appUsers);
    setEditingRecord({
      ...blankEmployee,
      ...record,
      benefits: {
        ...blankEmployee.benefits,
        ...(record.benefits || {}),
      },
      review90Date:
        getEmployeeReviewDate(record.startDate) || record.review90Date || "",
      appUserId: linkedUser ? getAppUserId(linkedUser) : "",
      appUserEmail: linkedUser?.email || record.appUserEmail || "",
      appUserDisplayName:
        linkedUser?.displayName || record.appUserDisplayName || "",
    });
    setErrorMessage("");
  }

  function updateEditingRecord(field, value) {
    setEditingRecord((current) => {
      const next = { ...current, [field]: value };

      if (field === "startDate") {
        next.review90Date = getEmployeeReviewDate(value);
      }

      return next;
    });
  }

  function updateEmployeeBenefit(benefitId, checked) {
    setEditingRecord((current) => ({
      ...current,
      benefits: {
        ...(current?.benefits || {}),
        [benefitId]: checked,
      },
    }));
  }

  async function handleSaveEmployee(event) {
    event.preventDefault();
    const fullName = String(editingRecord?.fullName || "").trim();
    const startDate = String(editingRecord?.startDate || "").trim();

    if (!fullName || !startDate) {
      setErrorMessage("Enter the employee’s full name and start date.");
      return;
    }

    setIsSaving(true);
    setErrorMessage("");

    try {
      const actor = getActor(currentUser);
      const now = new Date().toISOString();
      const linkedUser = appUsers.find(
        (user) => getAppUserId(user) === editingRecord.appUserId,
      );
      const recordToSave = {
        ...editingRecord,
        fullName,
        startDate,
        review90Date: getEmployeeReviewDate(startDate),
        review90CompletedAt:
          editingRecord.review90Completed && !editingRecord.review90CompletedAt
            ? now
            : editingRecord.review90Completed
              ? editingRecord.review90CompletedAt
              : "",
        review90CompletedById: editingRecord.review90Completed
          ? editingRecord.review90CompletedById || actor.id
          : "",
        review90CompletedByName: editingRecord.review90Completed
          ? editingRecord.review90CompletedByName || actor.name
          : "",
        review90CompletedByEmail: editingRecord.review90Completed
          ? editingRecord.review90CompletedByEmail || actor.email
          : "",
        appUserId: linkedUser ? getAppUserId(linkedUser) : "",
        appUserEmail: linkedUser?.email || "",
        appUserDisplayName: linkedUser?.displayName || "",
      };

      await saveEmployeeRecord(recordToSave, actor);
      setEditingRecord(null);
      setMessage(`${fullName}’s employee record was saved.`);
    } catch (error) {
      setErrorMessage(getFirebaseErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function markReviewComplete(record) {
    setIsSaving(true);
    setErrorMessage("");

    try {
      const actor = getActor(currentUser);
      await saveEmployeeRecord(
        {
          ...record,
          review90Completed: true,
          review90CompletedAt: new Date().toISOString(),
          review90CompletedById: actor.id,
          review90CompletedByName: actor.name,
          review90CompletedByEmail: actor.email,
        },
        actor,
      );
      setMessage(`${record.fullName}’s 90-day review was marked complete.`);
    } catch (error) {
      setErrorMessage(getFirebaseErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  function openArchiveEmployee(record) {
    setArchiveRecord(record);
    setArchiveForm({
      departureDate: getTodayValue(),
      departureType: "left",
      departureNotes: "",
    });
    setErrorMessage("");
  }

  async function handleArchiveEmployee(event) {
    event.preventDefault();

    if (!archiveForm.departureDate) {
      setErrorMessage("Enter the employee’s last day.");
      return;
    }

    setIsSaving(true);
    setErrorMessage("");

    try {
      await saveEmployeeRecord(
        {
          ...archiveRecord,
          ...archiveForm,
          status: "archived",
        },
        getActor(currentUser),
      );
      setArchiveRecord(null);
      setActiveView("archived");
      setMessage(`${archiveRecord.fullName} was moved to Archived.`);
    } catch (error) {
      setErrorMessage(getFirebaseErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function restoreEmployee(record) {
    setIsSaving(true);
    setErrorMessage("");

    try {
      await saveEmployeeRecord(
        {
          ...record,
          status: "active",
          departureDate: "",
          departureType: "",
          departureNotes: "",
        },
        getActor(currentUser),
      );
      setMessage(`${record.fullName} was restored to Active employees.`);
      setActiveView("active");
    } catch (error) {
      setErrorMessage(getFirebaseErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <PageContainer className="max-w-[1500px]">
      <Breadcrumbs
        items={[
          { label: "Admin", onClick: () => onPageChange?.("admin") },
          { label: "Employees" },
        ]}
      />

      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.19em] text-[#FC2C38]">
            Admin · People
          </p>
          <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">
            Employees
          </h1>
          <p className="mt-3 max-w-3xl text-base font-semibold text-slate-500">
            Track employment dates, 90-day reviews, annual milestones, and
            departure history without mixing HR records into app access.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddEmployee}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FC2C38] px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-red-200 transition hover:-translate-y-0.5 hover:bg-red-600"
        >
          <Plus className="h-5 w-5" />
          Add employee
        </button>
      </div>

      {message ? (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" /> {message}
          </span>
          <button type="button" onClick={() => setMessage("")} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-800">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage("")} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <section className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={UsersRound}
          label="Active employees"
          value={activeRecords.length}
          note="Current team members"
        />
        <SummaryCard
          icon={CalendarClock}
          label="90-day attention"
          value={reviewReminders.length}
          note="Due soon or overdue"
          tone="amber"
        />
        <SummaryCard
          icon={PartyPopper}
          label="Anniversaries"
          value={anniversaryReminders.length}
          note="Within the next 14 days"
          tone="blue"
        />
        <SummaryCard
          icon={Archive}
          label="Archived"
          value={archivedRecords.length}
          note="Former employees"
          tone="rose"
        />
      </section>

      {reviewReminders.length || anniversaryReminders.length ? (
        <section className="mt-6 overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <BellRing className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#FC2C38]">
                Needs attention
              </p>
              <h2 className="text-xl font-black text-slate-950">
                Upcoming employee milestones
              </h2>
            </div>
          </div>
          <div className="grid gap-3 p-4 lg:grid-cols-2">
            {reviewReminders.map(({ record, state }) => (
              <button
                key={`review-${record.id}`}
                type="button"
                onClick={() => openEditEmployee(record)}
                className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left transition hover:border-amber-400"
              >
                <CalendarClock className="h-5 w-5 shrink-0 text-amber-700" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-black text-slate-950">
                    {record.fullName}
                  </span>
                  <span className="block text-xs font-bold text-amber-800">
                    90-day review · {state.label}
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 text-amber-700" />
              </button>
            ))}
            {anniversaryReminders.map(({ record, anniversary }) => (
              <button
                key={`anniversary-${record.id}-${anniversary.years}`}
                type="button"
                onClick={() => openEditEmployee(record)}
                className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-left transition hover:border-blue-400"
              >
                <PartyPopper className="h-5 w-5 shrink-0 text-blue-700" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-black text-slate-950">
                    {record.fullName}
                  </span>
                  <span className="block text-xs font-bold text-blue-800">
                    {anniversary.years}-year anniversary · {formatDate(anniversary.date)}
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 text-blue-700" />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-6 overflow-hidden rounded-[26px] border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="inline-flex rounded-2xl bg-slate-100 p-1">
            {[
              ["active", `Active ${activeRecords.length}`],
              ["archived", `Archived ${archivedRecords.length}`],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setActiveView(value)}
                className={`rounded-xl px-4 py-2.5 text-sm font-black transition ${
                  activeView === value
                    ? "bg-slate-950 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="relative block w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search employees or notes..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-12 pr-4 text-sm font-bold text-slate-900 outline-none transition focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
            />
          </label>
        </div>

        {visibleRecords.length ? (
          <div className="divide-y divide-slate-200">
            {visibleRecords.map((record) => {
              const reviewState = getReviewState(record);
              const anniversary = getNextAnniversary(record.startDate);
              const isArchived = record.status === "archived";
              const selectedBenefits = getEmployeeBenefits(record);
              const linkedAppUser = findEmployeeAppUser(record, appUsers);

              return (
                <article key={record.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
                    <div className="flex min-w-0 items-center gap-3 xl:w-[260px]">
                      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${isArchived ? "bg-slate-100 text-slate-500" : "bg-red-50 text-[#FC2C38]"}`}>
                        <UserRound className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-black text-slate-950">
                          {record.fullName}
                        </h3>
                        <p className="text-xs font-bold text-slate-500">
                          {isArchived ? "Former employee" : "Active employee"}
                        </p>
                        {linkedAppUser ? (
                          <p className="mt-1 truncate text-[10px] font-black uppercase tracking-[0.1em] text-blue-600">
                            App account linked
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                          Start date
                        </p>
                        <p className="mt-1 font-black text-slate-900">
                          {formatDate(record.startDate)}
                        </p>
                        <p className="text-xs font-bold text-slate-500">
                          {getTenure(record.startDate, isArchived ? record.departureDate : undefined)}
                        </p>
                      </div>

                      {isArchived ? (
                        <div className="rounded-2xl bg-rose-50 px-4 py-3">
                          <p className="text-[10px] font-black uppercase tracking-[0.14em] text-rose-500">
                            Last day
                          </p>
                          <p className="mt-1 font-black text-slate-900">
                            {formatDate(record.departureDate)}
                          </p>
                          <p className="text-xs font-bold capitalize text-rose-700">
                            {record.departureType === "let-go" ? "Let go" : record.departureType || "Left"}
                          </p>
                        </div>
                      ) : (
                        <div className="rounded-2xl bg-slate-50 px-4 py-3">
                          <p className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                            90-day review
                          </p>
                          <p className="mt-1 font-black text-slate-900">
                            {formatDate(record.review90Date || getEmployeeReviewDate(record.startDate))}
                          </p>
                          <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.08em] ${reviewState.className}`}>
                            {reviewState.label}
                          </span>
                        </div>
                      )}

                      <div className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                          {isArchived ? "Departure notes" : "Review notes"}
                        </p>
                        <p className="mt-1 line-clamp-2 text-sm font-bold text-slate-700">
                          {(isArchived ? record.departureNotes : record.review90Notes) || "No notes yet"}
                        </p>
                      </div>

                      <div className="rounded-2xl bg-slate-50 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                          {isArchived ? "Reminders" : "Next anniversary"}
                        </p>
                        {isArchived ? (
                          <p className="mt-1 font-black text-slate-500">Stopped</p>
                        ) : anniversary ? (
                          <>
                            <p className="mt-1 font-black text-slate-900">
                              {anniversary.years} year{anniversary.years === 1 ? "" : "s"}
                            </p>
                            <p className="text-xs font-bold text-slate-500">
                              {formatDate(anniversary.date)}
                            </p>
                          </>
                        ) : (
                          <p className="mt-1 font-black text-slate-500">After 1 year</p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2 xl:justify-end">
                      {linkedAppUser ? (
                        <button
                          type="button"
                          onClick={() => setActivityRecord(record)}
                          className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-black text-blue-800 transition hover:bg-blue-100"
                        >
                          <Activity className="h-4 w-4" /> Activity
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEditEmployee(record)}
                          className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-black text-amber-800 transition hover:bg-amber-100"
                        >
                          <Link2 className="h-4 w-4" /> Link app
                        </button>
                      )}
                      {!isArchived && !record.review90Completed ? (
                        <button
                          type="button"
                          onClick={() => markReviewComplete(record)}
                          disabled={isSaving}
                          className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" /> Review done
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openEditEmployee(record)}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-100"
                      >
                        <Edit3 className="h-4 w-4" /> Edit
                      </button>
                      {isArchived ? (
                        <button
                          type="button"
                          onClick={() => restoreEmployee(record)}
                          disabled={isSaving}
                          className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-black text-blue-800 transition hover:bg-blue-100 disabled:opacity-50"
                        >
                          <RotateCcw className="h-4 w-4" /> Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openArchiveEmployee(record)}
                          className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-800 transition hover:bg-rose-100"
                        >
                          <Archive className="h-4 w-4" /> Archive
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">
                      <ShieldCheck className="h-4 w-4 text-blue-600" /> Benefits
                    </span>
                    {selectedBenefits.length ? (
                      selectedBenefits.map((benefit) => (
                        <span
                          key={benefit.id}
                          className="rounded-full border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-black text-blue-800"
                        >
                          {benefit.label}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs font-bold text-slate-400">
                        None selected
                      </span>
                    )}
                    {record.benefitsStartDate ? (
                      <span className="ml-auto text-xs font-bold text-slate-500">
                        Effective {formatDate(record.benefitsStartDate)}
                      </span>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              {activeView === "archived" ? <Archive className="h-8 w-8" /> : <UsersRound className="h-8 w-8" />}
            </span>
            <h3 className="mt-4 text-xl font-black text-slate-950">
              {searchTerm ? "No matching employees" : activeView === "archived" ? "No archived employees" : "Add your first employee"}
            </h3>
            <p className="mt-1 max-w-md text-sm font-semibold text-slate-500">
              {activeView === "archived"
                ? "Employees who leave or are let go will stay here with their departure history."
                : "Start with a full name and start date. Review and anniversary dates calculate automatically."}
            </p>
          </div>
        )}
      </section>

      {editingRecord ? (
        <ModalShell
          title={editingRecord.id ? `Edit ${editingRecord.fullName}` : "Add employee"}
          subtitle="Review and anniversary dates are calculated from the start date."
          onClose={() => setEditingRecord(null)}
        >
          <form onSubmit={handleSaveEmployee} className="space-y-5 p-6 sm:p-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                  Full name
                </span>
                <input
                  type="text"
                  value={editingRecord.fullName}
                  onChange={(event) => updateEditingRecord("fullName", event.target.value)}
                  autoFocus
                  className="mt-2 w-full rounded-2xl border border-slate-200 px-4 py-3 font-bold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                  placeholder="Employee full name"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                  App account
                </span>
                <select
                  value={editingRecord.appUserId || ""}
                  onChange={(event) =>
                    updateEditingRecord("appUserId", event.target.value)
                  }
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-bold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                >
                  <option value="">Not linked to an app account</option>
                  {appUsers.map((user) => (
                    <option key={getAppUserId(user)} value={getAppUserId(user)}>
                      {user.displayName || user.driverName || user.email || "App user"}
                      {user.email ? ` · ${user.email}` : ""}
                    </option>
                  ))}
                </select>
                <span className="mt-2 block text-xs font-semibold leading-5 text-slate-500">
                  Linking connects login and activity data without mixing access settings into this employee record.
                </span>
              </label>
              <label className="block">
                <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                  Start date
                </span>
                <input
                  type="date"
                  value={editingRecord.startDate}
                  onChange={(event) => updateEditingRecord("startDate", event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-slate-200 px-4 py-3 font-bold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                />
              </label>
              <label className="block">
                <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                  90-day review date
                </span>
                <div className="mt-2 flex min-h-[50px] items-center rounded-2xl border border-slate-200 bg-slate-50 px-4 font-black text-slate-700">
                  {formatDate(editingRecord.review90Date, "Choose a start date")}
                </div>
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                90-day review notes
              </span>
              <textarea
                value={editingRecord.review90Notes}
                onChange={(event) => updateEditingRecord("review90Notes", event.target.value)}
                rows={5}
                className="mt-2 w-full resize-y rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                placeholder="Performance notes, goals, follow-up items, or review outcome..."
              />
            </label>

            <section className="overflow-hidden rounded-2xl border border-blue-200 bg-blue-50/50">
              <div className="flex items-center gap-3 border-b border-blue-100 px-4 py-3.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-black text-slate-950">
                    Benefits through Capital Lumber
                  </h3>
                  <p className="text-xs font-semibold text-slate-500">
                    Select every benefit this employee currently receives.
                  </p>
                </div>
              </div>
              <div className="space-y-4 p-4">
                <div className="grid gap-2 sm:grid-cols-2">
                  {BENEFIT_OPTIONS.map((benefit) => (
                    <label
                      key={benefit.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition ${
                        editingRecord.benefits?.[benefit.id]
                          ? "border-blue-300 bg-white text-blue-900 shadow-sm"
                          : "border-slate-200 bg-white/70 text-slate-700 hover:border-blue-200"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={editingRecord.benefits?.[benefit.id] === true}
                        onChange={(event) =>
                          updateEmployeeBenefit(benefit.id, event.target.checked)
                        }
                        className="h-5 w-5 rounded border-slate-300 text-blue-600"
                      />
                      <span className="text-sm font-black">{benefit.label}</span>
                    </label>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                      Coverage start date
                    </span>
                    <input
                      type="date"
                      value={editingRecord.benefitsStartDate || ""}
                      onChange={(event) =>
                        updateEditingRecord("benefitsStartDate", event.target.value)
                      }
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 font-bold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                      Benefits notes
                    </span>
                    <textarea
                      value={editingRecord.benefitsNotes || ""}
                      onChange={(event) =>
                        updateEditingRecord("benefitsNotes", event.target.value)
                      }
                      rows={3}
                      className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                      placeholder="Plan, employee-only or family coverage, other benefits..."
                    />
                  </label>
                </div>
              </div>
            </section>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 p-4">
                <input
                  type="checkbox"
                  checked={editingRecord.reviewNotificationEnabled !== false}
                  onChange={(event) => updateEditingRecord("reviewNotificationEnabled", event.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <span className="block text-sm font-black text-slate-900">90-day reminder</span>
                  <span className="block text-xs font-semibold text-slate-500">Alert 14 days before and until complete</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 p-4">
                <input
                  type="checkbox"
                  checked={editingRecord.anniversaryNotificationEnabled !== false}
                  onChange={(event) => updateEditingRecord("anniversaryNotificationEnabled", event.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <span className="block text-sm font-black text-slate-900">Annual reminder</span>
                  <span className="block text-xs font-semibold text-slate-500">1 year and every year after</span>
                </span>
              </label>
            </div>

            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <input
                type="checkbox"
                checked={editingRecord.review90Completed === true}
                onChange={(event) => updateEditingRecord("review90Completed", event.target.checked)}
                className="h-5 w-5 rounded border-emerald-300 text-emerald-600"
              />
              <span>
                <span className="block text-sm font-black text-emerald-950">90-day review completed</span>
                <span className="block text-xs font-semibold text-emerald-700">Stops the review reminder while keeping the notes</span>
              </span>
            </label>

            <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="rounded-2xl border border-slate-200 px-5 py-3 text-sm font-black text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-950 px-5 py-3 text-sm font-black text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <CalendarCheck2 className="h-5 w-5" />
                {isSaving ? "Saving..." : "Save employee"}
              </button>
            </div>
          </form>
        </ModalShell>
      ) : null}

      {archiveRecord ? (
        <ModalShell
          title={`Archive ${archiveRecord.fullName}`}
          subtitle="The record stays available in Archived and reminders stop."
          onClose={() => setArchiveRecord(null)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleArchiveEmployee} className="space-y-5 p-6 sm:p-7">
            <label className="block">
              <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                Last day
              </span>
              <input
                type="date"
                value={archiveForm.departureDate}
                onChange={(event) => setArchiveForm((current) => ({ ...current, departureDate: event.target.value }))}
                className="mt-2 w-full rounded-2xl border border-slate-200 px-4 py-3 font-bold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <label className="block">
              <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                Departure type
              </span>
              <select
                value={archiveForm.departureType}
                onChange={(event) => setArchiveForm((current) => ({ ...current, departureType: event.target.value }))}
                className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-bold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              >
                <option value="left">Left voluntarily</option>
                <option value="let-go">Let go</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">
                Departure notes (optional)
              </span>
              <textarea
                rows={4}
                value={archiveForm.departureNotes}
                onChange={(event) => setArchiveForm((current) => ({ ...current, departureNotes: event.target.value }))}
                className="mt-2 w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                placeholder="Reason, rehire status, returned equipment, or other internal notes..."
              />
            </label>
            <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setArchiveRecord(null)}
                className="rounded-2xl border border-slate-200 px-5 py-3 text-sm font-black text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-black text-white hover:bg-rose-700 disabled:opacity-50"
              >
                <Archive className="h-5 w-5" />
                {isSaving ? "Archiving..." : "Archive employee"}
              </button>
            </div>
          </form>
        </ModalShell>
      ) : null}

      {activityRecord ? (
        <EmployeeActivityModal
          user={findEmployeeAppUser(activityRecord, appUsers)}
          employeeName={activityRecord.fullName}
          historicalActivity={buildEmployeeHistoricalActivity({
            employeeName: activityRecord.fullName,
            user: findEmployeeAppUser(activityRecord, appUsers),
            sources: activitySources,
          })}
          onClose={() => setActivityRecord(null)}
        />
      ) : null}
    </PageContainer>
  );
}
