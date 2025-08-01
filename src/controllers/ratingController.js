import Rating from "../models/RatingModel.js";
import User from "../models/User.js";

export const addRating = async (req, res) => {
  try {
    const {
      creator,
      reviewer,
      politeness,
      communication,
      professionalism,
      punctuality,
      review,
    } = req.body;

    // Validate all required fields
    if (!creator || !reviewer) {
      console.log("Missing fields:", {
        creator,
        reviewer,
      });
      return res.status(400).json({
        success: false,
        error: "Missing required fields",
        received: {
          creator,
          reviewer,
        },
      });
    }

    console.log("Received rating request:", {
      creator: creator,
      reviewer: req.user._id,
    });

    // Calculate overall rating
    const overallRating =
      (politeness + communication + professionalism + punctuality) / 4;

    // Check if rating already exists using creator/reviewerId
    const existingRating = await Rating.findOne({
      creator: creator, // Match the model field name
      reviewer: req.user._id, // Match the model field name
    });

    if (existingRating) {
      // Update existing rating
      existingRating.rating = overallRating;
      existingRating.politeness = politeness;
      existingRating.communication = communication;
      existingRating.professionalism = professionalism;
      existingRating.punctuality = punctuality;
      existingRating.review = review;

      await existingRating.save();
      return res.status(200).json({ success: true, data: existingRating });
    }

    // Create new rating with correct field names
    const newRating = await Rating.create({
      creator: creator, // Match the model field name
      reviewer: req.user._id, // Match the model field name
      rating: overallRating,
      politeness,
      communication,
      professionalism,
      punctuality,
      review,
    });

    // Update user's average rating
    const allRatings = await Rating.find({ creator: creator });
    const avgRating =
      allRatings.reduce((acc, curr) => acc + curr.rating, 0) /
      allRatings.length;

    await User.findByIdAndUpdate(creator, {
      averageRating: avgRating.toFixed(1),
    });

    res.status(201).json({ success: true, data: newRating });
  } catch (error) {
    console.error("Rating error:", error);
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        error: "You have already rated this user",
      });
    }
    res.status(500).json({ success: false, error: error.message });
  }
};

export const getUserRatings = async (req, res) => {
  try {
    const { userId } = req.params;

    const reviews = await Rating.find({ creator: userId })
      .populate("reviewer", "name profileImage")
      .sort({ createdAt: -1 });

    const ratings = await Rating.aggregate([
      { $match: { creator: userId } },
      {
        $group: {
          _id: null,
          average: { $avg: "$rating" },
          communication: { $avg: "$communication" },
          politeness: { $avg: "$politeness" },
          professionalism: { $avg: "$professionalism" },
          punctuality: { $avg: "$punctuality" },
        },
      },
    ]);

    res.status(200).json({
      success: true,
      ratings: ratings[0] || {},
      reviews,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};
