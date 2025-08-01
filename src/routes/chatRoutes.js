import express from "express";
import { createOrGetChatRoom, getAllChatDashboardData, getAllChatrooms, getAllMsgsOfChatRoom, getUserChatRooms, sendMessage } from "../controllers/chatController.js";
import { protectRoute } from "../middleware/auth.js";

const router = express.Router();

router.post("/", createOrGetChatRoom);
router.get("/", getAllChatrooms);
router.get("/:userId", getUserChatRooms);
router.get("/dashboard/all", getAllChatDashboardData)
router.post('/message/send', protectRoute, sendMessage);
router.get('/:chatRoomId/messages', protectRoute, getAllMsgsOfChatRoom);

export default router;
