import Meeting from "../models/Meeting.js";
import User from "../models/User.js";
import Payment from "../models/Payment.js";
import { generateToken } from "../services/agora-token.service.js";
import { sendNotification } from "../services/notification.service.js";
import crypto from "crypto";

// Utility functions for time conversion
const convertToIST = (utcTime) => {
  const date = new Date(utcTime);
  return new Date(date.getTime()); // Add 5.5 hours for IST
};

const convertFromIST = (istTime) => {
  const date = new Date(istTime);
  return new Date(date.getTime() - 5.5 * 60 * 60 * 1000); // Subtract 5.5 hours to get UTC
};

const generateShortChannelName = (userId, participantId) => {
  const timestamp = Date.now().toString(16); // Convert timestamp to hex
  const hash = crypto
    .createHash("md5")
    .update(`${userId}${participantId}`)
    .digest("hex")
    .slice(0, 4); // Take only the first 4 characters for uniqueness

  return `${timestamp}${hash}`;
};

export const createNewMeeting = async (req, res) => {
  try {
    const {
      userId,
      participantId,
      type,
      scheduledTime,
      duration = 30,
      isInstatalk = false,
      isFriend = false,
    } = req.body;

    // Check users and generate channel name and token
    const user = await User.findById(userId);
    const participant = await User.findById(participantId);

    if (!user || !participant) {
      return res.status(404).json({ message: "User not found" });
    }

    // Check if either user is busy
    // if (user.status === "busy" || participant.status === "busy") {
    //   return res.status(400).json({ message: "One of the users is currently busy in another meeting." });
    // }

    // Check if either user has blocked the other
    if (user.blockedUsers && user.blockedUsers.includes(participantId)) {
      return res.status(403).json({ message: "You cannot create a meeting with this user as they are blocked." });
    }
    
    if (participant.blockedUsers && participant.blockedUsers.includes(userId)) {
      return res.status(403).json({ message: "This user has blocked you. You cannot create a meeting." });
    }

    // Check if the participant has the requested service enabled
    const participantEarningsEnabled = participant.earningsEnabled || {
      chat: true,
      voice: true,
      video: true,
      live: true,
      instaTalk: true,
      subscription: true,
    };
    
    let isServiceEnabled = true;
    switch (type) {
      case "chat":
        isServiceEnabled = participantEarningsEnabled.chat;
        break;
      case "voice":
        isServiceEnabled = participantEarningsEnabled.voice;
        break;
      case "video":
        isServiceEnabled = participantEarningsEnabled.video;
        break;
      default:
        isServiceEnabled = true;
    }
    
    if (!isServiceEnabled) {
      return res.status(400).json({ 
        message: `${participant.name} has disabled ${type} meetings. Please try a different service.` 
      });
    }

    // Check if either user is unavailable on the scheduled date
    const scheduledDate = new Date(scheduledTime);
    const normalizedScheduledDate = new Date(Date.UTC(scheduledDate.getUTCFullYear(), scheduledDate.getUTCMonth(), scheduledDate.getUTCDate()));
    console.log('DEBUG scheduledDate:', scheduledDate, 'normalized:', normalizedScheduledDate);
    console.log('DEBUG user unavailableDates:', user.unavailableDates);
    console.log('DEBUG participant unavailableDates:', participant.unavailableDates);
    const isUserUnavailable = user.unavailableDates && user.unavailableDates.some(d => {
      const dDate = new Date(d.type || d);
      const normalized = new Date(Date.UTC(dDate.getUTCFullYear(), dDate.getUTCMonth(), dDate.getUTCDate()));
      console.log('DEBUG compare user:', normalized, 'vs', normalizedScheduledDate);
      return normalized.getTime() === normalizedScheduledDate.getTime();
    });
    const isParticipantUnavailable = participant.unavailableDates && participant.unavailableDates.some(d => {
      const dDate = new Date(d.type || d);
      const normalized = new Date(Date.UTC(dDate.getUTCFullYear(), dDate.getUTCMonth(), dDate.getUTCDate()));
      console.log('DEBUG compare participant:', normalized, 'vs', normalizedScheduledDate);
      return normalized.getTime() === normalizedScheduledDate.getTime();
    });
    if (isUserUnavailable || isParticipantUnavailable) {
      console.log('DEBUG: One of the users is unavailable on the selected date.');
      return res.status(400).json({ message: 'One of the users is unavailable on the selected date.' });
    }

    // Set both users to busy
    // user.status = "busy";
    // participant.status = "busy";
    // await user.save();
    // await participant.save();

    // Get the rate from participant's earnings based on meeting type
    let amount = 0;
    if (participant.earnings) {
      switch (type) {
        case "chat":
          amount = participant.earnings.chat || 0;
          break;
        case "voice":
          amount = participant.earnings.voice || 0;
          break;
        case "video":
          amount = participant.earnings.video || 0;
          break;
        default:
          amount = 0;
      }
    }

    // Check available balance (walletBalance - blockedFunds)
    const availableBalance = (user.walletBalance || 0) - (user.blockedFunds || 0);
    if (availableBalance < amount) {
      return res.status(400).json({ message: 'Insufficient available balance. Some funds may be blocked due to withdrawal request.' });
    }

    console.log(`Meeting type: ${type}, Amount: ${amount}`);

    // Generate a consistent channel name
    const channelName = generateShortChannelName(userId, participantId);

    // Generate token with uid 0
    const token = await generateToken(channelName, 0);

    console.log(`Meeting creation details:
      Channel: ${channelName}
      Token: ${token}
      User ID: ${userId}
      Type: ${type}
    `);

    if (!token) {
      throw new Error("Token generation failed");
    }

    // Create meeting data with required amount field
    const meetingData = {
      user: userId,
      participant: participantId,
      type,
      amount: amount, // Add the amount here
      scheduledTime: convertFromIST(scheduledTime),
      duration,
      status: "waiting",
      channelName,
      token,
      agora: {
        channel: channelName,
        token: token,
        uid: 0,
      },
      hidden: true,
    };

    // Create new meeting
    const meeting = await Meeting.create(meetingData);

    // Send notification
    const notificationData = {
      meetingId: meeting._id.toString(),
      channelName,
      token,
      type,
      callerId: userId,
      callerName: user.name || "Unknown",
      callerProfilePicture: user.profilePicture || "",
      duration,
      callRate: amount,
      isVideo: type === "video",
      meetingType: "regularMeeting",
      isInstatalk: isInstatalk,
      action: "call",
      callerImage:
        user.profilePicture ||
        (user.photos && user.photos.length > 0 ? user.photos[0] : ""),
      callerRating: user.rating || 0,
      isFriend: isFriend,
    };

    await sendNotification(
      participant.deviceToken,
      "Incoming Call",
      `${user.name || "Someone"} is calling you`,
      notificationData
    );

    return res.status(201).json({
      success: true,
      data: { meeting, token, channelName },
    });
  } catch (error) {
    console.error("Error in createNewMeeting:", error);
    res.status(500).json({
      success: false,
      message: error.message,
      error: error.stack,
    });
  }
};

