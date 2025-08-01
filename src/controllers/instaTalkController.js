import InstaTalk from "../models/instaTalk.js";
import User from "../models/User.js";
import { generateToken } from "../services/agora-token.service.js";
import { sendNotification } from "../services/notification.service.js";
import crypto from "crypto";

const generateShortChannelName = (userId, participantId) => {
  const timestamp = Date.now().toString(16); // Convert timestamp to hex
  const hash = crypto
    .createHash("md5")
    .update(`${userId}${participantId}`)
    .digest("hex")
    .slice(0, 4); // Take only the first 4 characters for uniqueness

  return `${timestamp}${hash}`;
};

export const checkExistingInstaTalk = async (req, res) => {
  try {
    const { userId, participantId } = req.body;
    // Check if a meeting already exists with these users
    const existingMeeting = await InstaTalk.findOne({
      $or: [
        { user: userId, participant: participantId },
        // { user: participantId, participant: userId },
      ],
    });

    if (existingMeeting) {
      return res.status(200).json({
        success: true,
      });
    }

    // Add response for when no meeting is found
    return res.status(200).json({
      success: false,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createNewMeeting = async (req, res) => {
  try {
    const {
      userId,
      participantId,
      type,
      scheduledTime,
      duration = 1,
    } = req.body;

    // Check if users exist
    const user = await User.findById(userId);
    const participant = await User.findById(participantId);
    if (!user || !participant) {
      return res.status(404).json({ message: "User not found" });
    }

    // Check if either user has blocked the other
    if (user.blockedUsers && user.blockedUsers.includes(participantId)) {
      return res.status(403).json({ message: "You cannot create an InstaTalk with this user as they are blocked." });
    }
    
    if (participant.blockedUsers && participant.blockedUsers.includes(userId)) {
      return res.status(403).json({ message: "This user has blocked you. You cannot create an InstaTalk." });
    }

    // Check if either user is unavailable on the scheduled date (robust UTC normalization)
    const scheduledDate = new Date(scheduledTime);
    const normalizedScheduledDate = new Date(Date.UTC(scheduledDate.getUTCFullYear(), scheduledDate.getUTCMonth(), scheduledDate.getUTCDate()));
    console.log('DEBUG InstaTalk scheduledDate:', scheduledDate, 'normalized:', normalizedScheduledDate);
    console.log('DEBUG InstaTalk user unavailableDates:', user.unavailableDates);
    console.log('DEBUG InstaTalk participant unavailableDates:', participant.unavailableDates);
    const isUserUnavailable = user.unavailableDates && user.unavailableDates.some(d => {
      const dDate = new Date(d.type || d);
      const normalized = new Date(Date.UTC(dDate.getUTCFullYear(), dDate.getUTCMonth(), dDate.getUTCDate()));
      console.log('DEBUG InstaTalk compare user:', normalized, 'vs', normalizedScheduledDate);
      return normalized.getTime() === normalizedScheduledDate.getTime();
    });
    const isParticipantUnavailable = participant.unavailableDates && participant.unavailableDates.some(d => {
      const dDate = new Date(d.type || d);
      const normalized = new Date(Date.UTC(dDate.getUTCFullYear(), dDate.getUTCMonth(), dDate.getUTCDate()));
      console.log('DEBUG InstaTalk compare participant:', normalized, 'vs', normalizedScheduledDate);
      return normalized.getTime() === normalizedScheduledDate.getTime();
    });
    if (isUserUnavailable || isParticipantUnavailable) {
      console.log('DEBUG InstaTalk: One of the users is unavailable on the selected date.');
      return res.status(400).json({ message: 'One of the users is unavailable on the selected date.' });
    }

    // Check if an InstaTalk with the same type and users already exists
    // const existingInstaTalk = await InstaTalk.findOne({
    //   $or: [
    //     { user: userId, participant: participantId, type: type },
    //     { user: participantId, participant: userId, type: type },
    //   ],
    // });
    const existingInstaTalk = await InstaTalk.findOne({
      user: userId,
      participant: participantId,
      type: type,
    });

    if (existingInstaTalk) {
      console.log(
        `Found existing InstaTalk of type ${type}, renewing instead of creating new one`
      );

      // Generate token for the renewed InstaTalk
      const channelName = generateShortChannelName(
        existingInstaTalk.user,
        existingInstaTalk.participant
      );
      const token = generateToken(channelName, "");

      // Update renewal data
      const updateData = {
        userOneTimeUsed: false,
        userTwoTimeUsed: false,
        status: "waiting",
        startedAt: null,
        endedAt: null,
        scheduledTime: scheduledTime,
        duration: duration,
        lastRenewedAt: new Date(),
        $inc: { renewalCount: 1 },
      };

      // Add to renewal history
      updateData.$push = {
        renewalHistory: {
          renewedAt: new Date(),
          renewedBy: userId,
          duration: duration,
        },
      };

      // Update the InstaTalk document
      const updatedInstaTalk = await InstaTalk.findByIdAndUpdate(
        existingInstaTalk._id,
        updateData,
        {
          new: true,
          runValidators: true,
        }
      );

      // Send notification to participant about the renewed InstaTalk request
      const notificationData = {
        meetingId: existingInstaTalk._id.toString(),
        channelName,
        type: "instaTalk",
        requestType: type,
        duration: duration,
        action: "renewal",
        callerName: user.name,
        callerProfilePicture: user.profilePicture,
      };
      console.log(
        `${user.name} wants to have a quick ${type} chat with you for ${duration} minutes!`
      );

      await sendNotification(
        participant.deviceToken,
        "InstaTalk Request",
        `${user.name} wants to have a quick ${type} chat with you for ${duration} minutes!`,
        notificationData
      );

      return res.status(200).json({
        success: true,
        message: "InstaTalk renewed instead of creating new one",
        data: {
          meeting: updatedInstaTalk,
          token,
          channelName,
        },
      });
    }
    const channelName = `${generateShortChannelName(userId, participantId)}`;
    const token = generateToken(channelName, ""); // UID 0 for the first user

    const newMeeting = new InstaTalk({
      user: userId,
      participant: participantId,
      type,
      scheduledTime,
      userOneTimeUsed: false,
      userTwoTimeUsed: false,
      acceptedByParticipant: false,
      // New fields from the schema update
      duration: duration,
      lastRenewedAt: new Date(),
      renewalCount: 0,
      renewalHistory: [], // Initialize with empty array
      paymentHistory: [], // Initialize with empty array
      trialUsed: true, // Mark first usage as trial
    });

    await newMeeting.save();

    // Send notification to participant about the InstaTalk request
    const notificationData = {
      meetingId: newMeeting._id.toString(),
      channelName,
      type: "instaTalk",
      requestType: type,
      duration: duration,
      // Add additional information
      callerName: user.name || "Unknown User",
      callerProfilePicture: user.profilePicture || "",
      callerId: userId,
      callerImage:
        user.profilePicture ||
        (user.photos && user.photos.length > 0 ? user.photos[0] : ""),
      meetingType: "instaTalk",
      isInstatalk: true,
      action: "instaTalkRequest",
      callRate: user.earnings?.[type] || 0,
      callerRating: user.rating || 0,
    };

    await sendNotification(
      participant.deviceToken,
      "InstaTalk Request", // Simple title
      `${user.name} wants to have a quick ${type} chat with you.`, // Simple message
      notificationData
    );

    res.status(201).json({
      success: true,
      data: { meeting: newMeeting, token, channelName },
    });
  } catch (error) {
    console.error("Error creating/renewing InstaTalk:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// New endpoint to accept an InstaTalk request
export const acceptInstaTalkRequest = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const { userId } = req.body;

    const meeting = await InstaTalk.findById(meetingId)
      .populate({
        path: "user",
        select: "name username profilePicture deviceToken",
      })
      .populate({
        path: "participant",
        select: "name username profilePicture deviceToken",
      });

    if (!meeting) {
      return res
        .status(404)
        .json({ success: false, message: "InstaTalk not found" });
    }

    // Verify the user is the participant in this meeting
    if (meeting.participant._id.toString() !== userId) {
      return res.status(403).json({
        success: false,
        message: "Only the participant can accept this request",
      });
    }

    // Check available balance (walletBalance - blockedFunds)
    const user = await User.findById(userId);
    const amount = meeting.amount || 0;
    const availableBalance = (user.walletBalance || 0) - (user.blockedFunds || 0);
    if (availableBalance < amount) {
      return res.status(400).json({ success: false, message: 'Insufficient available balance. Some funds may be blocked due to withdrawal request.' });
    }

    // Update the meeting status
    meeting.acceptedByParticipant = true;
    meeting.status = "ongoing";
    meeting.startedAt = new Date();

    await meeting.save();

    // Generate token for the participant
    const channelName = generateShortChannelName(
      meeting.user._id,
      meeting.participant._id
    );
    const token = generateToken(channelName, "");

    // Notify the initiator that the request was accepted
    const initiator = meeting.user;
    if (initiator && initiator.deviceToken) {
      await sendNotification(
        initiator.deviceToken,
        "InstaTalk Accepted",
        `Your InstaTalk request has been accepted!`,
        {
          meetingId: meeting._id.toString(),
          channelName,
          type: meeting.type,
          action: "renewal",
        }
      );
    }

    // Create response with full user objects
    const response = {
      meeting: {
        _id: meeting._id,
        user: meeting.user._id,
        participant: meeting.participant._id,
        type: meeting.type,
        status: meeting.status,
        scheduledTime: meeting.scheduledTime,
        userOneTimeUsed: meeting.userOneTimeUsed,
        userTwoTimeUsed: meeting.userTwoTimeUsed,
        acceptedByParticipant: meeting.acceptedByParticipant,
        trialUsed: meeting.trialUsed,
        duration: meeting.duration,
        lastRenewedAt: meeting.lastRenewedAt,
        renewalHistory: meeting.renewalHistory,
        paymentHistory: meeting.paymentHistory,
        renewalCount: meeting.renewalCount,
        startedAt: meeting.startedAt,
        endedAt: meeting.endedAt,
      },
      user: meeting.user,
      participant: meeting.participant,
      token: token,
      channelName: channelName,
    };

    res.status(200).json({
      success: true,
      data: response,
    });
  } catch (error) {
    console.error("Error accepting InstaTalk:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// New endpoint to update InstaTalk time usage
export const updateInstaTalkTimeUsage = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const { userId, timeUsed } = req.body;

    const meeting = await InstaTalk.findById(meetingId);
    if (!meeting) {
      return res
        .status(404)
        .json({ success: false, message: "InstaTalk not found" });
    }

    // Update the appropriate time used field based on who's updating
    if (meeting.user.toString() === userId) {
      meeting.userOneTimeUsed = timeUsed;
    } else if (meeting.participant.toString() === userId) {
      meeting.userTwoTimeUsed = timeUsed;
    } else {
      return res.status(403).json({
        success: false,
        message: "Unauthorized to update this meeting",
      });
    }

    // Check if both users have used their time, mark meeting as completed
    if (meeting.userOneTimeUsed && meeting.userTwoTimeUsed) {
      meeting.status = "completed";
      meeting.endedAt = new Date();
    }

    await meeting.save();

    res.status(200).json({
      success: true,
      data: { meeting },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Updated endpoint to update time usage
export const updateTimeUsage = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const { userId, field } = req.body;

    // Log the incoming request
    console.log("Update time usage request:", { meetingId, userId, field });

    // First find the meeting and verify it exists
    const meeting = await InstaTalk.findById(meetingId);
    if (!meeting) {
      return res.status(404).json({
        success: false,
        message: "InstaTalk meeting not found",
      });
    }

    // Verify user is part of the meeting
    const isUserOne = meeting.user.toString() === userId;
    const isUserTwo = meeting.participant.toString() === userId;

    if (!isUserOne && !isUserTwo) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized to update this meeting",
      });
    }

    // Check if time is already used
    if (
      (isUserOne && meeting.userOneTimeUsed) ||
      (isUserTwo && meeting.userTwoTimeUsed)
    ) {
      return res.status(400).json({
        success: false,
        message: "Time already used for this user",
      });
    }

    // Determine field to update based on user role
    const updateField = isUserOne ? "userOneTimeUsed" : "userTwoTimeUsed";

    // Update using $set to prevent field deletion
    const updatedMeeting = await InstaTalk.findByIdAndUpdate(
      meetingId,
      { $set: { [updateField]: true } },
      {
        new: true,
        runValidators: true,
      }
    );

    console.log("Updated meeting:", updatedMeeting);

    return res.status(200).json({
      success: true,
      message: "Time usage updated successfully",
      data: updatedMeeting,
    });
  } catch (error) {
    console.error("Error updating time usage:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
// Updated endpoint to update time usage renew
// export const renewInstatalk = async (req, res) => {
//   try {
//     const { meetingId } = req.params;
//     const { userId, field } = req.body;

//     // Log the incoming request
//     console.log("Update time usage request:", { meetingId, userId, field });

//     // First find the meeting and verify it exists
//     const meeting = await InstaTalk.findById(meetingId);
//     if (!meeting) {
//       return res.status(404).json({
//         success: false,
//         message: "InstaTalk meeting not found",
//       });
//     }

//     // Verify user is part of the meeting
//     const isUserOne = meeting.user.toString() === userId;
//     const isUserTwo = meeting.participant.toString() === userId;

//     if (!isUserOne && !isUserTwo) {
//       return res.status(403).json({
//         success: false,
//         message: "Unauthorized to update this meeting",
//       });
//     }

//     // Determine field to update based on user role
//     const updateField = isUserOne ? "userOneTimeUsed" : "userTwoTimeUsed";

//     // Update using $set to prevent field deletion
//     const updatedMeeting = await InstaTalk.findByIdAndUpdate(
//       meetingId,
//       { $set: { [updateField]: false } },
//       {
//         new: true,
//         runValidators: true,
//       }
//     );

//     console.log("Updated meeting:", updatedMeeting);

//     return res.status(200).json({
//       success: true,
//       message: "Renewed successfully",
//       data: updatedMeeting,
//     });
//   } catch (error) {
//     console.error("Error renewing:", error);
//     return res.status(500).json({
//       success: false,
//       message: error.message,
//     });
//   }
// };

// New endpoint to renew an InstaTalk
export const renewInstaTalk = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const {
      userId, // User who is renewing
      duration = 1, // Default 5 minutes if not specified
      paymentDetails = null, // Optional payment information
    } = req.body;

    // Find the meeting and verify it exists
    const meeting = await InstaTalk.findById(meetingId);
    if (!meeting) {
      return res.status(404).json({
        success: false,
        message: "InstaTalk meeting not found",
      });
    }

    // Verify user is part of the meeting
    const isUserOne = meeting.user.toString() === userId;
    const isUserTwo = meeting.participant.toString() === userId;

    if (!isUserOne && !isUserTwo) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized to renew this InstaTalk",
      });
    }

    // Update renewal data
    const updateData = {
      // Reset time usage flags
      userOneTimeUsed: false,
      userTwoTimeUsed: false,
      // Update duration and last renewed timestamp
      duration: duration,
      lastRenewedAt: new Date(),
      // Increment renewal count
      $inc: { renewalCount: 1 },
    };

    // Add to renewal history
    updateData.$push = {
      renewalHistory: {
        renewedAt: new Date(),
        renewedBy: userId,
        duration: duration,
      },
    };

    // If payment details are provided, add to payment history
    if (paymentDetails) {
      updateData.$push.paymentHistory = {
        paidAt: new Date(),
        paidBy: userId,
        amount: paymentDetails.amount,
        transactionId: paymentDetails.transactionId,
      };
    }

    // Update the InstaTalk document
    const updatedMeeting = await InstaTalk.findByIdAndUpdate(
      meetingId,
      updateData,
      {
        new: true,
        runValidators: true,
      }
    );

    // Handle notification to the other user
    const otherUserId = isUserOne ? meeting.participant : meeting.user;
    const renewingUser = await User.findById(userId);
    const otherUser = await User.findById(otherUserId);

    if (otherUser && otherUser.deviceToken && renewingUser) {
      await sendNotification(
        otherUser.deviceToken,
        "InstaTalk Renewed",
        `${renewingUser.name} has renewed your InstaTalk session for ${duration} minutes.`,
        {
          meetingId: meeting._id.toString(),
          type: meeting.type,
          action: "renewal",
          // Add additional information for better notifications
          callerName: renewingUser.name || "Unknown User",
          callerProfilePicture: renewingUser.profilePicture || "",
          callerId: renewingUser._id.toString(),
          duration: duration,
          meetingType: "instaTalk",
          isInstatalk: true,
          // Add rate information if available
          callRate: renewingUser.earnings?.[meeting.type] || 0,
          callerRating: renewingUser.rating || 0,
        }
      );
    }

    return res.status(200).json({
      success: true,
      message: "InstaTalk renewed successfully",
      data: updatedMeeting,
    });
  } catch (error) {
    console.error("Error renewing InstaTalk:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// 📌 Fetch all meetings for a user
export const getMeetings = async (req, res) => {
  try {
    const { userId } = req.params;
    console.log("Fetching instatalks for userId", userId);
    const meetings = await InstaTalk.find({
      $or: [{ user: userId }, { participant: userId }],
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
    // console.log("Fetched instatalks", meetings);

    // Process meetings to ensure they have token and channelName
    const processedMeetings = await Promise.all(
      meetings.map(async (meeting) => {
        const meetingObj = meeting.toObject();

        // Add Agora connection credentials if missing
        if (!meetingObj.token || !meetingObj.channelName) {
          const channelName = generateShortChannelName(
            meetingObj.user._id.toString(),
            meetingObj.participant._id.toString()
          );

          meetingObj.channelName = channelName;
          // Generate a new token for this session
          meetingObj.token = await generateToken(channelName, 0);
        }

        return meetingObj;
      })
    );

    res.status(200).json({ success: true, meetings: processedMeetings });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 📌 Update meeting status (e.g., start or complete meeting)
export const updateMeetingStatus = async (req, res) => {
  try {
    const { meetingId } = req.params;
    const { status } = req.body;

    const meeting = await InstaTalk.findById(meetingId);
    if (!meeting) {
      return res.status(404).json({ message: "InstaTalk not found" });
    }

    if (status === "ongoing") {
      meeting.startedAt = new Date();
    }
    if (status === "completed") {
      meeting.endedAt = new Date();
    }

    meeting.status = status;
    await meeting.save();

    res.status(200).json({ success: true, meeting });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// New function to get InstaTalk history and analytics for a user
export const getInstaTalkHistory = async (req, res) => {
  try {
    const { userId } = req.params;

    // Find all InstaTalk sessions where the user is involved
    const instaTalks = await InstaTalk.find({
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

    if (!instaTalks || instaTalks.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No InstaTalk history found for this user",
        data: {
          totalInstaTalks: 0,
          analytics: {
            totalRenewals: 0,
            totalPayments: 0,
            totalTimeUsed: 0,
            typeCounts: {
              voice: 0,
              video: 0,
              chat: 0,
            },
          },
          instaTalks: [],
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

    // Process InstaTalk data to calculate analytics and structure the response
    const processedInstaTalks = instaTalks.map((talk) => {
      // Update type counts
      typeCounts[talk.type] = (typeCounts[talk.type] || 0) + 1;

      // Calculate renewals for this talk
      const renewalsCount = talk.renewalHistory
        ? talk.renewalHistory.length
        : 0;
      totalRenewals += renewalsCount;

      // Calculate payments for this talk
      const paymentsCount = talk.paymentHistory
        ? talk.paymentHistory.length
        : 0;
      totalPayments += paymentsCount;

      if (talk.paymentHistory && talk.paymentHistory.length) {
        talk.paymentHistory.forEach((payment) => {
          totalAmount += payment.amount || 0;
        });
      }

      // Estimate time used (based on duration and number of renewals)
      const timeUsed = (talk.duration || 5) * (renewalsCount + 1); // Base duration + renewals
      totalTimeUsed += timeUsed;

      // Determine other user
      const otherUser =
        talk.user._id.toString() === userId ? talk.participant : talk.user;

      // Format the response data for this InstaTalk
      return {
        id: talk._id,
        type: talk.type,
        otherUser: {
          id: otherUser._id,
          name: otherUser.name,
          username: otherUser.username,
          profilePicture: otherUser.profilePicture,
        },
        status: talk.status,
        duration: talk.duration || 5,
        createdAt: talk.scheduledTime,
        lastRenewedAt: talk.lastRenewedAt,
        renewalCount: renewalsCount,
        userOneTimeUsed: talk.userOneTimeUsed,
        userTwoTimeUsed: talk.userTwoTimeUsed,
        timeUsed: timeUsed,
        paymentsInfo: {
          count: paymentsCount,
          totalAmount: talk.paymentHistory
            ? talk.paymentHistory.reduce(
                (sum, payment) => sum + (payment.amount || 0),
                0
              )
            : 0,
        },
      };
    });

    // Prepare final response with analytics
    const response = {
      success: true,
      data: {
        totalInstaTalks: instaTalks.length,
        analytics: {
          totalRenewals,
          totalPayments,
          totalAmount,
          totalTimeUsed, // in minutes
          typeCounts,
        },
        instaTalks: processedInstaTalks,
      },
    };

    return res.status(200).json(response);
  } catch (error) {
    console.error("Error fetching InstaTalk history:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
