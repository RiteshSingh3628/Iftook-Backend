import LiveStream from "../models/LiveStream.js";
import User from "../models/User.js";
import Subscription from "../models/Subscription.js";
import { getIO, getConnectedUsers } from "../socket/socket.server.js";
import { createAgoraToken } from "../utils/agoraTokenGenerator.js";
import mongoose from "mongoose";

// Start a live stream
export const startLiveStream = async (req, res) => {
  try {
    const { title = "Live Stream", description = "" } = req.body;
    const userId = req.user._id;

    // Check if user already has an active stream
    const existingStream = await LiveStream.findOne({
      broadcaster: userId,
      status: "active",
    });

    if (existingStream) {
      return res.status(400).json({
        success: false,
        message: "You already have an active live stream",
        data: existingStream,
      });
    }

    // Generate a unique channel name
    const channelName = `live_${userId}_${Date.now()}`;

    // Generate Agora token
    const uid = 0; // Host is always 0
    const role = "publisher";
    const expirationTimeInSeconds = 3600; // 1 hour
    const agoraToken = createAgoraToken(
      channelName,
      uid,
      role,
      expirationTimeInSeconds
    );

    // Create a new live stream
    const liveStream = new LiveStream({
      broadcaster: userId,
      title,
      description,
      channelName,
      agoraToken,
    });

    await liveStream.save();

    // Update user status
    await User.findByIdAndUpdate(userId, { isLive: true });

    // Notify followers through socket
    const io = getIO();
    io.emit("newLiveStream", {
      userId: userId.toString(),
      liveStreamId: liveStream._id.toString(),
    });

    return res.status(201).json({
      success: true,
      message: "Live stream started successfully",
      data: liveStream,
    });
  } catch (error) {
    console.error("Error starting live stream:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to start live stream",
      error: error.message,
    });
  }
};

// End a live stream
export const endLiveStream = async (req, res) => {
  try {
    const { liveStreamId } = req.params;
    const userId = req.user._id;

    // Find the live stream
    const liveStream = await LiveStream.findById(liveStreamId);

    if (!liveStream) {
      return res.status(404).json({
        success: false,
        message: "Live stream not found",
      });
    }

    // Check if the user is the broadcaster
    if (liveStream.broadcaster.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to end this live stream",
      });
    }

    // Update stream status to ended
    liveStream.status = "ended";
    liveStream.endTime = new Date();
    await liveStream.save();

    // Update user status
    await User.findByIdAndUpdate(userId, { isLive: false });

    // Notify through socket (with error handling)
    try {
      const io = getIO();
      if (io) {
        io.emit("endLiveStream", {
          liveStreamId: liveStream._id.toString(),
          userId: userId.toString(),
        });
      }
    } catch (socketError) {
      console.warn(
        "Socket notification failed, but stream was ended:",
        socketError
      );
      // We don't want the entire request to fail if just the socket fails
    }

    return res.status(200).json({
      success: true,
      message: "Live stream ended successfully",
      data: liveStream,
    });
  } catch (error) {
    console.error("Error ending live stream:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to end live stream",
      error: error.message,
    });
  }
};