export const initiateNormalCall = async (req, res) => {
  try {
    const {
      userId,
      participantId,
      type,
      scheduledTime,
      duration = 30.0,
      isInstatalk = false,
      meetingId, // Optional meeting ID for existing meetings
    } = req.body;

    // Check users and generate channel name and token
    const user = await User.findById(userId);
    const participant = await User.findById(participantId);

    if (!user || !participant) {
      return res.status(404).json({ message: "User not found" });
    }

    // Get the rate from participant's earnings based on meeting type
    let amount = 0;
    if (participant.earnings) {
      switch (type) {
        case "chat":
          amount = participant.earnings.chat || 0;
          break;
        case "voice":
          amount = participant.earnings.voice || 0;
          break;
        case "video":
          amount = participant.earnings.video || 0;
          break;
        default:
          amount = 0;
      }
    }

    console.log(`Meeting type: ${type}, Amount: ${amount}`);

    // Generate a consistent channel name
    const channelName = generateShortChannelName(userId, participantId);

    // Generate token with uid 0
    const token = await generateToken(channelName, 0);

    console.log(`Meeting creation details:
      Channel: ${channelName}
      Token: ${token}
      User ID: ${userId}
      Type: ${type}
    `);

    if (!token) {
      throw new Error("Token generation failed");
    }

    // Create new meeting
    // const meeting = await Meeting.create(meetingData);
    const meeting = await Meeting.findById(meetingId);

    // Send notification
    const notificationData = {
      meetingId: meeting._id.toString(),
      channelName,
      token,
      type,
      callerId: userId,
      callerName: user.name || "Unknown",
      callerProfilePicture: user.profilePicture || "",
      duration,
      callRate: amount,
      isVideo: type === "video",
      meetingType: "regularMeeting",
      isInstatalk: isInstatalk,
      action: "call",
      callerImage:
        user.profilePicture ||
        (user.photos && user.photos.length > 0 ? user.photos[0] : ""),
      callerRating: user.rating || 0,
    };

    await sendNotification(
      participant.deviceToken,
      "Incoming Call",
      `${user.name || "Someone"} is calling you`,
      notificationData
    );

    return res.status(201).json({
      success: true,
      data: { meeting, token, channelName },
    });
  } catch (error) {
    console.error("Error in createNewMeeting:", error);
    res.status(500).json({
      success: false,
      message: error.message,
      error: error.stack,
    });
  }
};

