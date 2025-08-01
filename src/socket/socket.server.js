import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { createClient } from "redis";
import User from '../models/User.js'


let io;
let isInitialized = false;
const connectedUsers = new Map();
const liveStreamViewers = new Map(); // Track viewers per stream
const usersInCall = new Map(); // Track users currently in a call with call type and meeting ID

console.log(`connected users ${connectedUsers} liveStreamViewers ${liveStreamViewers} users in call ${usersInCall}`)

// For serverless environments, we need to track if Socket.io is already initialized
export const initializeSocket = async (httpServer) => {
  if (isInitialized) {
    console.log("Socket.io already initialized, skipping initialization");
    return io;
  }

  console.log("Initializing Socket.io server");

  try {
    io = new Server(httpServer, {
      cors: {
        origin: process.env.CLIENT_URL || "*",
        credentials: true,
      },
      // Add these settings for better serverless support
      transports: ["websocket", "polling"],
      pingTimeout: 30000,
      pingInterval: 25000,
      upgradeTimeout: 30000,
      allowUpgrades: true,
      cookie: false,
      serveClient: false,
    });

    // Try to use Redis adapter if Redis URL is provided (recommended for serverless)
    if (process.env.REDIS_URL) {
      try {
        const pubClient = createClient({ url: process.env.REDIS_URL });
        const subClient = pubClient.duplicate();

        await Promise.all([pubClient.connect(), subClient.connect()]);

        io.adapter(createAdapter(pubClient, subClient));
        console.log("Redis adapter for Socket.io configured successfully");
      } catch (redisError) {
        console.error("Failed to initialize Redis adapter:", redisError);
        // Continue without Redis adapter if it fails
      }
    }

    // Log all socket connection attempts
    io.on("connection_error", (err) => {
      console.error("Socket connection error:", err.message);
      console.error("Socket connection error details:", err);
    });

    io.use((socket, next) => {
      console.log("Socket auth attempt with data:", socket.handshake.auth);
      const userId = socket.handshake.auth.userId;

      if (!userId) {
        console.error(
          "Socket connection rejected: Missing userId in auth data"
        );
        return next(new Error("Invalid user ID"));
      }

      console.log(`Socket auth successful for user: ${userId}`);
      socket.userId = userId;
      next();
    });

    io.on("connection", (socket) => {
      console.log(
        `✅ User connected with socket id: ${socket.id}, userId: ${socket.userId}`
      );
      connectedUsers.set(socket.userId, socket.id);

      // Log current connected users
      console.log(`👥 Currently connected users: ${connectedUsers.size}`);
      console.log(
        `👥 Connected users IDs: ${Array.from(connectedUsers.keys()).join(
          ", "
        )}`
      );

      // Broadcast to everyone that this user is now online
      io.emit("userStatusChanged", {
        userId: socket.userId,
        isOnline: true,
      });
      console.log(`🟢 Broadcasted online status for user: ${socket.userId}`);

      (async () => {
        try {
          await User.findByIdAndUpdate(socket.userId, {
            isOnline: true,
            status: "online",
          });
        } catch (err) {
          console.error("Failed to update user status in DB:", err.message);
        }
      })();

      // Handle user online status check requests
      socket.on("checkUserStatus", ({ userId }, callback) => {
        console.log(`Checking status for user: ${userId}`);
        const isOnline = connectedUsers.has(userId);
        console.log(
          `Status for user ${userId}: ${isOnline ? "Online" : "Offline"}`
        );
        if (callback) {
          callback({ isOnline });
        }
      });

      // Handle user requesting multiple users' status
      socket.on("checkMultipleUsersStatus", ({ userIds }, callback) => {
        console.log(`Checking status for multiple users: ${userIds}`);
        const statuses = {};

        if (Array.isArray(userIds)) {
          userIds.forEach((userId) => {
            statuses[userId] = connectedUsers.has(userId);
          });
        }

        console.log(
          `Multiple status results multiple: ${JSON.stringify(statuses)}`
        );
        if (callback) {
          callback({ statuses });
        }
      });

      // Handle heartbeat to keep connection alive
      socket.on("heartbeat", ({ userId }) => {
        console.log(`💓 Heartbeat received from user: ${userId}`);
        // Update the socket ID if needed (in case of reconnection)
        if (userId && userId === socket.userId) {
          connectedUsers.set(userId, socket.id);
        }
      });

      // Handle user explicitly setting online status
      socket.on("userOnline", ({ userId }) => {
        console.log(`User ${userId} marked as online`);
        if (userId && userId === socket.userId) {
          connectedUsers.set(userId, socket.id);
          io.emit("userStatusChanged", {
            userId,
            isOnline: true,
          });
        }
      });

      // Handle livestream events
      socket.on("startLiveStream", (data) => {
        io.emit("newLiveStream", {
          userId: socket.userId,
          ...data,
        });
      });

      socket.on("endLiveStream", (data) => {
        io.emit("liveStreamEnded", {
          userId: socket.userId,
          ...data,
        });
      });

      socket.on("joinLiveStream", ({ liveStreamId, userId }) => {
        socket.join(`stream:${liveStreamId}`);

        // Track viewer
        if (!liveStreamViewers.has(liveStreamId)) {
          liveStreamViewers.set(liveStreamId, new Set());
        }
        liveStreamViewers.get(liveStreamId).add(userId);

        // Broadcast updated viewer count
        const viewerCount = liveStreamViewers.get(liveStreamId).size;
        io.to(`stream:${liveStreamId}`).emit("viewerCountUpdate", {
          viewerCount,
        });
      });

      socket.on("leaveLiveStream", ({ liveStreamId, userId }) => {
        socket.leave(`stream:${liveStreamId}`);

        // Remove viewer
        if (liveStreamViewers.has(liveStreamId)) {
          liveStreamViewers.get(liveStreamId).delete(userId);

          // Broadcast updated viewer count
          const viewerCount = liveStreamViewers.get(liveStreamId).size;
          io.to(`stream:${liveStreamId}`).emit("viewerCountUpdate", {
            viewerCount,
          });
        }
      });

      socket.on("liveStreamMessage", (data) => {
        const { liveStreamId, message } = data;
        io.to(`liveStream-${liveStreamId}`).emit("newLiveStreamMessage", {
          userId: socket.userId,
          message,
          timestamp: new Date(),
        });
      });

      // Handle call tracking events
      socket.on("userJoinedCall", ({ userId, callType, meetingId }) => {
        console.log(
          `📞 User ${userId} joined a ${callType} call: ${meetingId}`
        );

        // Store call information
        usersInCall.set(userId, {
          callType, // 'voice' or 'video'
          meetingId,
          joinedAt: new Date(),
        });

        // Broadcast to everyone that this user is now in a call
        io.emit("userCallStatusChanged", {
          userId,
          inCall: true,
          callType,
        });
      });

      socket.on("userLeftCall", ({ userId, meetingId }) => {
        console.log(`📞 User ${userId} left call: ${meetingId}`);

        // Remove user from call tracking
        usersInCall.delete(userId);

        // Broadcast that the user is no longer in a call
        io.emit("userCallStatusChanged", {
          userId,
          inCall: false,
        });
      });

      // Handle checking if a user is in a call
      socket.on("checkUserInCall", ({ userId }, callback) => {
        console.log(`Checking if user ${userId} is in a call`);
        const callInfo = usersInCall.get(userId);
        const inCall = Boolean(callInfo);

        if (callback) {
          callback({
            inCall,
            callInfo: inCall ? callInfo : null,
          });
        }
      });

      // Check multiple users' call status
      socket.on("checkMultipleUsersCallStatus", ({ userIds }, callback) => {
        console.log(`Checking call status for multiple users: ${userIds}`);
        const statuses = {};

        if (Array.isArray(userIds)) {
          userIds.forEach((userId) => {
            const callInfo = usersInCall.get(userId);
            statuses[userId] = {
              inCall: Boolean(callInfo),
              callInfo: callInfo || null,
            };
          });
        }

        if (callback) {
          callback({ statuses });
        }
      });

      socket.on("disconnect", () => {
        console.log(
          `❌ User disconnected with socket id: ${socket.id}, userId: ${socket.userId}`
        );
        connectedUsers.delete(socket.userId);

        // Log remaining connected users after disconnect
        console.log(`👥 Remaining connected users: ${connectedUsers.size}`);
        console.log(
          `👥 Connected users IDs: ${Array.from(connectedUsers.keys()).join(
            ", "
          )}`
        );

        // Broadcast to everyone that this user is now offline
        io.emit("userStatusChanged", {
          userId: socket.userId,
          isOnline: false,
        });

        (async () => {
          try {
            await User.findByIdAndUpdate(socket.userId, {
              isOnline: false,
              status: "offline",
            });
          } catch (err) {
            console.error("Failed to update user status in DB:", err.message);
          }
        })();
        console.log(`🔴 Broadcasted offline status for user: ${socket.userId}`);

        // Clean up viewer tracking on disconnect
        liveStreamViewers.forEach((viewers, streamId) => {
          if (viewers.has(socket.userId)) {
            viewers.delete(socket.userId);
            const viewerCount = viewers.size;
            io.to(`stream:${streamId}`).emit("viewerCountUpdate", {
              viewerCount,
            });
          }
        });

        // Check if this user was in a call
        if (usersInCall.has(socket.userId)) {
          console.log(`📞 User ${socket.userId} disconnected while in a call`);

          // Get call info before removing
          const callInfo = usersInCall.get(socket.userId);

          // Remove from call tracking
          usersInCall.delete(socket.userId);

          // Broadcast that the user left the call
          io.emit("userCallStatusChanged", {
            userId: socket.userId,
            inCall: false,
            callType: callInfo.callType,
            meetingId: callInfo.meetingId,
          });
        }
      });

      // Call rejection handling
      socket.on("callRejected", (data) => {
        console.log(`Call rejected by user ${socket.userId}:`, data);

        const { meetingId, callerId } = data;

        // Emit to specific user if they're online
        if (callerId && connectedUsers.has(callerId)) {
          const callerSocketId = connectedUsers.get(callerId);
          io.to(callerSocketId).emit("callRejected", {
            meetingId,
            callerId,
            rejectedBy: socket.userId,
            timestamp: new Date(),
          });
        }
      });
    });

    isInitialized = true;
    console.log("Socket.io initialized successfully");

    return io;
  } catch (error) {
    console.error("Error initializing Socket.io:", error);
    throw error;
  }
};

