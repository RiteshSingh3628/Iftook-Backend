import { SupportModel } from "../models/SupportModel.js";
import emailService from "../services/email_service.js";

// User: Create a support ticket
export const createSupportTicket = async (req, res) => {
    try {
        const { email, query } = req.body;
        if (!email || !query) {
            return res.status(400).json({ message: "Email and query are required." });
        }
        const ticket = await SupportModel.create({ email, query });
        // Send email to user
        await emailService.sendEmail(
            email,
            "Support Ticket Raised",
            `<p>Your support ticket has been received. Our team will get back to you soon.<br/>Ticket ID: ${ticket._id}</p>`
        );
        res.status(201).json({ message: "Support ticket created successfully.", ticket });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Admin: Get all support tickets
export const getAllSupportTickets = async (req, res) => {
    try {
        const tickets = await SupportModel.find().sort({ created_at: -1 });
        res.status(200).json(tickets);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Admin: Update ticket status and note
export const updateSupportTicket = async (req, res) => {
    try {
        const { ticketId } = req.params;
        const { status, note } = req.body;
        const ticket = await SupportModel.findById(ticketId);
        if (!ticket) {
            return res.status(404).json({ message: "Ticket not found." });
        }
        if (status) ticket.status = status;
        if (note) ticket.note = note;
        await ticket.save();
        // Send email to user if processed
        if (status === "processed") {
            await emailService.sendEmail(
                ticket.email,
                "Support Ticket Processed",
                `<p>Your support ticket (ID: ${ticket._id}) has been processed. Note: ${note || ""}</p>`
            );
        }
        res.status(200).json({status:true, message: "Ticket updated successfully."});
    } catch (error) {
        res.status(500).json({status:false, message: error.message });
    }
};

// Admin/User: Get a single ticket by ID
export const getSupportTicketById = async (req, res) => {
    try {
        const { ticketId } = req.params;
        const ticket = await SupportModel.findById(ticketId);
        if (!ticket) {
            return res.status(404).json({ message: "Ticket not found." });
        }
        res.status(200).json({ ticket });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}; 