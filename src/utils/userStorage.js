import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { auth, db } from "./firebase";

const USERS_COLLECTION = "users";
const USER_ACTIVITY_COLLECTION = "activity";

let lastRecordedActivity = {
  userId: "",
  pageId: "",
  recordedAt: 0,
};

function getUserProfileFromDoc(userDoc) {
  return {
    id: userDoc.id,
    ...userDoc.data(),
  };
}

export async function ensureUserProfile(user, superAdminEmails = []) {
  if (!db || !user) {
    return null;
  }

  const email = user.email || "";
  const normalizedEmail = email.toLowerCase();
  const isSuperAdmin = superAdminEmails.includes(normalizedEmail);
  const userRef = doc(db, USERS_COLLECTION, user.uid);
  const userSnapshot = await getDoc(userRef);
  const now = new Date().toISOString();

  if (userSnapshot.exists()) {
    const savedProfile = userSnapshot.data();
    const defaultViewUpdate =
      isSuperAdmin &&
      (!savedProfile.workView || savedProfile.workView === "operations")
        ? { workView: "main" }
        : {};
    const superAdminUpdates = isSuperAdmin
      ? {
          role: "superAdmin",
          status: "approved",
          approvedAt:
            savedProfile.approvedAt || now,
          approvedBy:
            savedProfile.approvedBy || "system",
        }
      : {};
    const displayName = savedProfile.displayName || user.displayName || "";

    await updateDoc(userRef, {
      email,
      displayName,
      photoURL: user.photoURL || "",
      lastLoginAt: now,
      updatedAt: now,
      ...defaultViewUpdate,
      ...superAdminUpdates,
    });

    return {
      id: userSnapshot.id,
      ...savedProfile,
      email,
      displayName,
      photoURL: user.photoURL || "",
      lastLoginAt: now,
      updatedAt: now,
      ...defaultViewUpdate,
      ...superAdminUpdates,
    };
  }

  const profile = {
    uid: user.uid,
    email,
    displayName: user.displayName || "",
    photoURL: user.photoURL || "",
    role: isSuperAdmin ? "superAdmin" : "pending",
    status: isSuperAdmin ? "approved" : "pending",
    employeeActive: true,
    driverName: "",
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
    approvedAt: isSuperAdmin ? now : null,
    approvedBy: isSuperAdmin ? "system" : "",
    ...(isSuperAdmin ? { workView: "main" } : {}),
  };

  await setDoc(userRef, profile);

  return {
    id: user.uid,
    ...profile,
  };
}

export function subscribeToUserProfile(uid, onProfile, onError) {
  if (!db || !uid) {
    onProfile(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, USERS_COLLECTION, uid),
    (userSnapshot) => {
      onProfile(
        userSnapshot.exists()
          ? getUserProfileFromDoc(userSnapshot)
          : null,
      );
    },
    onError,
  );
}

export function subscribeToUsers(onUsers, onError) {
  if (!db) {
    onUsers([]);
    return () => {};
  }

  const usersQuery = query(
    collection(db, USERS_COLLECTION),
    orderBy("createdAt", "desc"),
  );

  return onSnapshot(
    usersQuery,
    (usersSnapshot) => {
      onUsers(usersSnapshot.docs.map(getUserProfileFromDoc));
    },
    onError,
  );
}

export async function recordUserActivity(userId, activity) {
  if (!db || !userId || !activity?.pageId) {
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const pageId = String(activity.pageId);
  const pageLabel = String(activity.pageLabel || pageId);
  const isRecentDuplicate =
    lastRecordedActivity.userId === userId &&
    lastRecordedActivity.pageId === pageId &&
    now.getTime() - lastRecordedActivity.recordedAt < 60_000;

  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    lastUsedAt: nowIso,
    lastUsedPage: pageId,
    lastUsedPageLabel: pageLabel,
    updatedAt: nowIso,
  });

  if (isRecentDuplicate) {
    return;
  }

  await addDoc(
    collection(db, USERS_COLLECTION, userId, USER_ACTIVITY_COLLECTION),
    {
      type: "page_view",
      action: "Used",
      pageId,
      pageLabel,
      occurredAt: nowIso,
    },
  );

  lastRecordedActivity = {
    userId,
    pageId,
    recordedAt: now.getTime(),
  };
}

export async function touchUserActivity(userId, activity = {}) {
  if (!db || !userId) {
    return;
  }

  const nowIso = new Date().toISOString();
  const updates = {
    lastUsedAt: nowIso,
    updatedAt: nowIso,
  };

  if (activity.pageId) {
    updates.lastUsedPage = String(activity.pageId);
  }

  if (activity.pageLabel) {
    updates.lastUsedPageLabel = String(activity.pageLabel);
  }

  await updateDoc(doc(db, USERS_COLLECTION, userId), updates);
}

export function subscribeToUserActivity(userId, onActivity, onError) {
  if (!db || !userId) {
    onActivity([]);
    return () => {};
  }

  const activityQuery = query(
    collection(db, USERS_COLLECTION, userId, USER_ACTIVITY_COLLECTION),
    orderBy("occurredAt", "desc"),
    limit(250),
  );

  return onSnapshot(
    activityQuery,
    (activitySnapshot) => {
      onActivity(
        activitySnapshot.docs.map((activityDoc) => ({
          id: activityDoc.id,
          ...activityDoc.data(),
        })),
      );
    },
    onError,
  );
}

export async function updateUserProfile(userId, updates) {
  if (!db) {
    return;
  }

  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    ...updates,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteSupplierAccount(userId) {
  if (!db || !auth?.currentUser || !userId) {
    throw new Error("The supplier account could not be deleted.");
  }

  const requestRef = await addDoc(
    collection(db, "supplierAccountDeletionRequests"),
    {
      targetUserId: userId,
      createdBy: auth.currentUser.uid,
      status: "pending",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  );

  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    const timeoutId = window.setTimeout(() => {
      unsubscribe();
      reject(
        new Error(
          "Supplier deletion is taking longer than expected. Refresh User Access to check whether the account was removed.",
        ),
      );
    }, 120000);

    unsubscribe = onSnapshot(
      requestRef,
      (requestSnapshot) => {
        const requestData = requestSnapshot.data();
        if (requestData?.status === "completed") {
          window.clearTimeout(timeoutId);
          unsubscribe();
          resolve(requestData);
        } else if (requestData?.status === "failed") {
          window.clearTimeout(timeoutId);
          unsubscribe();
          reject(
            new Error(
              requestData.error || "The supplier account could not be deleted.",
            ),
          );
        }
      },
      (snapshotError) => {
        window.clearTimeout(timeoutId);
        unsubscribe();
        reject(snapshotError);
      },
    );
  });
}
