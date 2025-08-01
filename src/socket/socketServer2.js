import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { createClient } from "redis";
import User from '../models/User.js';

let io;
let isInitialized = false;
const connectedUsers = new Map();
const liveStreamViewers = new Map();
const usersInCall = new Map();
const activeCalls = new Map(); // Track all active calls with participants

export const initializeSocket = async (httpServer) => {
  if (isInitialized) return io;

  console.log("Initializing Socket.io server");

  try {
    io = new Server(httpServer, {
      cors: {
        origin: process.env.CLIENT_URL || "*",
        credentials: true,
      },
      transports: ["websocket", "polling"],
      pingTimeout: 30000,
      pingInterval: 25000,
      upgradeTimeout: 30000,
      allowUpgrades: true,
      cookie: false,
      serveClient: false,
    });

    if (process.env.REDIS_URL) {
      try {
        const pubClient = createClient({ url: process.env.REDIS_URL });
        const subClient = pubClient.duplicate();
        await Promise.all([pubClient.connect(), subClient.connect()]);
        io.adapter(createAdapter(pubClient, subClient));
        console.log("Redis adapter configured successfully");
      } catch (redisError) {
        console.error("Redis adapter error:", redisError);
      }
    }

    io.on("connection_error", (err) => {
      console.error("Socket connection error:", err);
    });

    io.use((socket, next) => {
      const userId = socket.handshake.auth.userId;
      if (!userId) return next(new Error("Invalid user ID"));
      socket.userId = userId;
      next();
    });

    io.on("connection", (socket) => {
      console.log(`✅ User connected: ${socket.id}, userId: ${socket.userId}`);
      connectedUsers.set(socket.userId, socket.id);

      // Broadcast online status
      io.emit("userStatusChanged", {
        userId: socket.userId,
        isOnline: true,
      });

      // Update DB status
      User.findByIdAndUpdate(socket.userId, {
        isOnline: true,
        status: "online",
      }).catch(err => console.error("DB update error:", err));

      // Existing event handlers...

      // ====== ENHANCED CALL MANAGEMENT ======
      socket.on("initiateCall", ({ callerId, recipientId, callType, meetingId }) => {
        console.log(`📞 Call initiated from ${callerId} to ${recipientId}`);

        // Check if recipient is available
        if (usersInCall.has(recipientId)) {
          console.log(`🚫 Recipient ${recipientId} is busy`);
          io.to(connectedUsers.get(callerId)).emit("callRejected", {
            meetingId,
            reason: "busy",
            recipientId,
            timestamp: new Date()
          });
          return;
        }

        if (!connectedUsers.has(recipientId)) {
          console.log(`🚫 Recipient ${recipientId} is offline`);
          io.to(connectedUsers.get(callerId)).emit("callRejected", {
            meetingId,
            reason: "offline",
            recipientId,
            timestamp: new Date()
          });
          return;
        }

        // Track the new call
        activeCalls.set(meetingId, {
          participants: [callerId, recipientId],
          callType,
          startedAt: new Date()
        });

        // Notify participants
        io.to(connectedUsers.get(recipientId)).emit("incomingCall", {
          callerId,
          callType,
          meetingId,
          timestamp: new Date()
        });

        io.to(connectedUsers.get(callerId)).emit("callInitiated", {
          recipientId,
          callType,
          meetingId,
          timestamp: new Date()
        });
      });

      socket.on("acceptCall", ({ meetingId, userId }) => {
        console.log(`📞 Call accepted by ${userId} for meeting ${meetingId}`);
        
        if (!activeCalls.has(meetingId)) {
          console.log(`🚫 Invalid meeting ID: ${meetingId}`);
          return;
        }

        const call = activeCalls.get(meetingId);
        
        // Mark participants as in call
        call.participants.forEach(participantId => {
          usersInCall.set(participantId, {
            callType: call.callType,
            meetingId,
            joinedAt: new Date()
          });
          
          io.emit("userCallStatusChanged", {
            userId: participantId,
            inCall: true,
            callType: call.callType
          });
        });

        // Notify participants
        call.participants.forEach(participantId => {
          if (connectedUsers.has(participantId)) {
            io.to(connectedUsers.get(participantId)).emit("callStarted", {
              meetingId,
              participants: call.participants,
              callType: call.callType,
              timestamp: new Date()
            });
          }
        });
      });

      socket.on("endCall", ({ meetingId, userId }) => {
        console.log(`📞 Call ended by ${userId} for meeting ${meetingId}`);
        
        if (!activeCalls.has(meetingId)) return;

        const call = activeCalls.get(meetingId);
        
        // Update participant status
        call.participants.forEach(participantId => {
          usersInCall.delete(participantId);
          io.emit("userCallStatusChanged", {
            userId: participantId,
            inCall: false
          });
        });

        // Notify participants
        call.participants.forEach(participantId => {
          if (connectedUsers.has(participantId)) {
            io.to(connectedUsers.get(participantId)).emit("callEnded", {
              meetingId,
              endedBy: userId,
              timestamp: new Date()
            });
          }
        });

        activeCalls.delete(meetingId);
      });

      socket.on("disconnect", () => {
        const userId = socket.userId;
        console.log(`❌ User disconnected: ${userId}`);
        
        // Clean up calls if user was in one
        const userCallInfo = usersInCall.get(userId);
        if (userCallInfo) {
          const { meetingId, callType } = userCallInfo;
          
          if (activeCalls.has(meetingId)) {
            const call = activeCalls.get(meetingId);
            
            call.participants.forEach(participantId => {
              if (participantId !== userId && connectedUsers.has(participantId)) {
                io.to(connectedUsers.get(participantId)).emit("callEnded", {
                  meetingId,
                  endedBy: userId,
                  reason: "disconnected",
                  timestamp: new Date()
                });
                
                usersInCall.delete(participantId);
                io.emit("userCallStatusChanged", {
                  userId: participantId,
                  inCall: false
                });
              }
            });
            
            activeCalls.delete(meetingId);
          }
          
          usersInCall.delete(userId);
        }

        // Existing disconnect logic...
        connectedUsers.delete(userId);
        io.emit("userStatusChanged", {
          userId: socket.userId,
          isOnline: false,
        });

        User.findByIdAndUpdate(socket.userId, {
          isOnline: false,
          status: "offline",
        }).catch(err => console.error("DB update error:", err));

        // Clean up live stream viewers
        liveStreamViewers.forEach((viewers, streamId) => {
          if (viewers.has(socket.userId)) {
            viewers.delete(socket.userId);
            const viewerCount = viewers.size;
            io.to(`stream:${streamId}`).emit("viewerCountUpdate", {
              viewerCount,
            });
          }
        });
      });

      // Existing event handlers...
    });

    isInitialized = true;
    return io;
  } catch (error) {
    console.error("Socket.io initialization error:", error);
    throw error;
  }
};

// Export utility functions
export const getIO = () => io || {
  emit: () => true,
  to: () => ({ emit: () => true }),
};

export const isUserOnline = (userId) => connectedUsers.has(userId);
export const getConnectedUsers = () => connectedUsers;
export const getAllOnlineUsers = () => Array.from(connectedUsers.keys());
export const isUserInCall = (userId) => usersInCall.has(userId);
export const getUserCallInfo = (userId) => usersInCall.get(userId) || null;
export const getAllUsersInCalls = () => Array.from(usersInCall.entries()).map(([userId, callInfo]) => ({
  userId,
  ...callInfo,
}));

// New call management functions
export const getActiveCalls = () => {
  return Array.from(activeCalls.entries()).map(([meetingId, callData]) => ({
    meetingId,
    ...callData
  }));
};

export const isUserAvailableForCall = (userId) => {
  return connectedUsers.has(userId) && !usersInCall.has(userId);
};

export const getCallParticipants = (meetingId) => {
  return activeCalls.has(meetingId) 
    ? activeCalls.get(meetingId).participants 
    : [];
};