import mongoose from "mongoose";

const { Schema, model } = mongoose;

const friendSchema = new Schema({
    requester: { type: Schema.Types.ObjectId, ref: "User", required: true },
    receiver: { type: Schema.Types.ObjectId, ref: "User", required: true },
    status: {
        type: String,
        enum: ["pending", "accepted", "rejected"],
        default: "pending"
    },
    createdAt: { type: Date, default: Date.now },
});

const Friend = model("Friend", friendSchema);
export default Friend;
