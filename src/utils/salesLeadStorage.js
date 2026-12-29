import {
  collection,
  onSnapshot,
  setDoc,
  doc,
} from "firebase/firestore";
import { db } from "./firebase";

const STORAGE_KEY = "dispatch-cl-sales-leads";
const SALES_LEADS_COLLECTION = "salesLeads";

function getLocalLeads() {
  try {
    const savedLeads = localStorage.getItem(STORAGE_KEY);
    const parsedLeads = savedLeads ? JSON.parse(savedLeads) : [];

    return Array.isArray(parsedLeads) ? parsedLeads : [];
  } catch (error) {
    console.error("Unable to load sales leads:", error);
    return [];
  }
}

function saveLocalLeads(leads) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(leads));
  } catch (error) {
    console.error("Unable to save sales leads:", error);
  }
}

function sortLeads(leads) {
  return [...leads].sort(
    (firstLead, secondLead) =>
      new Date(secondLead.updatedAt || secondLead.createdAt || 0) -
      new Date(firstLead.updatedAt || firstLead.createdAt || 0),
  );
}

export function subscribeToSalesLeads(onLeads, onError) {
  if (!db) {
    onLeads(sortLeads(getLocalLeads()));
    return () => {};
  }

  return onSnapshot(
    collection(db, SALES_LEADS_COLLECTION),
    (snapshot) => {
      const leads = sortLeads(
        snapshot.docs.map((leadDoc) => ({
          id: leadDoc.id,
          ...leadDoc.data(),
        })),
      );

      saveLocalLeads(leads);
      onLeads(leads);
    },
    onError,
  );
}

export async function saveSalesLead(lead) {
  const currentLeads = getLocalLeads();
  const existingLead = currentLeads.find(
    (currentLead) => currentLead.id === lead.id,
  );
  const now = new Date().toISOString();
  const savedLead = {
    ...existingLead,
    ...lead,
    createdAt: existingLead?.createdAt || lead.createdAt || now,
    updatedAt: now,
  };
  const updatedLeads = sortLeads([
    savedLead,
    ...currentLeads.filter((currentLead) => currentLead.id !== savedLead.id),
  ]);

  if (db) {
    await setDoc(doc(db, SALES_LEADS_COLLECTION, savedLead.id), savedLead);
  }

  saveLocalLeads(updatedLeads);
  return updatedLeads;
}