export const createNewMeetingWithoutToken = async (req, res) => {
  try {
    const {
      userId,
      participantId,
      type,
      scheduledTime,
      duration = 30,
    } = req.body;

    // Check users and generate channel name and token
    const user = await User.findById(userId);
    const participant = await User.findById(participantId);

    if (!user || !participant) {
      return res.status(404).json({ message: "User not found" });
    }

    // Get the rate from participant's earnings based on meeting type
    let amount = 0;
    if (participant.earnings) {
      switch (type) {
        case "chat":
          amount = participant.earnings.chat || 0;
          break;
        case "voice":
          amount = participant.earnings.voice || 0;
          break;
        case "video":
          amount = participant.earnings.video || 0;
          break;
        default:
          amount = 0;
      }
    }

    console.log(`Meeting type: ${type}, Amount: ${amount}`);

    // Generate a consistent channel name
    const channelName = generateShortChannelName(userId, participantId);

    // Generate token with uid 0
    const token = await generateToken(channelName, 0);

    console.log(`Meeting creation details:
      Channel: ${channelName}
      Token: ${token}
      User ID: ${userId}
      Type: ${type}
    `);

    if (!token) {
      throw new Error("Token generation failed");
    }

    // Check if either user is unavailable on the scheduled date
    const scheduledDate = new Date(scheduledTime);
    const normalizedScheduledDate = new Date(Date.UTC(scheduledDate.getUTCFullYear(), scheduledDate.getUTCMonth(), scheduledDate.getUTCDate()));
    console.log('DEBUG scheduledDate (no token):', scheduledDate, 'normalized:', normalizedScheduledDate);
    console.log('DEBUG user unavailableDates (no token):', user.unavailableDates);
    console.log('DEBUG participant unavailableDates (no token):', participant.unavailableDates);
    const isUserUnavailable = user.unavailableDates && user.unavailableDates.some(d => {
      const dDate = new Date(d.type || d);
      const normalized = new Date(Date.UTC(dDate.getUTCFullYear(), dDate.getUTCMonth(), dDate.getUTCDate()));
      console.log('DEBUG compare user (no token):', normalized, 'vs', normalizedScheduledDate);
      return normalized.getTime() === normalizedScheduledDate.getTime();
    });
    const isParticipantUnavailable = participant.unavailableDates && participant.unavailableDates.some(d => {
      const dDate = new Date(d.type || d);
      const normalized = new Date(Date.UTC(dDate.getUTCFullYear(), dDate.getUTCMonth(), dDate.getUTCDate()));
      console.log('DEBUG compare participant (no token):', normalized, 'vs', normalizedScheduledDate);
      return normalized.getTime() === normalizedScheduledDate.getTime();
    });
    if (isUserUnavailable || isParticipantUnavailable) {
      console.log('DEBUG: One of the users is unavailable on the selected date. (no token)');
      return res.status(400).json({ message: 'One of the users is unavailable on the selected date.' });
    }

    // Create meeting data with required amount field
    const meetingData = {
      user: userId,
      participant: participantId,
      type,
      amount: amount, // Add the amount here
      scheduledTime: convertFromIST(scheduledTime),
      duration,
      status: "waiting",
      channelName,
      token,
      agora: {
        channel: channelName,
        token: token,
        uid: 0,
      },
    };

    // Create new meeting
    const meeting = await Meeting.create(meetingData);
    const newPayment = new Payment({
      sender: userId,
      receiver: participantId,
      amount,
      paymentType: "wallet_payment",
      paymentStatus: "success",
      title: "Wallet Payment",
      notes: "Wallet Payment",
      merchantReferenceId: meeting._id,
    });

    await newPayment.save();
    console.log("Payment saved successfully:", newPayment);

    // Send notification
    const notificationData = {
      meetingId: meeting._id.toString(),
      type: "chat",
      callerId: userId,
      callerName: user.name || "Unknown",
      callerProfilePicture: user.profilePicture || "",
      duration,
      callRate: amount,
      // isVideo: type === "video",
      // meetingType: "regularMeeting",
      isInstatalk: false,
      callerImage:
        user.profilePicture ||
        (user.photos && user.photos.length > 0 ? user.photos[0] : ""),
      callerRating: user.rating || 0,
    };

    await sendNotification(
      participant.deviceToken,
      "Scheduled Meeting",
      `${user.name || "Someone"} scheduled a meeting with you`,
      notificationData
    );

    return res.status(201).json({
      success: true,
      data: { meeting, token, channelName },
    });
  } catch (error) {
    console.error("Error in createNewMeeting:", error);
    res.status(500).json({
      success: false,
      message: error.message,
      error: error.stack,
    });
  }
};