export const getIO = () => {
  // For serverless environments, we might need a fallback if IO is not available
  if (!io) {
    console.warn("Socket.io not initialized! Using fallback emitter.");
    // Return a fallback object that won't crash when methods are called
    return {
      emit: (event, data) => {
        console.log(`[Fallback emitter] Event: ${event}, Data:`, data);
        return true; // Return success so the app doesn't crash
      },
      to: () => ({
        emit: (event, data) => {
          console.log(`[Fallback room emitter] Event: ${event}, Data:`, data);
          return true;
        },
      }),
    };
  }

  return io;
};

// Add this function at the bottom of your socket.js
export const isUserOnline = (userId) => {
  console.log("Checking online status for user:", userId);
  if (!connectedUsers) {
    console.warn("No connected users found.");
    return false;
  }
  if (!userId) {
    console.warn("User ID is not provided.");
    return false;
  }

  const isOnline = connectedUsers.has(userId);
  console.log(
    `Status check result for ${userId}: ${isOnline ? "Online" : "Offline"}`
  );
  return isOnline;
};

export const getConnectedUsers = () => connectedUsers;

export const getAllOnlineUsers = () => {
  const onlineUsers = [];
  connectedUsers.forEach((socketId, userId) => {
    onlineUsers.push(userId);
  });
  console.log(
    `All online users (${onlineUsers.length}): ${onlineUsers.join(", ")}`
  );
  return onlineUsers;
};

// Check if a user is currently in a call
export const isUserInCall = (userId) => {
  return usersInCall.has(userId);
};

// Get a user's call information
export const getUserCallInfo = (userId) => {
  return usersInCall.get(userId) || null;
};

// Get all users currently in calls
export const getAllUsersInCalls = () => {
  return Array.from(usersInCall.entries()).map(([userId, callInfo]) => ({
    userId,
    ...callInfo,
  }));
};