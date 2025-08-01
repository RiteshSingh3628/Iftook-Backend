import mongoose from "mongoose";

const { Schema, model } = mongoose;


const chatRoomSchema = new Schema({
    participants: [
        {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    ],
    isPaid: {
        type: Boolean,
        default: false,
    },
    paymentStatus: {
        type: String,
        enum: ["pending", "completed", "failed"],
        default: "pending",
    },
    paymentTimestamp: Date,
}, { timestamps: true });

const ChatRoom = model("ChatRoom", chatRoomSchema);
export default ChatRoom;