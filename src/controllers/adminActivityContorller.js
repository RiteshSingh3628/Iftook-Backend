import Post from "../models/activityModel.js";
import User from "../models/User.js";

// Fetch all posts by a specific user (admin only)
export const adminGetUserPosts = async (req, res) => {
  try {
    const admin = await User.findById(req.user._id);
    if (!admin || admin.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "Not authorized to access this route",
      });
    }
    const { id } = req.params;
    console.log("user id:",id)
    const posts = await Post.find({userId:id}).sort({ createdAt: -1 });
    return res.status(200).json({ success: true, posts });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Delete any post by postId (admin only)
export const adminDeletePost = async (req, res) => {
  try {
    const admin = await User.findById(req.user._id);
    if (!admin || admin.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "Not authorized to access this route",
      });
    }
    const { id } = req.params;
    const deleted = await Post.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Post not found" });
    }
    return res.status(200).json({ success: true, message: "Post deleted successfully" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
