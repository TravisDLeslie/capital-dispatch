export function getFirebaseErrorMessage(error) {
  const errorCode = error?.code || "";
  const errorMessage = error?.message || "";

  if (errorCode === "permission-denied") {
    return "Firebase denied access. Publish the latest Firestore rules, including the sales leads collection, and make sure your user is approved for Sales access.";
  }

  if (errorCode === "failed-precondition") {
    return "Firestore is not ready for this request. Make sure the Firestore database has been created in Firebase Console.";
  }

  if (errorCode === "not-found") {
    return "Firestore could not find the database. Create the Firestore database in Firebase Console for this project.";
  }

  if (errorCode === "unavailable") {
    return "Firebase is temporarily unavailable or this browser cannot reach it. Check the internet connection and try again.";
  }

  if (errorCode === "unauthenticated") {
    return "Firebase requires sign-in for this action. Update Firestore rules or add authentication.";
  }

  if (
    errorMessage.toLowerCase().includes("maximum size") ||
    errorMessage.toLowerCase().includes("entity too large")
  ) {
    return "That save has too many large photos for Firestore. Remove a couple photos or retake fewer wide photos, then try again.";
  }

  return errorMessage
    ? `Firebase error: ${errorMessage}`
    : "Unable to reach Firebase. Check the Firebase project, Firestore database, and rules.";
}
