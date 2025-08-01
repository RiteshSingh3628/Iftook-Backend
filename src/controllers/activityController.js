import asyncHandler from "express-async-handler";
import Post from "../models/activityModel.js"; // Assuming activityModel.js now exports Post
// import User from "../models/userModel.js"; // Needed for validating user existence for likes/comments

// @desc    Create a new post
// @route   POST /api/posts
// @access  Private
const createPost = asyncHandler(async (req, res) => {
  const { photo, caption } = req.body;
  const userId = req.user._id; // Assuming req.user is populated by auth middleware

  if (!photo) {
    res.status(400);
    throw new Error("Photo is required for a post.");
  }

  const post = new Post({
    userId,
    photo,
    caption,
  });

  const createdPost = await post.save();
  res.status(201).json(createdPost);
});

// @desc    Get all posts
// @route   GET /api/posts
// @access  Public
const getPosts = asyncHandler(async (req, res) => {
  // Basic pagination (optional, can be enhanced)
  const pageSize = 10;
  const page = Number(req.query.pageNumber) || 1;

  const count = await Post.countDocuments();
  const posts = await Post.find({})
    .populate("userId", "name profilePicture") // Populate user details
    .populate("comments.user", "name profilePicture") // Populate commenter details
    .sort({ createdAt: -1 })
    .limit(pageSize)
    .skip(pageSize * (page - 1));

  res.json({ posts, page, pages: Math.ceil(count / pageSize) });
});

// @desc    Get a single post by ID
// @route   GET /api/posts/:id
// @access  Public
const getPostById = asyncHandler(async (req, res) => {
  const post = await Post.findById(req.params.id)
    .populate("userId", "name profilePicture")
    .populate("comments.user", "name profilePicture");

  if (post) {
    res.json(post);
  } else {
    res.status(404);
    throw new Error("Post not found");
  }
});

// @desc    Update a post
// @route   PUT /api/posts/:id
// @access  Private
const updatePost = asyncHandler(async (req, res) => {
  const { caption } = req.body;
  const post = await Post.findById(req.params.id);

  if (post) {
    // Check if the logged-in user is the owner of the post
    if (post.userId.toString() !== req.user._id.toString()) {
      res.status(401);
      throw new Error("User not authorized to update this post");
    }

    post.caption = caption || post.caption;
    // Add other fields to update as needed, e.g., post.photo

    const updatedPost = await post.save();
    res.json(updatedPost);
  } else {
    res.status(404);
    throw new Error("Post not found");
  }
});

// @desc    Delete a post
// @route   DELETE /api/posts/:id
// @access  Private
const deletePost = asyncHandler(async (req, res) => {
  const post = await Post.findById(req.params.id);

  if (post) {
    // Check if the logged-in user is the owner of the post or an admin
    if (
      post.userId.toString() !== req.user._id.toString() &&
      req.user.role !== "admin"
    ) {
      res.status(401);
      throw new Error("User not authorized to delete this post");
    }
    await post.deleteOne(); // or post.remove() for older mongoose versions
    res.json({ message: "Post removed" });
  } else {
    res.status(404);
    throw new Error("Post not found");
  }
});

// @desc    Like a post
// @route   POST /api/posts/:id/like
// @access  Private
const likePost = asyncHandler(async (req, res) => {
  const post = await Post.findById(req.params.id);
  const userId = req.user._id;

  if (post) {
    if (post.likes.includes(userId)) {
      res.status(400);
      throw new Error("Post already liked");
    }
    post.likes.push(userId);
    await post.save();
    res.json({ message: "Post liked", likes: post.likes });
  } else {
    res.status(404);
    throw new Error("Post not found");
  }
});

// @desc    Unlike a post
// @route   POST /api/posts/:id/unlike
// @access  Private
const unlikePost = asyncHandler(async (req, res) => {
  const post = await Post.findById(req.params.id);
  const userId = req.user._id;

  if (post) {
    if (!post.likes.includes(userId)) {
      res.status(400);
      throw new Error("Post not yet liked");
    }
    post.likes = post.likes.filter(
      (likeId) => likeId.toString() !== userId.toString()
    );
    await post.save();
    res.json({ message: "Post unliked", likes: post.likes });
  } else {
    res.status(404);
    throw new Error("Post not found");
  }
});

// @desc    Add a comment to a post
// @route   POST /api/posts/:id/comments
// @access  Private
const addComment = asyncHandler(async (req, res) => {
  const { text } = req.body;
  const postId = req.params.id;
  const userId = req.user._id;

  if (!text) {
    res.status(400);
    throw new Error("Comment text is required");
  }

  const post = await Post.findById(postId);

  if (post) {
    const comment = {
      user: userId,
      text,
      createdAt: new Date(),
    };
    post.comments.push(comment);
    await post.save();
    // Populate user details for the new comment before sending response
    const populatedPost = await Post.findById(postId).populate(
      "comments.user",
      "name profilePicture"
    );
    res.status(201).json(populatedPost.comments);
  } else {
    res.status(404);
    throw new Error("Post not found");
  }
});

// @desc    Delete a comment from a post
// @route   DELETE /api/posts/:id/comments/:commentId
// @access  Private
const deleteComment = asyncHandler(async (req, res) => {
  const postId = req.params.id;
  const commentId = req.params.commentId;
  const userId = req.user._id;

  const post = await Post.findById(postId);

  if (post) {
    const comment = post.comments.find((c) => c._id.toString() === commentId);

    if (!comment) {
      res.status(404);
      throw new Error("Comment not found");
    }

    // Check if the logged-in user is the owner of the comment or the post owner or an admin
    if (
      comment.user.toString() !== userId.toString() &&
      post.userId.toString() !== userId.toString() &&
      req.user.role !== "admin"
    ) {
      res.status(401);
      throw new Error("User not authorized to delete this comment");
    }

    post.comments = post.comments.filter((c) => c._id.toString() !== commentId);
    await post.save();
    res.json({ message: "Comment removed" });
  } else {
    res.status(404);
    throw new Error("Post not found");
  }
});

export {
  createPost,
  getPosts,
  getPostById,
  updatePost,
  deletePost,
  likePost,
  unlikePost,
  addComment,
  deleteComment,
};
