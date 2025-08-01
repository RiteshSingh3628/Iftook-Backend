import express from "express";

import { protectRoute } from "../middleware/auth.js";
import { adminGetUserPosts,adminDeletePost } from "../controllers/adminActivityContorller.js";

const router = express.Router();

router.get("/:id", protectRoute, adminGetUserPosts);
router.delete("/:id", protectRoute, adminDeletePost);


export default router;
