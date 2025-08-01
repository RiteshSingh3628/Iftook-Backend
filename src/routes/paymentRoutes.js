import express from "express";
import { protectRoute } from "../middleware/auth.js";
import {
  createPayment,
  fetchAllPayments,
  getUserTransactions,
  initiateTransferToBank,
  checkTransferStatus,
  verifyPayment,
  handlePaymentRedirect,
  handlePaymentWebhook,
  createPaymentEntry,
  updatePaymentStatusAndWallet,
  addMoneyToWalletFromPayment,
  checkAndUpdatePaymentStatus,
  adminUpdatePaymentStatus,
  adminUpdateNote,
} from "../controllers/paymentController.js";

const router = express.Router();

router.post("/create", protectRoute, createPayment);
router.get("/all/:id", protectRoute, getUserTransactions);
router.get("/all", protectRoute, fetchAllPayments);
router.post("/transfer-to-bank", protectRoute, initiateTransferToBank);
router.post("/transfer-status", protectRoute, checkTransferStatus);
router.get("/verify/:merchantReferenceId", protectRoute, verifyPayment);
router.get("/redirect/:status", protectRoute, handlePaymentRedirect);
router.post("/webhook", handlePaymentWebhook);

// New routes for frontend-initiated payments
router.post("/create-entry", protectRoute, createPaymentEntry);
router.post("/update-status", protectRoute, updatePaymentStatusAndWallet);
router.post("/add-to-wallet", protectRoute, addMoneyToWalletFromPayment);
router.post("/check-status", protectRoute, checkAndUpdatePaymentStatus);
router.patch("/changePaymentStatus/:paymentId", protectRoute, adminUpdatePaymentStatus);
router.patch("/changeNote/:noteId", protectRoute, adminUpdateNote);


// admin payment routes


export default router;
