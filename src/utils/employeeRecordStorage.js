import {
  collection,
  doc,
  onSnapshot,
  setDoc,
} from "firebase/firestore";
import { db } from "./firebase";
import { createId } from "./idHelpers";

const STORAGE_KEY = "dispatch-cl-employee-records";
const COLLECTION_NAME = "employeeRecords";

function getLocalRecords() {
  try {
    const savedRecords = localStorage.getItem(STORAGE_KEY);
    const parsedRecords = savedRecords ? JSON.parse(savedRecords) : [];

    return Array.isArray(parsedRecords) ? parsedRecords : [];
  } catch (error) {
    console.error("Unable to load employee records:", error);
    return [];
  }
}

function saveLocalRecords(records) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (error) {
    console.error("Unable to cache employee records:", error);
  }
}

function sortRecords(records) {
  return [...records].sort((firstRecord, secondRecord) => {
    const firstArchived = firstRecord.status === "archived" ? 1 : 0;
    const secondArchived = secondRecord.status === "archived" ? 1 : 0;

    if (firstArchived !== secondArchived) {
      return firstArchived - secondArchived;
    }

    return String(firstRecord.fullName || "").localeCompare(
      String(secondRecord.fullName || ""),
      undefined,
      { sensitivity: "base" },
    );
  });
}

function parseDateOnly(value) {
  const [year, month, day] = String(value || "")
    .split("-")
    .map(Number);

  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

function getDateInputValue(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getEmployeeReviewDate(startDate) {
  const parsedStartDate = parseDateOnly(startDate);

  if (!parsedStartDate) return "";
  parsedStartDate.setDate(parsedStartDate.getDate() + 90);
  return getDateInputValue(parsedStartDate);
}

function normalizeActor(actor) {
  return {
    id: String(actor?.id || actor?.uid || "").trim(),
    name: String(actor?.name || actor?.displayName || "").trim(),
    email: String(actor?.email || "").trim().toLowerCase(),
  };
}

function normalizeRecord(record, actor) {
  const now = new Date().toISOString();
  const cleanActor = normalizeActor(actor);
  const startDate = String(record.startDate || "").trim();
  const status = record.status === "archived" ? "archived" : "active";
  const benefits =
    record.benefits && typeof record.benefits === "object"
      ? record.benefits
      : {};

  return {
    id: String(record.id || createId()).trim(),
    fullName: String(record.fullName || "").trim(),
    appUserId: String(record.appUserId || "").trim(),
    appUserEmail: String(record.appUserEmail || "").trim().toLowerCase(),
    appUserDisplayName: String(record.appUserDisplayName || "").trim(),
    startDate,
    review90Date:
      getEmployeeReviewDate(startDate) ||
      String(record.review90Date || "").trim(),
    review90Notes: String(record.review90Notes || "").trim(),
    review90Completed: record.review90Completed === true,
    review90CompletedAt: String(record.review90CompletedAt || "").trim(),
    review90CompletedById: String(
      record.review90CompletedById || "",
    ).trim(),
    review90CompletedByName: String(
      record.review90CompletedByName || "",
    ).trim(),
    review90CompletedByEmail: String(
      record.review90CompletedByEmail || "",
    ).trim(),
    reviewNotificationEnabled: record.reviewNotificationEnabled !== false,
    anniversaryNotificationEnabled:
      record.anniversaryNotificationEnabled !== false,
    benefits: {
      medical: benefits.medical === true,
      dental: benefits.dental === true,
      vision: benefits.vision === true,
      lifeInsurance: benefits.lifeInsurance === true,
      disability: benefits.disability === true,
      retirement401k: benefits.retirement401k === true,
      hsaFsa: benefits.hsaFsa === true,
    },
    benefitsStartDate: String(record.benefitsStartDate || "").trim(),
    benefitsNotes: String(record.benefitsNotes || "").trim(),
    status,
    departureDate:
      status === "archived" ? String(record.departureDate || "").trim() : "",
    departureType:
      status === "archived" ? String(record.departureType || "left").trim() : "",
    departureNotes:
      status === "archived" ? String(record.departureNotes || "").trim() : "",
    createdAt: String(record.createdAt || now),
    createdById: String(record.createdById || cleanActor.id).trim(),
    createdByName: String(record.createdByName || cleanActor.name).trim(),
    createdByEmail: String(record.createdByEmail || cleanActor.email).trim(),
    updatedAt: now,
    updatedById: cleanActor.id,
    updatedByName: cleanActor.name,
    updatedByEmail: cleanActor.email,
  };
}

export function subscribeToEmployeeRecords(onRecords, onError) {
  const localRecords = sortRecords(getLocalRecords());
  onRecords(localRecords);

  if (!db) return () => {};

  return onSnapshot(
    collection(db, COLLECTION_NAME),
    (recordsSnapshot) => {
      const records = sortRecords(
        recordsSnapshot.docs.map((recordDoc) => ({
          id: recordDoc.id,
          ...recordDoc.data(),
        })),
      );

      saveLocalRecords(records);
      onRecords(records);
    },
    onError,
  );
}

export async function saveEmployeeRecord(record, actor) {
  const cleanRecord = normalizeRecord(record, actor);
  const currentRecords = getLocalRecords();
  const updatedRecords = sortRecords([
    cleanRecord,
    ...currentRecords.filter(
      (savedRecord) => savedRecord.id !== cleanRecord.id,
    ),
  ]);

  if (db) {
    await setDoc(
      doc(db, COLLECTION_NAME, cleanRecord.id),
      cleanRecord,
    );
  }

  saveLocalRecords(updatedRecords);
  return cleanRecord;
}
