import axios from "axios";
import { GoogleAuth } from "google-auth-library";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Read service account key from file
const serviceAccountKeyPath = join(__dirname, "../utils/iftook-flutter-d31ddcbcef6f.json");
const serviceAccountKey = JSON.parse(readFileSync(serviceAccountKeyPath, "utf8"));

const PROJECT_ID = serviceAccountKey.project_id;
const FCM_URL = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;

const getAccessToken = async () => {
  try {
    const auth = new GoogleAuth({
      credentials: serviceAccountKey,
      scopes: ["https://www.googleapis.com/auth/firebase.messaging"],
    });

    const client = await auth.getClient();
    const accessToken = await client.getAccessToken();
    return accessToken.token;
  } catch (error) {
    console.error("Error getting access token:", error);
    throw new Error("Failed to get FCM access token");
  }
};

export const sendNotification = async (token, title, body, data) => {
  try {
    const accessToken = await getAccessToken();

    // Ensure all call-related data is properly stringified
    const notificationMessage = {
      message: {
        token: token,
        notification: {
          title: title,
          body: body,
        },
        data: {
          ...Object.fromEntries(
            Object.entries(data || {}).map(([key, value]) => [
              key,
              String(value ?? ""),
            ])
          ),
          // Explicitly add required call data
          meetingId: String(data.meetingId || ""),
          channelName: String(data.channelName || ""),
          token: String(data.token || ""),
          type: String(data.type || "voice"),
          isVideo: String(Boolean(data.isVideo)),
          callerId: String(data.callerId || ""),
          callerName: String(data.callerName || "Someone"),
          callerProfilePicture: String(data.callerProfilePicture || ""),
          callerImage: String(
            data.callerImage || data.callerProfilePicture || ""
          ),
          duration: String(data.duration || "30"),
          callRate: String(data.callRate || "0"),
          // Add additional information
          meetingType: String(data.meetingType || "regularMeeting"),
          isInstatalk: String(Boolean(data.isInstatalk)),
          action: String(data.action || ""),
          requestType: String(data.requestType || ""),
        },
        android: {
          priority: "high",
          notification: {
            channel_id: "calls",
            icon: "@drawable/ic_notification",
            sound: "default",
          },
        },
        apns: {
          payload: {
            aps: {
              "content-available": 1,
              sound: "default",
              badge: 1,
            },
            callData: data,
          },
        },
      },
    };

    // Add retry logic for FCM request
    const maxRetries = 3;
    let retryCount = 0;
    let lastError;

    while (retryCount < maxRetries) {
      try {
        const response = await axios.post(FCM_URL, notificationMessage, {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          timeout: 10000, // 10 second timeout
        });

        if (response.status === 200) {
          return true;
        }
      } catch (error) {
        lastError = error;
        retryCount++;
        if (retryCount < maxRetries) {
          // Wait before retrying (exponential backoff)
          await new Promise((resolve) =>
            setTimeout(resolve, Math.pow(2, retryCount) * 1000)
          );
          continue;
        }
      }
    }

    // If we get here, all retries failed
    console.error(
      "Error sending notification after retries:",
      lastError?.response?.data || lastError?.message
    );
    return false;
  } catch (error) {
    console.error(
      "Error in sendNotification:",
      error.response?.data || error.message
    );
    return false;
  }
};
