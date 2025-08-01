import mongoose from "mongoose";

const { Schema, model } = mongoose;

const promotionSchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  packageType: {
    type: String,
    required: true,
  },
  packageName: {
    type: String,
    required: true,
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
    type: Number, // Number of people to reach
    required: true,
  },
  features: [{
    type: String,
  }],
  startTime: {
    type: Date,
    required: true,
    default: Date.now,
  },
  endTime: {
    type: Date,
    required: true,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  paymentId: {
    type: Schema.Types.ObjectId,
    ref: "Payment",
    required: true,
  },
  status: {
    type: String,
    enum: ["active", "expired", "cancelled"],
    default: "active",
  },
  viewsCount: {
    type: Number,
    default: 0,
  },
  interactionsCount: {
    type: Number,
    default: 0,
  },
}, { timestamps: true });

// Index for efficient queries
promotionSchema.index({ user: 1, isActive: 1 });
promotionSchema.index({ endTime: 1, status: 1 });

const Promotion = model("Promotion", promotionSchema);
export default Promotion; 