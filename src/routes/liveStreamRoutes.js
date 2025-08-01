import express from "express";
import { protectRoute } from "../middleware/auth.js";
import {
  startLiveStream,
  endLiveStream,
  getActiveLiveStreams,
  joinLiveStream,
  leaveLiveStream,
  subscribeToCreator,
  getUserActiveLiveStream,
  getUserSubscriptions,
  getViewerCount,
} from "../controllers/liveStreamController.js";

const router = express.Router();

// Live stream management
router.post("/start", protectRoute, startLiveStream);
router.put("/end/:liveStreamId", protectRoute, endLiveStream);
router.get("/active", protectRoute, getActiveLiveStreams);

// Stream participation
router.post("/join/:liveStreamId", protectRoute, joinLiveStream);
router.post("/leave/:liveStreamId", protectRoute, leaveLiveStream);
router.get("/viewers/:liveStreamId", protectRoute, getViewerCount);

// User-related endpoints
router.post("/subscribe/:creatorId", protectRoute, subscribeToCreator);
router.get("/user/:userId", protectRoute, getUserActiveLiveStream);
router.get("/subscriptions", protectRoute, getUserSubscriptions);

export default router;
