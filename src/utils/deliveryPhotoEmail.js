import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

export async function sendDeliveryPhotoEmail({ deliveryIds, toEmail, message }) {
  if (!functions) {
    throw new Error("Email delivery photos is unavailable until Firebase is configured.");
  }

  const sendEmail = httpsCallable(functions, "sendDeliveryPhotoEmail");
  try {
    const response = await sendEmail({ deliveryIds, toEmail, message });
    return response.data;
  } catch (error) {
    const code = String(error?.code || "").toLowerCase();
    const errorMessage = String(error?.message || "").trim();

    if (code === "functions/internal" || errorMessage.toLowerCase() === "internal") {
      throw new Error(
        "The photo email service is not available yet. Firebase Functions may need to be deployed or configured.",
      );
    }

    throw error;
  }
}

export async function getDeliveryPhotoEmailHistory(deliveryIds) {
  if (!functions) {
    throw new Error("Email delivery history is unavailable until Firebase is configured.");
  }

  const getHistory = httpsCallable(functions, "getDeliveryPhotoEmailHistory");
  const response = await getHistory({ deliveryIds });
  return Array.isArray(response.data?.history) ? response.data.history : [];
}
