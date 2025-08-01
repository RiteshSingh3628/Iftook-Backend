import cron from 'node-cron';
import Meeting from '../models/Meeting.js';
import User from '../models/User.js';
import { sendNotification } from './notification.service.js';

cron.schedule('*/30 * * * * *', async () => {
    console.log("Meeting Schedular is running");
  const now = new Date();
  const windowStart = new Date(now.getTime() - 30 * 1000); // 30 seconds before now
  const windowEnd = new Date(now.getTime() + 30 * 1000);   // 30 seconds after now

  // Find meetings scheduled for now and not yet notified
  const meetings = await Meeting.find({
    scheduledTime: { $gte: windowStart, $lte: windowEnd },
    notified: { $ne: true },
    status: "waiting", // Only process meetings that are still in waiting status
    $and: [
      { status: { $ne: "rejected" } },
      { status: { $ne: "completed" } },
      { status: { $ne: "ongoing" } },
      { status: { $ne: "cancelled" } }
    ]
  }).populate('user').populate('participant'); // Pre-populate user and participant data
  
  console.log(meetings.length, "meetings found in the window");
  
  if (meetings.length > 0) {
    console.log("Meeting details for debugging:");
    meetings.forEach(meeting => {
      console.log({
        id: meeting._id,
        type: meeting.type,
        channel: meeting.channelName || meeting.agora?.channel,
        token: meeting.token || meeting.agora?.token,
        scheduledTime: meeting.scheduledTime
      });
    });
  }
  
  for (const meeting of meetings) {
    const user = await User.findById(meeting.user);
    const participant = await User.findById(meeting.participant);
    if (!user || !participant) continue;
    // Get channel and token from agora object or fallback to direct properties
    const channelName = meeting.agora?.channel || meeting.channelName;
    const token = meeting.agora?.token || meeting.token;
    console.log("meeting channel and token", channelName, token, meeting.type);
    
    if (!channelName || !token) {
      console.log("Missing channel or token for meeting:", meeting._id);
      continue;
    }

    const notificationData = {
      meetingId: meeting._id.toString(),
      channelName: channelName,
      token: token,
      type: meeting.type,
      callerId: user._id.toString(),
      callerName: user.name || "Unknown",
      callerProfilePicture: user.profilePicture || "",
      duration: meeting.duration,
      callRate: meeting.amount,
      isVideo: meeting.type === "video",
      meetingType: "regularMeeting",
      isInstatalk: false,
      callerImage: user.profilePicture || (user.photos && user.photos.length > 0 ? user.photos[0] : ""),
      callerRating: user.rating || 0,
      isFriend: false,
    };

    // Send call notifications to both users
    try {
      if (!user.deviceToken) {
        console.log('No device token found for user:', user._id);
      } else {
        console.log('Sending call notification to user:', user.deviceToken);
        await sendNotification(
          user.deviceToken,
          "Scheduled Call",
          "Your scheduled call is starting",
          { ...notificationData, action: "scheduled_call", userRole: "caller" }
        );
      }
    } catch (error) {
      console.error('Error sending notification to user:', {
        userId: user._id,
        errorCode: error?.error?.code,
        errorMessage: error?.error?.message,
        status: error?.error?.status
      });
      
      // If token is invalid/not found, clear it
      if (error?.error?.status === 'NOT_FOUND' || error?.error?.code === 404) {
        console.log('Clearing invalid device token for user:', user._id);
        await User.findByIdAndUpdate(user._id, { deviceToken: null });
      }
    }

    try {
      if (!participant.deviceToken) {
        console.log('No device token found for participant:', participant._id);
      } else {
        console.log('Sending call notification to participant:', participant.deviceToken);
        await sendNotification(
          participant.deviceToken,
          "Scheduled Call",
          `${user.name || "Someone"} is calling you`,
          { ...notificationData, action: "scheduled_call", userRole: "receiver" }
        );
      }
    } catch (error) {
      console.error('Error sending notification to participant:', {
        participantId: participant._id,
        errorCode: error?.error?.code,
        errorMessage: error?.error?.message,
        status: error?.error?.status
      });
      
      // If token is invalid/not found, clear it
      if (error?.error?.status === 'NOT_FOUND' || error?.error?.code === 404) {
        console.log('Clearing invalid device token for participant:', participant._id);
        await User.findByIdAndUpdate(participant._id, { deviceToken: null });
      }
    }

    // Mark as notified
    meeting.notified = true;
    await meeting.save();
  }

  // Auto-cancel meetings that are still waiting 5 minutes after scheduledTime
  const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
  const expiredMeetings = await Meeting.find({
    status: "waiting",
    scheduledTime: { $lt: fiveMinutesAgo }
  });
  for (const meeting of expiredMeetings) {
    meeting.status = "cancelled";
    
    await meeting.save();
    // Optionally notify both users
    const user = await User.findById(meeting.user);
    const participant = await User.findById(meeting.participant);
    // Send cancellation notifications with error handling
    if (user) {
      try {
        if (!user.deviceToken) {
          console.log('Cannot send cancellation to user - no device token found');
        } else {
          console.log('Sending cancellation notification to user:', user.deviceToken);
          await sendNotification(
            user.deviceToken, 
            "Meeting Cancelled", 
            "The scheduled meeting was cancelled due to no response from either user.", 
            { meetingId: meeting._id.toString(), action: "cancelled" }
          );
        }
      } catch (error) {
        console.error('Error sending cancellation notification to user:', {
          userId: user._id,
          errorCode: error?.error?.code,
          errorMessage: error?.error?.message,
          status: error?.error?.status
        });
        
        if (error?.error?.status === 'NOT_FOUND' || error?.error?.code === 404) {
          console.log('Clearing invalid device token for user:', user._id);
          await User.findByIdAndUpdate(user._id, { deviceToken: null });
        }
      }
    }

    if (participant) {
      try {
        if (!participant.deviceToken) {
          console.log('Cannot send cancellation to participant - no device token found');
        } else {
          console.log('Sending cancellation notification to participant:', participant.deviceToken);
          await sendNotification(
            participant.deviceToken, 
            "Meeting Cancelled", 
            "The scheduled meeting was cancelled due to no response from either user.", 
            { meetingId: meeting._id.toString(), action: "cancelled" }
          );
        }
      } catch (error) {
        console.error('Error sending cancellation notification to participant:', {
          participantId: participant._id,
          errorCode: error?.error?.code,
          errorMessage: error?.error?.message,
          status: error?.error?.status
        });
        
        if (error?.error?.status === 'NOT_FOUND' || error?.error?.code === 404) {
          console.log('Clearing invalid device token for participant:', participant._id);
          await User.findByIdAndUpdate(participant._id, { deviceToken: null });
        }
      }
    }
  }
});