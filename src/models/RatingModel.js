import mongoose from "mongoose";

const ratingSchema = new mongoose.Schema(
  {
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reviewer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 0,
      max: 5,
    },
    politeness: {
      type: Number,
      //   required: true,
      min: 0,
      max: 5,
    },
    communication: {
      type: Number,
      //   required: true,
      min: 0,
      max: 5,
    },
    professionalism: {
      type: Number,
      //   required: true,
      min: 0,
      max: 5,
    },
    punctuality: {
      type: Number,
      //   required: true,
      min: 0,
      max: 5,
    },
    review: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// Drop old index if exists and create new one
ratingSchema.index({ creator: 1, reviewer: 1 }, { unique: true });

export default mongoose.model("Rating", ratingSchema);
