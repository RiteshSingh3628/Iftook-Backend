import express from "express";
import {
  // createMeeting,
  createNewMeeting,
  getMeetings,
  updateMeetingStatus,
  rejectCall,
  getCallStatus,
  createNewMeetingWithoutToken,
  getCurrentMeeting,
  initiateNormalCall,
  cancelMeeting,
  receiverLeftMeeting,
  acceptScheduledCall,
} from "../controllers/meetingController.js";
import { protectRoute } from "../middleware/auth.js";
import pkg from "agora-token";
const { RtcTokenBuilder, RtcRole } = pkg;

const router = express.Router();
const nocache = (_, resp, next) => {
  resp.header("Cache-Control", "private, no-cache, no-store, must-revalidate");
  resp.header("Expires", "-1");
  resp.header("Pragma", "no-cache");
  next();
};

const generateRTCToken = (req, resp) => {
  // Set response header
  resp.header("Access-Control-Allow-Origin", "*");

  // App credentials
  const appID = process.env.AGORA_APP_ID;
  const appCertificate = process.env.AGORA_APP_CERTIFICATE;

  // Get channel name
  const channelName = req.params.channel;
  if (!channelName) {
    return resp.status(400).json({ error: "channel is required" });
  }

  // Get UID
  let uid = req.params.uid;
  if (!uid || uid === "") {
    return resp.status(400).json({ error: "uid is required" });
  }

  // Get role
  let role;
  if (req.params.role === "publisher") {
    role = RtcRole.PUBLISHER;
  } else if (req.params.role === "audience") {
    role = RtcRole.SUBSCRIBER;
  } else {
    return resp.status(400).json({ error: "role is incorrect" });
  }

  // Get the expire time
  let expireTime = req.query.expiry;
  if (!expireTime || expireTime === "") {
    expireTime = 3600; // Default to 1 hour
  } else {
    expireTime = parseInt(expireTime, 10);
  }

  // Calculate privilege expire time
  const currentTime = Math.floor(Date.now() / 1000);
  const privilegeExpireTime = currentTime + expireTime;

  // Build the token
  let token;
  if (req.params.tokentype === "userAccount") {
    token = RtcTokenBuilder.buildTokenWithUserAccount(
      appID,
      appCertificate,
      channelName,
      uid,
      role,
      privilegeExpireTime
    );
  } else if (req.params.tokentype === "uid") {
    token = RtcTokenBuilder.buildTokenWithUid(
      appID,
      appCertificate,
      channelName,
      parseInt(uid),
      role,
      privilegeExpireTime
    );
  } else {
    return resp.status(400).json({ error: "token type is invalid" });
  }

  // Return the token
  return resp.json({ rtcToken: token, channelName });
};

// router.post("/create", protectRoute, createMeeting);
router.post("/create-meeting", protectRoute, createNewMeeting);
//Normal Meeting Call initiate withoput making new meeting
router.post("/initiateNormalCall", protectRoute, initiateNormalCall);
router.post(
  "/create-meeting-request",
  protectRoute,
  createNewMeetingWithoutToken
);
router.get("/:userId", protectRoute, getMeetings);
router.put("/:meetingId", protectRoute, updateMeetingStatus);
router.get("/:meetingId", protectRoute, getCurrentMeeting);
router.post("/accept/:meetingId", protectRoute, acceptScheduledCall);

router.get(
  "/rtc-token/generate/:tokentype/:channel/:role/:uid",
  nocache,
  generateRTCToken
);

// Call-related endpoints
router.post("/reject/:meetingId", protectRoute, rejectCall);
router.get("/status/:meetingId", protectRoute, getCallStatus);

router.delete("/:meetingId", protectRoute, cancelMeeting);
router.post("/:meetingId/receiver-left", protectRoute, receiverLeftMeeting);

export default router;
