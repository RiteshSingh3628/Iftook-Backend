import mongoose from "mongoose";

const { Schema, model } = mongoose;

const InstaTalkSchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true, // The user who created the meeting
  },
  participant: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  type: {
    type: String,
    required: true,
    enum: ["video", "voice", "chat"],
  },
  status: {
    type: String,
    required: true,
    enum: ["waiting", "ongoing", "completed"],
    default: "waiting",
  },
  scheduledTime: {
    type: Date,
    required: true,
  },
  startedAt: {
    type: Date,
  },
  endedAt: {
    type: Date,
  },

  userOneTimeUsed: {
    type: Boolean,
    default: false,
  },
  userTwoTimeUsed: {
    type: Boolean,
    default: false,
  },
  acceptedByParticipant: {
    type: Boolean,
    default: false,
  },
  trialUsed: {
    type: Boolean,
    default: true,
  },
  // New fields for renewal functionality
  duration: {
    type: Number,
    default: 5, // Default duration in minutes
  },
  lastRenewedAt: {
    type: Date,
    default: Date.now,
  },
  renewalHistory: [
    {
      renewedAt: {
        type: Date,
        default: Date.now,
      },
      renewedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
      duration: {
        type: Number, // Duration in minutes
      },
    },
  ],
  paymentHistory: [
    {
      paidAt: {
        type: Date,
        default: Date.now,
      },
      paidBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
      amount: {
        type: Number,
      },
      transactionId: {
        type: String,
      },
    },
  ],
  renewalCount: {
    type: Number,
    default: 0,
  },
});

const InstaTalk = model("InstaTalk", InstaTalkSchema);
export default InstaTalk;
