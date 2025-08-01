import express from "express";

import { protectRoute } from "../middleware/auth.js";
import { getDashboardData } from "../controllers/dashboardController.js";

const router = express.Router();

router.get("/", protectRoute, getDashboardData);

export default router;
