import Message from "../models/chatMessage.js";
import ChatRoom from "../models/Chatroom.js";
import Meeting from "../models/Meeting.js";
import InstaTalk from "../models/instaTalk.js";
import LiveStream from "../models/LiveStream.js";

import User from "../models/User.js"; // Assuming you have a User model to access user data
import { sendNotification } from "../services/notification.service.js";

export const createOrGetChatRoom = async (req, res) => {
  try {
    const { userId, participantId, isPaid } = req.body;

    if (!userId || !participantId) {
      return res
        .status(400)
        .json({ message: "Both userId and participantId are required." });
    }

    // Set isPaid to false if not provided
    const paidStatus = isPaid !== undefined ? isPaid : false;

    // Fetch users' gender data from the database
    const user = await User.findById(userId);
    const participant = await User.findById(participantId);

    if (!user || !participant) {
      return res
        .status(404)
        .json({ message: "User or Participant not found." });
    }

    // Check if the genders are the same
    if (user.gender === participant.gender) {
      return res
        .status(400)
        .json({ message: "Users of the same gender cannot chat." });
    }

    // Check if the chat room already exists
    let chatRoom = await ChatRoom.findOne({
      participants: { $all: [userId, participantId] },
    }).populate("participants", "name email");

    // If not, create a new chat room
    if (!chatRoom) {
      chatRoom = new ChatRoom({
        participants: [userId, participantId],
        isPaid: paidStatus,
      });

      await chatRoom.save();
    }

    res.status(200).json(chatRoom);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ✅ Fetch All Chat Rooms for a User
export const getUserChatRooms = async (req, res) => {
  try {
    const { userId } = req.params;

    const chatRooms = await ChatRoom.find({ participants: userId })
      .populate("participants", "name email") // Populate user details
      .sort({ createdAt: -1 });

    res.status(200).json(chatRooms);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllChatrooms = async (req, res) => {
  try {
    const chatRooms = await ChatRoom.find()
      .populate("participants", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: chatRooms,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllChatDashboardData = async (req, res) => {
  try {
    const now = new Date();
    // Fetch all chat rooms and meetings
    const chatRooms = await ChatRoom.find().sort({ createdAt: -1 });
    const meetings = await Meeting.find().sort({ createdAt: -1 });
    const instaTalks = await InstaTalk.find().sort({ createdAt: -1 });
    const liveStreams = await LiveStream.find().sort({ createdAt: -1 });

    // Total chat rooms
    const totalChatRooms = chatRooms.length;
    const totalPaidChatRooms = chatRooms.filter((room) => room.isPaid).length;
    const totalUnpaidChatRooms = totalChatRooms - totalPaidChatRooms;

    // Total meetings/calls
    const totalCalls = meetings.length;
    const totalVoiceCalls = meetings.filter((meeting) => meeting.type === "voice").length;
    const totalVideoCalls = meetings.filter((meeting) => meeting.type === "video").length;

    // Total upcoming video call meetings
    const totalUpcomingVideoCallMeetings = meetings.filter(
      (meeting) =>
        meeting.type === "video" &&
        meeting.scheduledTime > now &&
        !["completed", "cancelled", "rejected"].includes(meeting.status)
    ).length;

    // Total upcoming chat meetings
    const totalUpcomingChatMeetings = meetings.filter(
      (meeting) =>
        meeting.type === "chat" &&
        meeting.scheduledTime > now &&
        !["completed", "cancelled", "rejected"].includes(meeting.status)
    ).length;

    // Total upcoming call meetings (voice or video)
    const totalUpcomingCallMeetings = meetings.filter(
      (meeting) =>
        ["voice", "video"].includes(meeting.type) &&
        meeting.scheduledTime > now &&
        !["completed", "cancelled", "rejected"].includes(meeting.status)
    ).length;

    const totalLiveStreaming = liveStreams.length
    const totalInstaTalk = instaTalks.length

    res.status(200).json({
      success: true,
      data: {
        totalChatRooms,
        totalPaidChatRooms,
        totalUnpaidChatRooms,
        totalCalls,
        totalVoiceCalls,
        totalVideoCalls,
        totalUpcomingVideoCallMeetings,
        totalUpcomingChatMeetings,
        totalUpcomingCallMeetings,
        totalInstaTalk, // Will be 0 unless model is imported and counted
        totalLiveStreaming, // Will be 0 unless model is imported and counted
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const { senderId, chatRoomId, text, media } = req.body;

    const sender = await User.findById(senderId);
    if (!sender) {
      return res.status(404).json({ message: "Sender not found." });
    }
    const chatRoom = await ChatRoom.findById(chatRoomId);
    if (!chatRoom) {
      return res.status(404).json({ message: "Chat Room not found." });
    }
    const receiverId = chatRoom.participants.find((id) => id !== senderId);
    const receiver = await User.findById(receiverId);
    if (!receiver) {
      return res.status(404).json({ message: "Receiver not found." });
    }

    // Create the new message
    const newMessage = new Message({
      senderId,
      chatRoomId,
      text,
      media, // Optional media field
    });

    // Save the message to the database
    await newMessage.save();
    sendNotification(receiver.deviceToken, `${sender.name}`, text, {
      type: "chat",
      chatRoomId,
      senderId: sender._id,
      senderName: sender.name,
      senderPhoto: sender.photos ? sender.photos[0] : null,
      text,
      media,
    });

    // Optionally, you can send back the saved message
    res
      .status(200)
      .json({ message: "Message sent successfully", data: newMessage });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllMsgsOfChatRoom = async (req, res) => {
  try {
    const { chatRoomId } = req.params;
    // console.log(chatRoomId);

    const chatroom = await ChatRoom.findById(chatRoomId).populate(
      "participants",
      "name email"
    );

    const messages = await Message.find({ chatRoomId })
      .populate("senderId", "name email")
      .sort({ createdAt: 1 });

    // console.log(messages);

    res.status(200).json({
      success: true,
      data: {
        chatroom,
        messages,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
