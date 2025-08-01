import express from "express";
import {
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  getFriendRequests,
  getFriendsList,
  removeFriend,
  getSentFriendRequests,
  deleteSentRequest,
  checkFriendshipStatus,
} from "../controllers/friendController.js";
import { protectRoute } from "../middleware/auth.js";

const router = express.Router();

router.post("/requests/send", protectRoute, sendFriendRequest); // Send a friend request
router.put("/requests/accept/:requestId", protectRoute, acceptFriendRequest); // Accept friend request
router.put("/requests/reject/:requestId", protectRoute, rejectFriendRequest); // Reject friend request
router.get("/requests/sent/:userId", protectRoute, getSentFriendRequests); // Get pending requests
router.get("/requests/:userId", protectRoute, getFriendRequests); // Get pending requests
router.get("/list/:userId", protectRoute, getFriendsList); // Get friends list
router.delete("/remove/:userId/:friendId", protectRoute, removeFriend); // Remove friend
router.delete("/requests/delete/:requestId", protectRoute, deleteSentRequest); // Delete Sent Friend Request
router.get(
  "/check-status/:userId/:otherUserId",
  protectRoute,
  checkFriendshipStatus
); // Check friendship status

export default router;
