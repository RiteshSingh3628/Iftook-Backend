import express from "express";
import {
    createSupportTicket,
    getAllSupportTickets,
    updateSupportTicket,
    getSupportTicketById
} from "../controllers/supportController.js";
import { protectRoute } from "../middleware/auth.js";


const router = express.Router();

// User: Create a support ticket
router.post("/", createSupportTicket);

// Admin: Get all tickets
router.get("/",protectRoute, getAllSupportTickets);

// Admin: Update ticket status/note
router.patch("/:ticketId",protectRoute, updateSupportTicket);

// Admin/User: Get a single ticket by ID
router.get("/:ticketId",protectRoute, getSupportTicketById);

export default router; 