import pkg from "agora-token";
const { RtcTokenBuilder, RtcRole } = pkg;

export const generateToken = (channelName, uid) => {
  const appID = process.env.AGORA_APP_ID;
  const appCertificate = process.env.AGORA_APP_CERTIFICATE;

  if (!appID || !appCertificate) {
    throw new Error("Agora credentials missing");
  }

  // Current timestamp in seconds
  const currentTimestamp = Math.floor(Date.now() / 1000);

  // Token expires in 24 hours
  const privilegeExpiresTs = currentTimestamp + 24 * 3600;

  try {
    // Generate token with full privileges
    const token = RtcTokenBuilder.buildTokenWithUid(
      appID,
      appCertificate,
      channelName,
      0, // Always use 0 for consistency
      RtcRole.PUBLISHER,
      privilegeExpiresTs,
      privilegeExpiresTs
    );

    console.log(`Generated token for channel ${channelName}`);
    console.log(`Token expiry: ${new Date(privilegeExpiresTs * 1000)}`);

    return token;
  } catch (error) {
    console.error("Token generation failed:", error);
    throw error;
  }
};
