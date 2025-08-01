import mongoose from "mongoose";

const { Schema, model } = mongoose;

const meetingSchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true, // The user who created the meeting
  },
  participant: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true, // The user who will join the meeting
  },
  type: {
    type: String,
    required: true,
    enum: ["video", "voice", "chat"], // Meeting type
  },
  status: {
    type: String,
    required: true,
    enum: ["waiting", "ongoing", "completed", "rejected", "cancelled","expired"],
    default: "waiting",
  },
  amount: {
    type: Number,
    required: true,
    default: 0,
  },
  scheduledTime: {
    type: Date,
    required: true,
  },
  startedAt: {
    type: Date, // Timestamp when the meeting starts
  },
  endedAt: {
    type: Date, // Timestamp when the meeting ends
  },
  // New fields for renewal and usage tracking
  duration: {
    type: Number,
    default: 30, // Default duration in minutes
  },
  lastRenewedAt: {
    type: Date,
    default: Date.now,
  },
  renewalCount: {
    type: Number,
    default: 0,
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
      amount: {
        type: Number, // Amount paid for renewal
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
  isCompleted: {
    type: Boolean,
    default: false,
  },
  acceptedByParticipant: {
    type: Boolean,
    default: false,
  },
  rejectedAt: {
    type: Date,
    default: null,
  },
  rejectedBy: {
    type: Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  rejectionReason: {
    type: String,
    default: null,
  },
  hidden: {
    type: Boolean,
    default: false, // Indicates if the meeting is hidden from the participant
  },
  channelName: {
    type: String,
    required: true,
  },
  token: {
    type: String,
    required: true,
  },
  agora: {
    channel: String,
    token: String,
    uid: Number
  },
  notified: {
    type: Boolean,
    default: false
  }
});

const Meeting = model("Meeting", meetingSchema);
export default Meeting;
