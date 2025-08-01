import mongoose from "mongoose";

const { Schema, model } = mongoose;

const liveStreamSchema = new Schema(
  {
    broadcaster: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: {
      type: String,
      default: "Live Stream",
    },
    description: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["active", "ended"],
      default: "active",
    },
    startTime: {
      type: Date,
      default: Date.now,
    },
    endTime: {
      type: Date,
    },
    viewers: [
      {
        user: {
          type: Schema.Types.ObjectId,
          ref: "User",
        },
        joinedAt: {
          type: Date,
          default: Date.now,
        },
        leftAt: {
          type: Date,
        },
      },
    ],
    channelName: {
      type: String,
      required: true,
      unique: true,
    },
    agoraToken: {
      type: String,
      required: true,
    },
    tags: [String],
    maxDuration: {
      type: Number,
      default: 3600, // 1 hour in seconds
    },
  },
  { timestamps: true }
);

liveStreamSchema.index({ broadcaster: 1, status: 1 });
liveStreamSchema.index({ status: 1 });

const LiveStream = model("LiveStream", liveStreamSchema);
export default LiveStream;
