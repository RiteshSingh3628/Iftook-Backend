import mongoose from "mongoose";

const { Schema, model } = mongoose;

const promotionPackageSchema = new Schema({
  name: {
    type: String,
    required: true,
    unique: true,
  },
  price: {
    type: Number,
    required: true,
  },
  duration: {
    type: Number, // Duration in hours
    required: true,
  },
  reachCount: {
    type: Number,
    required: true,
  },
  features: [
    {
      type: String,
    },
  ],
  color: {
    type: String,
  },
  isPopular: {
    type: Boolean,
    default: false,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
}, { timestamps: true });

const PromotionPackage = model("PromotionPackage", promotionPackageSchema);
export default PromotionPackage; 