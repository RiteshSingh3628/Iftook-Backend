import ChatRoom from "../models/Chatroom.js";
import Friend from "../models/Friend.js";
import User from "../models/User.js";
import { sendNotification } from "../services/notification.service.js";

// 📌 Send Friend Request
export const sendFriendRequest = async (req, res) => {
  try {
    const { requesterId, receiverId } = req.body;

    if (requesterId === receiverId) {
      return res
        .status(400)
        .json({ message: "You cannot send a friend request to yourself!" });
    }

    // Check if either user has blocked the other
    const requesterUser = await User.findById(requesterId);
    const receiverUser = await User.findById(receiverId);

    if (!requesterUser || !receiverUser) {
      return res.status(404).json({ message: "User not found!" });
    }

    // Check if requester has blocked receiver
    if (requesterUser.blockedUsers && requesterUser.blockedUsers.includes(receiverId)) {
      return res.status(400).json({ 
        message: "Cannot send friend request to blocked user!" 
      });
    }

    // Check if receiver has blocked requester
    if (receiverUser.blockedUsers && receiverUser.blockedUsers.includes(requesterId)) {
      return res.status(400).json({ 
        message: "Cannot send friend request to user who has blocked you!" 
      });
    }

    const existingRequest = await Friend.findOne({
      requester: requesterId,
      receiver: receiverId,
    });

    if (existingRequest) {
      return res
        .status(400)
        .json({ message: "Friend request already exists!" });
    }

    const friendRequest = new Friend({
      requester: requesterId,
      receiver: receiverId,
      status: "pending",
    });
    await friendRequest.save();

    // Send notification to receiver using the already fetched user data
    const notificationData = {
      requestId: friendRequest._id.toString(),
      requesterId: requesterId,
      requesterName: requesterUser.name,
      requesterProfilePicture: requesterUser.profilePicture,
      type: "friend_request",
    };

    await sendNotification(
      receiverUser.deviceToken,
      "New Friend Request",
      `${requesterUser.name} sent you a friend request`,
      notificationData
    );

    res.status(201).json({ success: true, message: "Friend request sent!" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 📌 Accept Friend Request
export const acceptFriendRequest = async (req, res) => {
  try {
    const { requestId } = req.params;

    const request = await Friend.findById(requestId);
    if (!request || request.status !== "pending") {
      return res.status(400).json({ message: "Invalid friend request" });
    }

    request.status = "accepted";
    await request.save();

    // Get user details for notification
    const requester = await User.findById(request.requester);
    const accepter = await User.findById(request.receiver);

    const chatRoom = new ChatRoom({
      participants: [request.requester, request.receiver],
      isPaid: false,
    });
    await chatRoom.save();

    // Send notification to original requester
    const notificationData = {
      requestId: request._id.toString(),
      accepterId: accepter._id.toString(),
      accepterName: accepter.name,
      accepterProfilePicture: accepter.profilePicture,
      chatRoomId: chatRoom._id.toString(),
      type: "friend_request_accepted",
    };

    await sendNotification(
      requester.deviceToken,
      "Friend Request Accepted",
      `${accepter.name} accepted your friend request`,
      notificationData
    );

    res
      .status(200)
      .json({ success: true, message: "Friend request accepted!", chatRoom });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 📌 Reject Friend Request
export const rejectFriendRequest = async (req, res) => {
  try {
    const { requestId } = req.params;

    const request = await Friend.findById(requestId);
    if (!request || request.status !== "pending") {
      return res.status(400).json({ message: "Invalid friend request" });
    }

    request.status = "rejected";
    await request.save();

    res
      .status(200)
      .json({ success: true, message: "Friend request rejected!" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 📌 Get Friend Requests (Pending)
export const getFriendRequests = async (req, res) => {
  try {
    const { userId } = req.params;

    const requests = await Friend.find({
      receiver: userId,
      status: "pending",
    }).populate("requester");

    res.status(200).json({ success: true, requests });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 📌 Get Friend Requests (Pending)
export const getSentFriendRequests = async (req, res) => {
  try {
    const { userId } = req.params;

    const requests = await Friend.find({
      requester: userId,
      status: "pending",
    }).populate("receiver");

    res.status(200).json({ success: true, requests });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 📌 Get Friends List
export const getFriendsList = async (req, res) => {
  try {
    const { userId } = req.params;

    // Get current user to check blocked users
    const currentUser = await User.findById(userId);
    if (!currentUser) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const friends = await Friend.find({
      $or: [{ requester: userId }, { receiver: userId }],
      status: "accepted",
    }).populate("requester receiver");

    // Filter out blocked users from friends list
    const friendList = friends
      .map((friend) =>
        friend.requester._id.toString() === userId
          ? friend.receiver
          : friend.requester
      )
      .filter((friend) => {
        // Check if the friend is in the current user's blocked list
        const isBlocked = currentUser.blockedUsers && 
          currentUser.blockedUsers.some(blockedId => 
            blockedId.toString() === friend._id.toString()
          );
        
        if (isBlocked) {
          console.log(`🔄 [Friends] Filtered out blocked user: ${friend.name} (${friend._id})`);
        }
        
        return !isBlocked;
      });

    console.log(`✅ [Friends] Returning ${friendList.length} friends (filtered out blocked users)`);

    res.status(200).json({ success: true, friends: friendList });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 📌 Remove Friend
export const removeFriend = async (req, res) => {
  try {
    const { userId, friendId } = req.params;

    const removed = await Friend.findOneAndDelete({
      $or: [
        { requester: userId, receiver: friendId, status: "accepted" },
        { requester: friendId, receiver: userId, status: "accepted" },
      ],
    });

    if (!removed) {
      return res.status(400).json({ message: "Friend not found" });
    }

    res.status(200).json({ success: true, message: "Friend removed!" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteSentRequest = async (req, res) => {
  try {
    const { requestId } = req.params; // Just need the request ID

    const removed = await Friend.findByIdAndDelete(requestId);

    if (!removed) {
      return res.status(400).json({ message: "Friend Request not found" });
    }

    res.status(200).json({ success: true, message: "Friend Request Deleted!" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Check if users are friends
export const checkFriendshipStatus = async (req, res) => {
  try {
    const { userId, otherUserId } = req.params;

    const friendship = await Friend.findOne({
      $or: [
        { requester: userId, receiver: otherUserId },
        { requester: otherUserId, receiver: userId },
      ],
    });

    const isFriend = friendship && friendship.status === "accepted";
    const status = friendship ? friendship.status : null;

    res.status(200).json({
      success: true,
      isFriend,
      status,
      friendship: friendship || null,
    });
  } catch (error) {
    console.error("Error checking friendship status:", error);
    res.status(500).json({
      success: false,
      message: "Failed to check friendship status",
      error: error.message,
    });
  }
};