// Get active live streams
export const getActiveLiveStreams = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Get all active live streams
    const liveStreams = await LiveStream.find({ status: "active" })
      .populate("broadcaster", "name photos isLive earnings")
      .sort({ startTime: -1 })
      .skip(skip)
      .limit(limit);

    const total = await LiveStream.countDocuments({ status: "active" });

    return res.status(200).json({
      success: true,
      data: {
        liveStreams,
        pagination: {
          total,
          page,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error("Error fetching live streams:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch live streams",
      error: error.message,
    });
  }
};

// Join a live stream
export const joinLiveStream = async (req, res) => {
  try {
    const { liveStreamId } = req.params;
    const userId = req.user._id;

    // Find the live stream
    const liveStream = await LiveStream.findById(liveStreamId);

    if (!liveStream) {
      return res.status(404).json({
        success: false,
        message: "Live stream not found",
      });
    }

    if (liveStream.status !== "active") {
      return res.status(400).json({
        success: false,
        message: "This live stream has ended",
      });
    }

    // Check if user is broadcaster (they don't need subscription to their own stream)
    if (liveStream.broadcaster.toString() === userId.toString()) {
      return res.status(200).json({
        success: true,
        message: "Joined your own live stream",
        data: {
          channelName: liveStream.channelName,
          token: liveStream.agoraToken,
          uid: 0, // Host is always 0
          role: "publisher",
        },
      });
    }

    // Check if user has subscription
    const broadcaster = await User.findById(liveStream.broadcaster);

    if (!broadcaster) {
      return res.status(404).json({
        success: false,
        message: "Broadcaster not found",
      });
    }

    // Check if subscription is needed (if price is 0, no subscription is needed)
    const subscriptionPrice = broadcaster.earnings?.subscription || 0;

    if (subscriptionPrice > 0) {
      // Check if user has an active subscription
      const activeSubscription = await Subscription.findOne({
        subscriber: userId,
        creator: liveStream.broadcaster,
        status: "active",
        endDate: { $gt: new Date() },
      });

      if (!activeSubscription) {
        return res.status(403).json({
          success: false,
          message: "You need to subscribe to join this live stream",
          subscriptionRequired: true,
          subscriptionPrice,
          broadcasterId: broadcaster._id,
        });
      }
    }

    // Generate viewer token
    const viewerUid = Date.now() % 100000; // Generate a unique number
    const role = "audience";
    const expirationTimeInSeconds = 3600; // 1 hour
    const agoraToken = createAgoraToken(
      liveStream.channelName,
      viewerUid,
      role,
      expirationTimeInSeconds
    );

    // Add viewer to the live stream
    const viewerExists = liveStream.viewers.find(
      (viewer) => viewer.user.toString() === userId.toString() && !viewer.leftAt
    );

    if (!viewerExists) {
      liveStream.viewers.push({
        user: userId,
        joinedAt: new Date(),
      });
      await liveStream.save();
    }

    // Notify through socket
    const io = getIO();
    io.emit("newViewer", {
      liveStreamId: liveStream._id.toString(),
      userId: userId.toString(),
    });

    return res.status(200).json({
      success: true,
      message: "Joined live stream successfully",
      data: {
        channelName: liveStream.channelName,
        token: agoraToken,
        uid: viewerUid,
        role: "audience",
        broadcaster: {
          id: broadcaster._id,
          name: broadcaster.name,
          photo:
            broadcaster.photos && broadcaster.photos.length > 0
              ? broadcaster.photos[0]
              : null,
        },
      },
    });
  } catch (error) {
    console.error("Error joining live stream:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to join live stream",
      error: error.message,
    });
  }
};

// Leave a live stream
export const leaveLiveStream = async (req, res) => {
  try {
    const { liveStreamId } = req.params;
    const userId = req.user._id;

    // Find the live stream
    const liveStream = await LiveStream.findById(liveStreamId);

    if (!liveStream) {
      return res.status(404).json({
        success: false,
        message: "Live stream not found",
      });
    }

    // Update viewer's leftAt time
    if (liveStream.broadcaster.toString() !== userId.toString()) {
      const viewerIndex = liveStream.viewers.findIndex(
        (viewer) =>
          viewer.user.toString() === userId.toString() && !viewer.leftAt
      );

      if (viewerIndex !== -1) {
        liveStream.viewers[viewerIndex].leftAt = new Date();
        await liveStream.save();
      }
    }

    // Notify through socket
    const io = getIO();
    io.emit("viewerLeft", {
      liveStreamId: liveStream._id.toString(),
      userId: userId.toString(),
    });

    return res.status(200).json({
      success: true,
      message: "Left live stream successfully",
    });
  } catch (error) {
    console.error("Error leaving live stream:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to leave live stream",
      error: error.message,
    });
  }
};

