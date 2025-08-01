import mongoose from "mongoose";

const { Schema, model } = mongoose;

const messageSchema = new Schema(
	{
		senderId: {
			type: Schema.Types.ObjectId,
			ref: "User", // Assuming you have a User model
			required: true,
		},
		chatRoomId: {
			type: Schema.Types.ObjectId,
			ref: "ChatRoom", // Reference to the ChatRoom model
			required: true,
		},
		text: {
			type: String,
			required: true,
		},
		media: {
			type: String, // This can store URL or file path for images, videos, etc.
			default: null,
		},
		status: {
			type: String,
			enum: ["sent", "delivered", "read"], // Track the status of the message
			default: "sent",
		},
	},
	{ timestamps: true } // Automatically adds createdAt and updatedAt fields
);

const Message = model("Message", messageSchema);
export default Message;