// 📌 Fetch all meetings for a user
export const getMeetings = async (req, res) => {
  try {
    const { userId } = req.params;
    const meetings = await Meeting.find({
      $and: [
        {
          $or: [{ user: userId }, { participant: userId }],
        },
        { hidden: false },
      ],
    })
      .populate({
        path: "user",
        select: "-password", // Exclude password but include all other fields
      })
      .populate({
        path: "participant",
        select: "-password", // Exclude password but include all other fields
      })
      .sort({ scheduledTime: -1 });

    // Convert scheduledTime to IST for each meeting and process async tokens
    const meetingsWithIST = await Promise.all(
      meetings.map(async (meeting) => {
        const meetingObj = meeting.toObject();
        meetingObj.scheduledTime = convertToIST(meeting.scheduledTime);

        // Add Agora connection credentials
        // For future calls, check if the token exists and generate a new one if needed
        // This ensures that old meetings can still be used for calls
        if (!meetingObj.token || !meetingObj.channelName) {
          const channelName = generateShortChannelName(
            meetingObj.user._id.toString(),
            meetingObj.participant._id.toString()
          );

          meetingObj.channelName = channelName;
          // Generate a new token for this session
          // Note: In production, you'd want to store this token update
          meetingObj.token = await generateToken(channelName, 0);
        }

        return meetingObj;
      })
    );

    res.status(200).json({ success: true, meetings: meetingsWithIST });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
export const getCurrentMeeting = async (req, res) => {
  try {
    const { meetingId } = req.params;

    // Find the specific meeting by ID
    const meeting = await Meeting.findById(meetingId)
      .populate({
        path: "user",
        select: "-password", // Exclude password but include all other fields
      })
      .populate({
        path: "participant",
        select: "-password", // Exclude password but include all other fields
      });

    if (!meeting) {
      return res.status(404).json({
        success: false,
        message: "Meeting not found",
      });
    }

    // Convert meeting to object for manipulation
    const meetingObj = meeting.toObject();
    meetingObj.scheduledTime = convertToIST(meeting.scheduledTime);

    // Add Agora connection credentials if needed
    if (!meetingObj.token || !meetingObj.channelName) {
      const channelName = generateShortChannelName(
        meetingObj.user._id.toString(),
        meetingObj.participant._id.toString()
      );

      meetingObj.channelName = channelName;
      // Generate a new token for this session
      meetingObj.token = await generateToken(channelName, 0);
    }

    res.status(200).json({
      success: true,
      meeting: meetingObj,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 📌 Update meeting status (e.g., start or complete meeting)
export const updateMeetingStatus = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const { status } = req.body;

    const meeting = await Meeting.findById(meetingId);
    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found" });
    }

    const user = await User.findById(meeting.user);
    const participant = await User.findById(meeting.participant);
    
    if (status === "accepted") {
      // Check if this is the first acceptance
      if (!meeting.acceptedBy) {
        meeting.acceptedBy = req.user._id;
        meeting.acceptedAt = new Date();
        
        // Notify the other user about acceptance
        const otherUser = meeting.user.toString() === req.user._id.toString() ? participant : user;
        if (otherUser && otherUser.deviceToken) {
          await sendNotification(
            otherUser.deviceToken,
            "Call Accepted",
            `${req.user._id.toString() === user._id.toString() ? user.name : participant.name} accepted the call`,
            { 
              meetingId: meeting._id.toString(),
              action: "other_accepted",
              acceptedBy: req.user._id
            }
          );
        }
      } else if (meeting.acceptedBy.toString() !== req.user._id.toString()) {
        // Both users have accepted, start the meeting
        meeting.status = "ongoing";
        meeting.startedAt = new Date();
        
        // Deduct wallet when meeting actually starts
        const user = await User.findById(meeting.user);
        const participant = await User.findById(meeting.participant);
      
      if (user && participant) {
        // Check available balance
        const availableBalance = (user.walletBalance || 0) - (user.blockedFunds || 0);
        if (availableBalance < meeting.amount) {
          return res.status(400).json({ 
            message: 'Insufficient available balance. Some funds may be blocked due to withdrawal request.' 
          });
        }
        
        // Deduct from user's wallet
        user.walletBalance = (user.walletBalance || 0) - meeting.amount;
        await user.save();
        
        // Add to participant's wallet
        participant.walletBalance = (participant.walletBalance || 0) + meeting.amount;
        await participant.save();
        
        // Create payment record
        const newPayment = new Payment({
          sender: meeting.user,
          receiver: meeting.participant,
          amount: meeting.amount,
          paymentType: "wallet_payment",
          paymentStatus: "success",
          title: "Wallet Payment",
          notes: "Meeting Payment",
          merchantReferenceId: meeting._id,
        });
        await newPayment.save();
      }
    }
    }
    
    if (status === "completed") {
      meeting.endedAt = new Date();
      // Set both users to online
      await User.findByIdAndUpdate(meeting.user, { status: "online" });
      await User.findByIdAndUpdate(meeting.participant, { status: "online" });
      
      // Send notifications to both users
      if (user.deviceToken) {
        await sendNotification(
          user.deviceToken,
          "Call Ended",
          "The call has been completed",
          { 
            meetingId: meeting._id.toString(),
            action: "completed",
            duration: Math.round((new Date() - meeting.startedAt) / 1000 / 60) // duration in minutes
          }
        );
      }
      if (participant.deviceToken) {
        await sendNotification(
          participant.deviceToken,
          "Call Ended",
          "The call has been completed",
          { 
            meetingId: meeting._id.toString(),
            action: "completed",
            duration: Math.round((new Date() - meeting.startedAt) / 1000 / 60) // duration in minutes
          }
        );
      }
    }
    
    if (status === "rejected") {
      meeting.rejectedBy = req.user._id;
      meeting.rejectedAt = new Date();
      meeting.rejectReason = req.body.rejectReason;
      
      // Notify the other user about rejection
      const otherUser = meeting.user.toString() === req.user._id.toString() ? participant : user;
      if (otherUser && otherUser.deviceToken) {
        await sendNotification(
          otherUser.deviceToken,
          "Call Rejected",
          `${req.user._id.toString() === user._id.toString() ? user.name : participant.name} rejected the call${req.body.rejectReason ? ': ' + req.body.rejectReason : ''}`,
          { 
            meetingId: meeting._id.toString(),
            action: "rejected",
            rejectedBy: req.user._id,
            reason: req.body.rejectReason || ''
          }
        );
      }
    } else if (status === "cancelled") {
      meeting.cancelledBy = req.user._id;
      meeting.cancelledAt = new Date();
      meeting.cancelReason = req.body.cancelReason;
      
      // Notify the other user about cancellation
      const otherUser = meeting.user.toString() === req.user._id.toString() ? participant : user;
      if (otherUser && otherUser.deviceToken) {
        await sendNotification(
          otherUser.deviceToken,
          "Call Cancelled",
          `${req.user._id.toString() === user._id.toString() ? user.name : participant.name} cancelled the call${req.body.cancelReason ? ': ' + req.body.cancelReason : ''}`,
          { 
            meetingId: meeting._id.toString(),
            action: "cancelled",
            cancelledBy: req.user._id,
            reason: req.body.cancelReason || ''
          }
        );
      }
    }
    
    if (status === "missed") {
      meeting.missedAt = new Date();
      
      // Send notification to the user who was called
      if (participant && participant.deviceToken) {
        await sendNotification(
          participant.deviceToken,
          "Missed Call",
          `You missed a call from ${user.name}`,
          { 
            meetingId: meeting._id.toString(),
            action: "missed",
            caller: user._id.toString()
          }
        );
      }
      
      // Also notify the caller that the call was missed
      if (user && user.deviceToken) {
        await sendNotification(
          user.deviceToken,
          "Call Not Answered",
          `${participant.name} missed your call`,
          { 
            meetingId: meeting._id.toString(),
            action: "missed",
            recipient: participant._id.toString()
          }
        );
      }
    }
    
    // Handle early termination (cancelled, rejected, etc.)
    if (status === "cancelled" || status === "rejected" || status === "missed") {
      // Full refund to user (sender) if receiver leaves or doesn't accept
      const user = await User.findById(meeting.user);
      const participant = await User.findById(meeting.participant);
      
      if (user && participant) {
        // Check if payment was already made (for safety)
        const existingPayment = await Payment.findOne({
          merchantReferenceId: meeting._id,
          paymentType: "wallet_payment",
          paymentStatus: "success"
        });
        
        if (existingPayment) {
          // Full refund to user (sender)
          user.walletBalance = (user.walletBalance || 0) + meeting.amount;
          await user.save();
          
          // Deduct from participant (receiver)
          participant.walletBalance = Math.max(0, (participant.walletBalance || 0) - meeting.amount);
          await participant.save();
          
          // Create full refund payment record
          const refundPayment = new Payment({
            sender: meeting.participant,
            receiver: meeting.user,
            amount: meeting.amount,
            paymentType: "wallet_payment",
            paymentStatus: "success",
            title: "Full Meeting Refund",
            notes: `Full refund - receiver left or didn't accept`,
            merchantReferenceId: meeting._id,
          });
          await refundPayment.save();
        }
      }
      
      // Set both users to online
      await User.findByIdAndUpdate(meeting.user, { status: "online" });
      await User.findByIdAndUpdate(meeting.participant, { status: "online" });
    }

    meeting.status = status;
    await meeting.save();

    res.status(200).json({ success: true, meeting });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// New function to renew a meeting
export const renewMeeting = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const {
      userId, // User who is renewing
      duration = 5, // Default 30 minutes if not specified
      paymentDetails = null, // Optional payment information
    } = req.body;

    // Find the meeting and verify it exists
    const meeting = await Meeting.findById(meetingId);
    if (!meeting) {
      return res.status(404).json({
        success: false,
        message: "Meeting not found",
      });
    }

    // Verify user is part of the meeting
    const isUserOne = meeting.user.toString() === userId;
    const isUserTwo = meeting.participant.toString() === userId;

    if (!isUserOne && !isUserTwo) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized to renew this meeting",
      });
    }

    // Check if users still exist
    const user = await User.findById(meeting.user);
    const participant = await User.findById(meeting.participant);

    if (!user || !participant) {
      return res.status(404).json({
        success: false,
        message: "One of the meeting participants no longer exists",
      });
    }

    // Update renewal data
    const updateData = {
      // Update duration and last renewed timestamp
      duration: duration,
      lastRenewedAt: new Date(),
      // Reset completed status if it was marked as completed
      isCompleted: false,
      // Set status back to waiting if it was completed
      status: meeting.status === "completed" ? "waiting" : meeting.status,
      // Increment renewal count
      $inc: { renewalCount: 1 },
    };

    // Add to renewal history
    updateData.$push = {
      renewalHistory: {
        renewedAt: new Date(),
        renewedBy: userId,
        duration: duration,
        amount: participant.earnings[meeting.type] || meeting.amount, // Use original amount if no specific earnings
      },
    };

    // If payment details are provided, add to payment history
    if (paymentDetails) {
      updateData.$push.paymentHistory = {
        paidAt: new Date(),
        paidBy: userId,
        amount:
          paymentDetails.amount ||
          participant.earnings[meeting.type] ||
          meeting.amount,
        transactionId: paymentDetails.transactionId,
      };
    }

    // Generate Agora token and channel name for the renewed meeting
    const channelName = `${generateShortChannelName(
      meeting.user,
      meeting.participant
    )}`;
    const token = generateToken(channelName, "");

    // Update the meeting document
    const updatedMeeting = await Meeting.findByIdAndUpdate(
      meetingId,
      updateData,
      {
        new: true,
        runValidators: true,
      }
    );

    // Handle notification to the other user
    const otherUserId = isUserOne ? meeting.participant : meeting.user;
    const renewingUser = isUserOne ? user : participant;
    const otherUser = isUserOne ? participant : user;

    if (otherUser && otherUser.deviceToken && renewingUser) {
      await sendNotification(
        otherUser.deviceToken,
        "Meeting Renewed",
        `${renewingUser.name} has renewed your meeting for ${duration} minutes.`,
        {
          meetingId: meeting._id.toString(),
          channelName,
          type: meeting.type,
          action: "renewal",
          callerName: renewingUser.name || "Unknown User",
          callerProfilePicture: renewingUser.profilePicture || "",
          callerId: renewingUser._id.toString(),
          duration: duration,
          meetingType: "regularMeeting",
          isInstatalk: false,
          callRate: participant.earnings[meeting.type] || meeting.amount || 0,
          callerRating: renewingUser.rating || 0,
        }
      );
    }

    return res.status(200).json({
      success: true,
      message: "Meeting renewed successfully",
      data: {
        meeting: updatedMeeting,
        token,
        channelName,
      },
    });
  } catch (error) {
    console.error("Error renewing meeting:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// New function to get meeting history and analytics for a user
export const getMeetingHistory = async (req, res) => {
  try {
    const { userId } = req.params;

    // Find all meeting sessions where the user is involved
    const meetings = await Meeting.find({
      $or: [{ user: userId }, { participant: userId }],
    })
      .populate({
        path: "user",
        select: "name username profilePicture",
      })
      .populate({
        path: "participant",
        select: "name username profilePicture",
      })
      .populate({
        path: "renewalHistory.renewedBy",
        select: "name username profilePicture",
      })
      .populate({
        path: "paymentHistory.paidBy",
        select: "name username profilePicture",
      })
      .sort({ lastRenewedAt: -1 });

    if (!meetings || meetings.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No meeting history found for this user",
        data: {
          totalMeetings: 0,
          analytics: {
            totalRenewals: 0,
            totalPayments: 0,
            totalAmount: 0,
            totalTimeUsed: 0,
            typeCounts: {
              voice: 0,
              video: 0,
              chat: 0,
            },
          },
          meetings: [],
        },
      });
    }

    // Calculate analytics
    let totalRenewals = 0;
    let totalPayments = 0;
    let totalAmount = 0;
    let totalTimeUsed = 0;

    const typeCounts = {
      voice: 0,
      video: 0,
      chat: 0,
    };

    // Process meeting data to calculate analytics
    const processedMeetings = meetings.map((meeting) => {
      // Update type counts
      typeCounts[meeting.type] = (typeCounts[meeting.type] || 0) + 1;

      // Calculate renewals for this meeting
      const renewalsCount = meeting.renewalHistory
        ? meeting.renewalHistory.length
        : 0;
      totalRenewals += renewalsCount;

      // Calculate payments for this meeting
      const paymentsCount = meeting.paymentHistory
        ? meeting.paymentHistory.length
        : 0;
      totalPayments += paymentsCount;

      // Calculate total payment amount
      let meetingTotalAmount = meeting.amount || 0; // Initial meeting amount
      if (meeting.paymentHistory && meeting.paymentHistory.length) {
        meeting.paymentHistory.forEach((payment) => {
          totalAmount += payment.amount || 0;
          meetingTotalAmount += payment.amount || 0;
        });
      } else {
        totalAmount += meetingTotalAmount;
      }

      // Calculate time used
      // Base duration + additional time from renewals
      const timeUsed = (meeting.duration || 30) * (renewalsCount + 1);
      totalTimeUsed += timeUsed;

      // Determine if user is creator or participant
      const isCreator = meeting.user._id.toString() === userId;
      const otherUser = isCreator ? meeting.participant : meeting.user;

      // Format meeting data for response
      return {
        id: meeting._id,
        type: meeting.type,
        otherUser: {
          id: otherUser._id,
          name: otherUser.name,
          username: otherUser.username,
          profilePicture: otherUser.profilePicture,
        },
        status: meeting.status,
        duration: meeting.duration || 30,
        amount: meeting.amount,
        scheduledTime: convertToIST(meeting.scheduledTime),
        startedAt: meeting.startedAt ? convertToIST(meeting.startedAt) : null,
        endedAt: meeting.endedAt ? convertToIST(meeting.endedAt) : null,
        lastRenewedAt: meeting.lastRenewedAt
          ? convertToIST(meeting.lastRenewedAt)
          : null,
        renewalCount: renewalsCount,
        isCompleted: meeting.isCompleted,
        acceptedByParticipant: meeting.acceptedByParticipant,
        timeUsed: timeUsed, // in minutes
        paymentsInfo: {
          count: paymentsCount + 1, // +1 for initial payment
          totalAmount: meetingTotalAmount,
        },
      };
    });

    // Prepare final response with analytics
    const response = {
      success: true,
      data: {
        totalMeetings: meetings.length,
        analytics: {
          totalRenewals,
          totalPayments: totalPayments + meetings.length, // Add initial payments
          totalAmount,
          totalTimeUsed, // in minutes
          typeCounts,
        },
        meetings: processedMeetings,
      },
    };

    return res.status(200).json(response);
  } catch (error) {
    console.error("Error fetching meeting history:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// New function to reject a call
export const rejectCall = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const { status, timestamp } = req.body;
    const userId = req.user._id; // From authentication middleware

    console.log(
      `Call rejection request for meeting ${meetingId} by user ${userId}`
    );

    // Find the meeting in the database
    const meeting = await Meeting.findById(meetingId);

    if (!meeting) {
      return res.status(404).json({
        success: false,
        message: "Meeting not found",
      });
    }

    const isParticipant =
      meeting.user.toString() === userId.toString() ||
      meeting.participant.toString() === userId.toString();

    if (!isParticipant) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to reject this call",
      });
    }

    meeting.status = "rejected";
    meeting.rejectedAt = timestamp || new Date();
    meeting.rejectedBy = userId;
    await meeting.save();

    const otherUserId =
      meeting.user.toString() === userId.toString()
        ? meeting.participant
        : meeting.user;

    return res.status(200).json({
      success: true,
      message: "Call rejected successfully",
    });
  } catch (error) {
    console.error("Error rejecting call:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

// Get the status of a call/meeting
export const getCallStatus = async (req, res) => {
  try {
    const { meetingId } = req.params;

    // Find the meeting in the database
    const meeting = await Meeting.findById(meetingId);

    if (!meeting) {
      return res.status(404).json({
        success: false,
        message: "Meeting not found",
      });
    }

    return res.status(200).json({
      success: true,
      status: meeting.status,
      rejectedAt: meeting.rejectedAt,
      rejectedBy: meeting.rejectedBy,
    });
  } catch (error) {
    console.error("Error fetching call status:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

export const getUserStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).select('status');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(200).json({ status: user.status });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const cancelMeeting = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const meeting = await Meeting.findById(meetingId);
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found' });
    }
    // Only allow cancel if not already cancelled, completed, or rejected
    if (
      meeting.status === 'cancelled' ||
      meeting.status === 'completed' ||
      meeting.status === 'rejected' ||
      new Date(meeting.scheduledTime).getTime() < Date.now()
    ) {
      return res.status(400).json({ message: 'Meeting cannot be cancelled.' });
    }
    // Set both users to online if they exist
    await User.findByIdAndUpdate(meeting.user, { status: 'online' });
    await User.findByIdAndUpdate(meeting.participant, { status: 'online' });
    meeting.status = 'cancelled';
    meeting.cancelledAt = new Date();
    await meeting.save();
    return res.status(200).json({ success: true, message: 'Meeting cancelled successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// New function to handle receiver leaving during active meeting
export const receiverLeftMeeting = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const { leftBy } = req.body; // ID of the user who left (receiver)
    
    const meeting = await Meeting.findById(meetingId);
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found' });
    }

    // Verify that the user who left is the receiver (participant)
    if (meeting.participant.toString() !== leftBy) {
      return res.status(403).json({ message: 'Only the receiver can trigger this action.' });
    }

    // Only allow this action if meeting is ongoing
    if (meeting.status !== 'ongoing') {
      return res.status(400).json({ message: 'Meeting is not in ongoing status.' });
    }

    // Cancel the meeting and handle refund
    meeting.status = 'cancelled';
    meeting.cancelledAt = new Date();
    meeting.rejectionReason = 'Receiver left during meeting';
    await meeting.save();

    // Handle full refund to sender (user)
    const user = await User.findById(meeting.user);
    const participant = await User.findById(meeting.participant);
    
    if (user && participant) {
      // Check if payment was already made (for safety)
      const existingPayment = await Payment.findOne({
        merchantReferenceId: meeting._id,
        paymentType: "wallet_payment",
        paymentStatus: "success"
      });
      
      if (existingPayment) {
        // Full refund to user (sender)
        user.walletBalance = (user.walletBalance || 0) + meeting.amount;
        await user.save();
        
        // Deduct from participant (receiver)
        participant.walletBalance = Math.max(0, (participant.walletBalance || 0) - meeting.amount);
        await participant.save();
        
        // Create full refund payment record
        const refundPayment = new Payment({
          sender: meeting.participant,
          receiver: meeting.user,
          amount: meeting.amount,
          paymentType: "wallet_payment",
          paymentStatus: "success",
          title: "Full Meeting Refund",
          notes: `Full refund - receiver left during meeting`,
          merchantReferenceId: meeting._id,
        });
        await refundPayment.save();
      }
    }
    
    // Set both users to online
    await User.findByIdAndUpdate(meeting.user, { status: 'online' });
    await User.findByIdAndUpdate(meeting.participant, { status: 'online' });

    return res.status(200).json({ 
      success: true, 
      message: 'Meeting cancelled due to receiver leaving.',
      refunded: true
    });
  } catch (error) {
    console.error('Error in receiverLeftMeeting:', error);
    res.status(500).json({ message: error.message });
  }
};

// Accept a scheduled call and process payment
export const acceptScheduledCall = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const userId = req.user._id; // From authentication middleware

    const meeting = await Meeting.findById(meetingId);
    if (!meeting) return res.status(404).json({ message: "Meeting not found" });

    // Only allow if meeting is waiting and user is a participant
    if (meeting.status !== "waiting" ||
        (meeting.participant.toString() !== userId.toString() && meeting.user.toString() !== userId.toString())) {
      return res.status(403).json({ message: "Not authorized or meeting not in waiting state" });
    }

    // Set status to ongoing and process payment (copy logic from updateMeetingStatus)
    meeting.status = "ongoing";
    meeting.startedAt = new Date();

    const user = await User.findById(meeting.user);
    const participant = await User.findById(meeting.participant);

    // Deduct from caller, credit to receiver
    if (user && participant) {
      const availableBalance = (user.walletBalance || 0) - (user.blockedFunds || 0);
      if (availableBalance < meeting.amount) {
        return res.status(400).json({ message: 'Insufficient available balance.' });
      }
      user.walletBalance -= meeting.amount;
      participant.walletBalance += meeting.amount;
      await user.save();
      await participant.save();
      // Create payment record as in updateMeetingStatus
      const Payment = (await import('../models/Payment.js')).default;
      const newPayment = new Payment({
        sender: meeting.user,
        receiver: meeting.participant,
        amount: meeting.amount,
        paymentType: "wallet_payment",
        paymentStatus: "success",
        title: "Wallet Payment",
        notes: "Meeting Payment",
        merchantReferenceId: meeting._id,
      });
      await newPayment.save();
    }

    await meeting.save();

    // Optionally notify both users that the call is now ongoing

    res.status(200).json({ success: true, meeting });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
