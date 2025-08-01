import express from "express";
import { addRating, getUserRatings } from "../controllers/ratingController.js";
import { protectRoute } from "../middleware/auth.js";

const router = express.Router();

router.post("/add", protectRoute, addRating);
router.get("/:userId", protectRoute, getUserRatings);

export default router;
