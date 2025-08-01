import express from "express";
import {
  createPost,
  getPosts,
  getPostById,
  updatePost,
  deletePost,
  likePost,
  unlikePost,
  addComment,
  deleteComment,
} from "../controllers/activityController.js";
import { protectRoute } from "../middleware/auth.js";

const router = express.Router();

router.route("/").post(protectRoute, createPost).get(getPosts);

router
  .route("/:id")
  .get(getPostById)
  .put(protectRoute, updatePost)
  .delete(protectRoute, deletePost);

router.route("/:id/like").post(protectRoute, likePost);
router.route("/:id/unlike").post(protectRoute, unlikePost);

// Routes for comments
router.route("/:id/comments").post(protectRoute, addComment);

router.route("/:id/comments/:commentId").delete(protectRoute, deleteComment);

export default router;
