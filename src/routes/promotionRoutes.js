import express from "express";
import {
  getPromotionPackages,
  purchasePromotion,
  getUserPromotion,
  getPromotionHistory,
  cancelPromotion,
  getPromotedUsers,
  updatePromotionStats,
  createPromotionPackage,
  updatePromotionPackage,
  deletePromotionPackage,
  getAllPromotionPackages,
} from "../controllers/promotionController.js";
import { protectRoute } from "../middleware/auth.js";

const router = express.Router();

// User: Get available (active) promotion packages
router.get("/packages", protectRoute, getPromotionPackages);

// Admin: Get all promotion packages (including inactive)
router.get('/admin/packages',protectRoute, getAllPromotionPackages);

// Purchase promotion package (now expects { packageId })
router.post("/purchase/:packageId", protectRoute, purchasePromotion);

// Get user's active promotion
router.get("/user/active", protectRoute, getUserPromotion);

// Get user's promotion history
router.get("/user/history", protectRoute, getPromotionHistory);

// Cancel active promotion
router.put("/cancel/:promotionId", protectRoute, cancelPromotion);

// Get promoted users for discovery
router.get("/users", protectRoute, getPromotedUsers);

// Update promotion stats (views/interactions)
router.post("/stats", protectRoute, updatePromotionStats);

// Admin routes for managing promotion packages
// (Assume adminAuth middleware is available. Replace with actual admin middleware if needed)
// import adminAuth from '../middleware/adminAuth';

router.post('/packages', protectRoute, createPromotionPackage);
router.patch('/packages/:id', protectRoute, updatePromotionPackage);
router.delete('/packages/:id',protectRoute, deletePromotionPackage);

export default router; 