import { useEffect, useState } from "react";
import {
  Activity,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock3,
  RefreshCw,
  X,
} from "lucide-react";
import { getActivityPageLabel } from "../utils/userActivityLabels";
import { subscribeToUserActivity } from "../utils/userStorage";

function getActivityDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatActivityDateTime(value) {
  const date = getActivityDate(value);
  return date
    ? date.toLocaleString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Not tracked yet";
}

function getActivityDayLabel(date) {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const dateKey = getLocalDateKey(date);

  if (dateKey === getLocalDateKey(today)) return "Today";
  if (dateKey === getLocalDateKey(yesterday)) return "Yesterday";

  return date.toLocaleDateString([], {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function getActivityDayGroups(activityEntries, historicalActivity) {
  const dayGroups = new Map();

  function getDayGroup(occurredAt) {
    const dayKey = getLocalDateKey(occurredAt);
    const dayGroup = dayGroups.get(dayKey) || {
      key: dayKey,
      date: occurredAt,
      actions: [],
      areas: new Map(),
    };

    if (occurredAt > dayGroup.date) dayGroup.date = occurredAt;
    dayGroups.set(dayKey, dayGroup);
    return dayGroup;
  }

  activityEntries.forEach((activityEntry) => {
    const occurredAt = getActivityDate(activityEntry.occurredAt);
    if (!occurredAt) return;

    const pageLabel =
      activityEntry.pageLabel || getActivityPageLabel(activityEntry.pageId);
    const dayGroup = getDayGroup(occurredAt);
    const areaKey = activityEntry.pageId || pageLabel;
    const area = dayGroup.areas.get(areaKey) || {
      key: areaKey,
      label: pageLabel,
      count: 0,
      latestAt: occurredAt,
    };

    area.count += 1;
    if (occurredAt > area.latestAt) area.latestAt = occurredAt;
    dayGroup.areas.set(areaKey, area);
  });

  historicalActivity.forEach((historicalEntry) => {
    const occurredAt = getActivityDate(historicalEntry.occurredAt);
    if (!occurredAt) return;

    getDayGroup(occurredAt).actions.push({
      ...historicalEntry,
      occurredAt,
    });
  });

  return [...dayGroups.values()]
    .map((dayGroup) => ({
      ...dayGroup,
      actions: dayGroup.actions.sort(
        (firstAction, secondAction) =>
          secondAction.occurredAt - firstAction.occurredAt,
      ),
      areas: [...dayGroup.areas.values()].sort(
        (firstArea, secondArea) => secondArea.latestAt - firstArea.latestAt,
      ),
    }))
    .sort((firstDay, secondDay) => secondDay.date - firstDay.date);
}

export default function EmployeeActivityModal({
  user,
  employeeName,
  historicalActivity = [],
  onClose,
}) {
  const [activityEntries, setActivityEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [isWaitingForRelease, setIsWaitingForRelease] = useState(false);
  const userId = user?.id || user?.uid || "";
  const activityDayGroups = getActivityDayGroups(
    activityEntries,
    historicalActivity,
  );

  useEffect(() => {
    if (!userId) {
      setIsLoading(false);
      setErrorMessage("");
      return undefined;
    }

    setIsLoading(true);
    setErrorMessage("");
    setIsWaitingForRelease(false);

    return subscribeToUserActivity(
      userId,
      (nextActivityEntries) => {
        setActivityEntries(nextActivityEntries);
        setIsLoading(false);
      },
      (activityError) => {
        const isPermissionPending = activityError?.code === "permission-denied";
        setIsWaitingForRelease(isPermissionPending);
        setErrorMessage(
          isPermissionPending
            ? "Activity tracking will activate when this update is published."
            : "Activity could not be loaded. Please try again.",
        );
        setIsLoading(false);
      },
    );
  }, [userId]);

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="employee-activity-title"
        aria-modal="true"
        role="dialog"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-slate-50 shadow-2xl sm:rounded-3xl"
      >
        <header className="border-b border-slate-200 bg-white px-5 py-5 sm:px-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-600">
                Employee activity
              </p>
              <h2
                id="employee-activity-title"
                className="mt-1 truncate text-2xl font-black text-slate-950"
              >
                {employeeName || user?.displayName || user?.email || "Employee"}
              </h2>
              <p className="mt-1 truncate text-sm font-semibold text-slate-500">
                {user?.email || "No linked app email"}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close employee activity"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2 text-slate-500">
                <BadgeCheck className="h-4 w-4" />
                <span className="text-[10px] font-black uppercase tracking-[0.14em]">
                  Last login
                </span>
              </div>
              <p className="mt-2 text-sm font-black leading-5 text-slate-900">
                {formatActivityDateTime(user?.lastLoginAt)}
              </p>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
              <div className="flex items-center gap-2 text-blue-700">
                <Clock3 className="h-4 w-4" />
                <span className="text-[10px] font-black uppercase tracking-[0.14em]">
                  Last used
                </span>
              </div>
              <p className="mt-2 text-sm font-black leading-5 text-blue-950">
                {formatActivityDateTime(user?.lastUsedAt)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2 text-slate-500">
                <Activity className="h-4 w-4" />
                <span className="text-[10px] font-black uppercase tracking-[0.14em]">
                  Last area
                </span>
              </div>
              <p className="mt-2 text-sm font-black leading-5 text-slate-900">
                {user?.lastUsedPageLabel ||
                  (user?.lastUsedPage
                    ? getActivityPageLabel(user.lastUsedPage)
                    : "Not tracked yet")}
              </p>
            </div>
          </div>
        </header>

        <div className="overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-lg font-black text-slate-950">
                Daily activity
              </h3>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                Business actions and app areas are grouped by day.
              </p>
            </div>
            {activityDayGroups.length > 0 ? (
              <span className="rounded-full bg-slate-200 px-3 py-1.5 text-xs font-black text-slate-600">
                {activityDayGroups.length} tracked {activityDayGroups.length === 1 ? "day" : "days"}
              </span>
            ) : null}
          </div>

          {isWaitingForRelease ? (
            <div className="mb-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm font-bold text-blue-800">
              App-area tracking will activate when its permissions are published. Prior business actions are shown below.
            </div>
          ) : null}

          {!userId ? (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-800">
              This employee is not linked to an app account. Matching prior actions are based on their employee name.
            </div>
          ) : null}

          {isLoading && activityDayGroups.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
              <RefreshCw className="mx-auto h-6 w-6 animate-spin text-blue-600" />
              <p className="mt-3 text-sm font-bold text-slate-500">Loading activity…</p>
            </div>
          ) : errorMessage && !isWaitingForRelease && activityDayGroups.length === 0 ? (
            <div
              className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-bold text-red-700"
            >
              {errorMessage}
            </div>
          ) : activityDayGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 text-base font-black text-slate-800">
                No attributed activity yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm font-semibold leading-6 text-slate-500">
                Actions appear when saved records identify this employee or their linked app account.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activityDayGroups.map((dayGroup) => (
                <article
                  key={dayGroup.key}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
                    <div>
                      <p className="font-black text-slate-900">
                        {getActivityDayLabel(dayGroup.date)}
                      </p>
                      <p className="text-xs font-semibold text-slate-500">
                        {dayGroup.date.toLocaleDateString([], {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                    <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-black text-blue-700">
                      {dayGroup.actions.length + dayGroup.areas.length}{" "}
                      {dayGroup.actions.length + dayGroup.areas.length === 1
                        ? "update"
                        : "updates"}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {dayGroup.actions.map((action) => (
                      <div key={action.id} className="flex items-start gap-3 px-4 py-3.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                          <CheckCircle2 className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-black text-slate-900">
                            {action.title}
                          </p>
                          {action.detail ? (
                            <p className="mt-0.5 text-xs font-semibold text-slate-500">
                              {action.detail}
                            </p>
                          ) : null}
                          <p className="mt-1 text-[11px] font-black uppercase tracking-wide text-emerald-700">
                            {action.areaLabel} ·{" "}
                            {action.occurredAt.toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                    ))}
                    {dayGroup.areas.map((area) => (
                      <div key={area.key} className="flex items-center gap-3 px-4 py-3.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                          <Activity className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-black text-slate-900">
                            {area.label}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-slate-500">
                            Last used at {area.latestAt.toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-black text-slate-400">
                          {area.count} {area.count === 1 ? "visit" : "visits"}
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}

          <p className="mt-5 text-center text-xs font-semibold leading-5 text-slate-400">
            Prior actions appear when an existing record identifies this employee. App-area visits are tracked from this release forward.
          </p>
        </div>
      </section>
    </div>
  );
}
