import ChatRoom from "../models/Chatroom.js";
import Meeting from "../models/Meeting.js";
import Payment from "../models/Payment.js";
import User from "../models/User.js";

export const getDashboardData = async (req, res) => {
    try {
        const admin = await User.findById(req.user._id);
        if (admin.role !== "admin") {
            return res.status(401).json({
                success: false,
                message: "Not authorized to access this route",
            });
        }

        // Fetch all users at once
        const users = await User.find({ role: "user" });

        // Fetch all payments at once
        const payments = await Payment.find().sort({ paymentDate: -1 });

        const calls = await Meeting.find().sort({ createdAt: -1 });
        const chatrooms = await ChatRoom.find().sort({ createdAt: -1 });

        // Process user-related data
        const totalUsers = users.length;
        const totalOnlineUsers = users.filter(user => user.isOnline).length;
        const totalOfflineUsers = users.filter(user => !user.isOnline).length;
        const totalBlockedUsers = users.filter(user => user.isBlocked).length;

        // Process payment-related data
        const totalPayments = payments.length;
        const totalPendingPayments = payments.filter(payment => payment.paymentStatus === "pending").length;
        const totalSuccessfulPayments = payments.filter(payment => payment.paymentStatus === "success").length;
        const recentPayments = payments.slice(0, 10);
        const totalFemaleUsers = users.filter(user => user.gender === "female").length;
        const totalMaleUsers = users.filter(user => user.gender === "male").length;
        const totalVideoCalls = calls.filter(call => call.type === "video").length;
        const totalVoiceCalls = calls.filter(call => call.type === "voice").length;
        const totalChats = chatrooms.length;
        const totalPaymentAddedToWallet = payments.filter(payment => payment.paymentType === "wallet_deposit").reduce((acc, payment) => acc + payment.amount, 0);
        const totalPaymentwithdrawnFromWallet = payments.filter(payment => payment.paymentType === "withdrawal").reduce((acc, payment) => acc + payment.amount, 0);
        const totalAmountInWallet = users.reduce((acc, user) => acc + user.walletBalance, 0);
        const totalPromotedUsers = users.filter(user => user.isPromoted).length;
        const totalEarningsByUsers = payments.filter(payment => payment.paymentType === "earning").reduce((acc, payment) => acc + payment.amount, 0);

        res.status(200).json({
            success: true,
            message: "Dashboard data fetched successfully",
            data: {
                totalUsers,
                totalOnlineUsers,
                totalOfflineUsers,
                totalBlockedUsers,
                totalPayments,
                totalPendingPayments,
                totalSuccessfulPayments,
                totalFemaleUsers,
                totalMaleUsers,
                totalVideoCalls,
                totalVoiceCalls,
                totalChats,
                totalPaymentAddedToWallet,
                totalPaymentwithdrawnFromWallet,
                totalAmountInWallet,
                totalPromotedUsers,
                totalEarningsByUsers,

                recentPayments,
            }
        });
    } catch (error) {
        console.error("Error in getDashboardData: ", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};
