import pkg from "agora-token";
const { RtcTokenBuilder, RtcRole } = pkg;
import dotenv from "dotenv";

dotenv.config();

export const createAgoraToken = (channelName, uid) => {
  const appID = process.env.AGORA_APP_ID;
  const appCertificate = process.env.AGORA_APP_CERTIFICATE;

  if (!appID || !appCertificate) {
    throw new Error(
      "Agora App ID or App Certificate is missing in environment variables."
    );
  }

  // Convert string uid to numeric uid for Agora
  let finalUid;
  if (uid && typeof uid === "string") {
    // Create a numeric hash from the string uid
    finalUid = parseInt(uid.substring(0, 8), 16) % 100000;
  } else {
    finalUid = 0;
  }

  const role = RtcRole.PUBLISHER;
  const expirationTimeInSeconds = 3600;
  const privilegeExpirationInSecond = 3600;

  try {
    const token = RtcTokenBuilder.buildTokenWithUid(
      appID,
      appCertificate,
      channelName,
      finalUid,
      role,
      expirationTimeInSeconds,
      privilegeExpirationInSecond
    );
    return token;
  } catch (error) {
    console.error("Error generating Agora token:", error);
    throw new Error("Failed to generate Agora token.");
  }
};