// Subscribe to a creator
export const subscribeToCreator = async (req, res) => {
  try {
    const { creatorId } = req.params;
    const { paymentId } = req.body;
    const userId = req.user._id;

    // Check if creator exists
    const creator = await User.findById(creatorId);
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Creator not found",
      });
    }

    // Get subscription price
    const subscriptionPrice = creator.earnings?.subscription || 0;
    if (subscriptionPrice <= 0) {
      return res.status(400).json({
        success: false,
        message: "This creator does not require a subscription",
      });
    }

    // Check if user has enough in wallet
    const subscriber = await User.findById(userId);
    if (!subscriber) {
      return res.status(404).json({
        success: false,
        message: "Subscriber not found",
      });
    }

    if (subscriber.walletBalance < subscriptionPrice) {
      return res.status(400).json({
        success: false,
        message: "Insufficient wallet balance",
        required: subscriptionPrice,
        available: subscriber.walletBalance,
      });
    }

    // Check if already subscribed
    const existingSubscription = await Subscription.findOne({
      subscriber: userId,
      creator: creatorId,
      status: "active",
      endDate: { $gt: new Date() },
    });

    if (existingSubscription) {
      return res.status(400).json({
        success: false,
        message: "You are already subscribed to this creator",
        data: existingSubscription,
      });
    }

    // Calculate end date (1 month from now)
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + 1);

    // Create subscription
    const subscription = new Subscription({
      subscriber: userId,
      creator: creatorId,
      amount: subscriptionPrice,
      paymentId,
      endDate,
    });

    await subscription.save();

    // Deduct from subscriber's wallet
    subscriber.walletBalance -= subscriptionPrice;
    await subscriber.save();

    // Add to creator's wallet
    creator.walletBalance = (creator.walletBalance || 0) + subscriptionPrice;
    await creator.save();

    return res.status(201).json({
      success: true,
      message: "Subscribed successfully",
      data: subscription,
    });
  } catch (error) {
    console.error("Error subscribing to creator:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to subscribe",
      error: error.message,
    });
  }
};

// Get user's active streams
export const getUserActiveLiveStream = async (req, res) => {
  try {
    const { userId } = req.params;

    console.log(`Checking if user ${userId} is live`);

    const liveStream = await LiveStream.findOne({
      broadcaster: userId,
      status: "active",
    }).populate("broadcaster", "name photos");

    console.log(
      `Live stream check result for ${userId}: ${
        liveStream ? "FOUND" : "NOT FOUND"
      }`
    );

    if (liveStream) {
      console.log(`Live stream ID: ${liveStream._id}`);
    }

    // Even if no stream is found, return 200 with success:false to avoid confusing the client
    if (!liveStream) {
      return res.status(200).json({
        success: false,
        message: "No active live stream found for this user",
        data: null,
      });
    }

    return res.status(200).json({
      success: true,
      data: liveStream,
    });
  } catch (error) {
    console.error("Error fetching user's live stream:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch live stream",
      error: error.message,
    });
  }
};

// Get current user's active subscriptions
export const getUserSubscriptions = async (req, res) => {
  try {
    const userId = req.user._id;

    const subscriptions = await Subscription.find({
      subscriber: userId,
      status: "active",
      endDate: { $gt: new Date() },
    }).populate("creator", "name photos");

    return res.status(200).json({
      success: true,
      data: subscriptions,
    });
  } catch (error) {
    console.error("Error fetching subscriptions:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch subscriptions",
      error: error.message,
    });
  }
};

// Get viewer count for a live stream
export const getViewerCount = async (req, res) => {
  try {
    const { liveStreamId } = req.params;

    const liveStream = await LiveStream.findById(liveStreamId);
    if (!liveStream) {
      return res.status(404).json({
        success: false,
        message: "Live stream not found",
      });
    }

    // Count active viewers (those who haven't left)
    const activeViewers = liveStream.viewers.filter(
      (viewer) => !viewer.leftAt
    ).length;

    return res.status(200).json({
      success: true,
      data: {
        viewerCount: activeViewers,
      },
    });
  } catch (error) {
    console.error("Error getting viewer count:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to get viewer count",
      error: error.message,
    });
  }
};
