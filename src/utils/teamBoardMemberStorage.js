import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import { createId } from "./idHelpers";

const STORAGE_KEY = "dispatch-cl-team-board-members";
const COLLECTION_NAME = "yardTeamMembers";
const VALID_ROLES = new Set(["driver", "yard", "both"]);

function getLocalMembers() {
  try {
    const savedMembers = localStorage.getItem(STORAGE_KEY);
    const parsedMembers = savedMembers ? JSON.parse(savedMembers) : [];
    return Array.isArray(parsedMembers) ? parsedMembers : [];
  } catch (error) {
    console.error("Unable to load Team Board members:", error);
    return [];
  }
}

function saveLocalMembers(members) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(members));
  } catch (error) {
    console.error("Unable to cache Team Board members:", error);
  }
}

function sortMembers(members) {
  return [...members].sort((firstMember, secondMember) =>
    String(firstMember.fullName || "").localeCompare(
      String(secondMember.fullName || ""),
      undefined,
      { sensitivity: "base" },
    ),
  );
}

function normalizeActor(actor) {
  return {
    id: String(actor?.id || actor?.uid || "").trim(),
    name: String(actor?.name || actor?.displayName || "").trim(),
    email: String(actor?.email || "").trim().toLowerCase(),
  };
}

function normalizeMember(member, actor) {
  const now = new Date().toISOString();
  const cleanActor = normalizeActor(actor);
  const requestedRole = String(member?.teamBoardRole || "").trim();

  return {
    id: String(member?.id || createId()).trim(),
    fullName: String(member?.fullName || "").trim(),
    teamBoardRole: VALID_ROLES.has(requestedRole) ? requestedRole : "yard",
    isActive: member?.isActive !== false,
    createdAt: String(member?.createdAt || now),
    createdById: String(member?.createdById || cleanActor.id).trim(),
    createdByName: String(member?.createdByName || cleanActor.name).trim(),
    createdByEmail: String(member?.createdByEmail || cleanActor.email).trim(),
    updatedAt: now,
    updatedById: cleanActor.id,
    updatedByName: cleanActor.name,
    updatedByEmail: cleanActor.email,
  };
}

export function subscribeToTeamBoardMembers(onMembers, onError) {
  const localMembers = sortMembers(getLocalMembers());
  onMembers(localMembers);

  if (!db) return () => {};

  return onSnapshot(
    collection(db, COLLECTION_NAME),
    (membersSnapshot) => {
      const members = sortMembers(
        membersSnapshot.docs.map((memberDoc) => ({
          id: memberDoc.id,
          ...memberDoc.data(),
        })),
      );
      saveLocalMembers(members);
      onMembers(members);
    },
    onError,
  );
}

export async function saveTeamBoardMember(member, actor) {
  const cleanMember = normalizeMember(member, actor);
  const currentMembers = getLocalMembers();
  const updatedMembers = sortMembers([
    cleanMember,
    ...currentMembers.filter(
      (savedMember) => savedMember.id !== cleanMember.id,
    ),
  ]);

  if (db) {
    await setDoc(
      doc(db, COLLECTION_NAME, cleanMember.id),
      cleanMember,
    );
  }

  saveLocalMembers(updatedMembers);
  return cleanMember;
}

export async function hideTeamBoardMember(member, actor) {
  return saveTeamBoardMember(
    {
      ...member,
      isActive: false,
    },
    actor,
  );
}
