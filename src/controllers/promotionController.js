import Promotion from "../models/Promotion.js";
import User from "../models/User.js";
import Payment from "../models/Payment.js";
import PromotionPackage from "../models/PromotionPackage.js";
import { convertPromotionPackagesToUserCurrency } from '../utils/currencyUtils.js';

// Admin: Create a new promotion package
export const createPromotionPackage = async (req, res) => {
  try {
    const { name, price, duration, reachCount, features, color, isPopular } = req.body;
    const pkg = new PromotionPackage({
      name,
      price,
      duration,
      reachCount,
      features,
      color,
      isPopular,
    });
    await pkg.save();
    res.status(201).json({ success: true, data: pkg });
  } catch (error) {
    console.error("Error in createPromotionPackage:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// Admin: Update a promotion package
export const updatePromotionPackage = async (req, res) => {
  try {
    const { id } = req.params;
    const update = req.body;
    const pkg = await PromotionPackage.findByIdAndUpdate(id, update, { new: true });
    if (!pkg) {
      return res.status(404).json({ success: false, message: "Package not found" });
    }
    res.status(200).json({ success: true, data: pkg });
  } catch (error) {
    console.error("Error in updatePromotionPackage:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// Admin: Delete a promotion package
export const deletePromotionPackage = async (req, res) => {
  try {
    const { id } = req.params;
    const pkg = await PromotionPackage.findByIdAndDelete(id);
    if (!pkg) {
      return res.status(404).json({ success: false, message: "Package not found" });
    }
    res.status(200).json({ success: true, message: "Package deleted" });
  } catch (error) {
    console.error("Error in deletePromotionPackage:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// Admin: Get all promotion packages (including inactive)
export const getAllPromotionPackages = async (req, res) => {
  try {
    const packages = await PromotionPackage.find();
    res.status(200).json({ success: true, data: packages });
  } catch (error) {
    console.error("Error in getAllPromotionPackages:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// User: Get available (active) promotion packages
export const getPromotionPackages = async (req, res) => {
  try {
    // Get user's country for currency conversion
    const user = await User.findById(req.user.id);
    const userCountry = user?.location?.country;

    // Fetch active packages from DB
    const packages = await PromotionPackage.find({ isActive: true });
    // Convert prices based on user's country
    const convertedPackages = await convertPromotionPackagesToUserCurrency(packages, userCountry);

    res.status(200).json({
      success: true,
      data: convertedPackages,
    });
  } catch (error) {
    console.error("Error in getPromotionPackages:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Purchase promotion package
export const purchasePromotion = async (req, res) => {
  try {
    const { packageId } = req.params;
    const userId = req.user.id;

    // Fetch package from DB
    console.log("inside purchase function")
    const selectedPackage = await PromotionPackage.findById(packageId);
    if (!selectedPackage || !selectedPackage.isActive) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive package",
      });
    }

    // Check if user has enough balance
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.walletBalance < selectedPackage.price) {
      return res.status(400).json({
        success: false,
        message: "Insufficient wallet balance",
      });
    }

    // Check if user already has an active promotion
    const activePromotion = await Promotion.findOne({
      user: userId,
      status: "active",
      endTime: { $gt: new Date() },
    });

    if (activePromotion) {
      return res.status(400).json({
        success: false,
        message: "You already have an active promotion",
      });
    }

    // Deduct money from wallet
    user.walletBalance -= selectedPackage.price;
    await user.save();

    // Create payment record
    const payment = new Payment({
      sender: userId,
      amount: selectedPackage.price,
      paymentStatus: "success",
      paymentType: "wallet_payment",
      title: `Profile Promotion - ${selectedPackage.name}`,
      notes: `Purchased ${selectedPackage.name} promotion package`,
      walletBalanceAfterTransaction: user.walletBalance,
    });
    await payment.save();

    // Calculate promotion end time
    const startTime = new Date();
    const endTime = new Date(startTime.getTime() + selectedPackage.duration * 60 * 60 * 1000);

    // Create promotion record
    const promotion = new Promotion({
      user: userId,
      packageType: selectedPackage._id.toString(),
      packageName: selectedPackage.name,
      price: selectedPackage.price,
      duration: selectedPackage.duration,
      reachCount: selectedPackage.reachCount,
      features: selectedPackage.features || [],
      startTime,
      endTime,
      paymentId: payment._id,
    });
    await promotion.save();

    // Update user promotion status
    user.isPromoted = true;
    user.promotionEndTime = endTime;
    user.activePromotionId = promotion._id;
    await user.save();

    res.status(201).json({
      success: true,
      message: "Promotion purchased successfully",
      data: {
        promotion,
        newBalance: user.walletBalance,
      },
    });
  } catch (error) {
    console.error("Error in purchasePromotion:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Get user's active promotion
export const getUserPromotion = async (req, res) => {
  try {
    const userId = req.user.id;

    const promotion = await Promotion.findOne({
      user: userId,
      status: "active",
      endTime: { $gt: new Date() },
    }).populate("paymentId");

    if (!promotion) {
      return res.status(200).json({
        success: true,
        data: null,
        message: "No active promotion found",
      });
    }

    // Calculate remaining time
    const now = new Date();
    const remainingTime = promotion.endTime.getTime() - now.getTime();
    const remainingHours = Math.max(0, Math.floor(remainingTime / (1000 * 60 * 60)));
    const remainingMinutes = Math.max(0, Math.floor((remainingTime % (1000 * 60 * 60)) / (1000 * 60)));

    const promotionData = {
      ...promotion.toObject(),
      remainingTime: {
        hours: remainingHours,
        minutes: remainingMinutes,
        totalSeconds: Math.max(0, Math.floor(remainingTime / 1000)),
      },
    };

    res.status(200).json({
      success: true,
      data: promotionData,
    });
  } catch (error) {
    console.error("Error in getUserPromotion:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Get user's promotion history
export const getPromotionHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const promotions = await Promotion.find({ user: userId })
      .populate("paymentId")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Promotion.countDocuments({ user: userId });

    res.status(200).json({
      success: true,
      data: {
        promotions,
        pagination: {
          currentPage: page,
          totalPages: Math.ceil(total / limit),
          totalItems: total,
          hasNext: page * limit < total,
          hasPrev: page > 1,
        },
      },
    });
  } catch (error) {
    console.error("Error in getPromotionHistory:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Cancel active promotion (admin only)
export const cancelPromotion = async (req, res) => {
  try {
    const { promotionId } = req.params;
    const userId = req.user.id;

    const promotion = await Promotion.findOne({
      _id: promotionId,
      user: userId,
      status: "active",
    });

    if (!promotion) {
      return res.status(404).json({
        success: false,
        message: "Active promotion not found",
      });
    }

    // Update promotion status
    promotion.status = "cancelled";
    promotion.isActive = false;
    await promotion.save();

    // Update user promotion status
    const user = await User.findById(userId);
    if (user && user.activePromotionId?.toString() === promotionId) {
      user.isPromoted = false;
      user.promotionEndTime = null;
      user.activePromotionId = null;
      await user.save();
    }

    res.status(200).json({
      success: true,
      message: "Promotion cancelled successfully",
    });
  } catch (error) {
    console.error("Error in cancelPromotion:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Get promoted users for discovery (used in home screen)
export const getPromotedUsers = async (req, res) => {
  try {
    const currentUserId = req.user.id;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Get users with active promotions
    const promotedUsers = await User.find({
      _id: { $ne: currentUserId },
      isPromoted: true,
      promotionEndTime: { $gt: new Date() },
      isBlocked: false,
    })
      .populate("activePromotionId")
      .sort({ promotionEndTime: 1 }) // Show users whose promotion expires soon first
      .skip(skip)
      .limit(limit)
      // .select("-password -blockedUsers -reports -governmentDocuments -location -panDetails -earnings");
      .select("name email profilePicture promotionEndTime isPromoted activePromotionId")
      // Date of Payment	User Name	User Email	Name of Package	Promotion Start Date	Promotion End Date	Amount of Payment	Taxes	Status	Note

    res.status(200).json({
      success: true,
      data: promotedUsers,
    });
  } catch (error) {
    console.error("Error in getPromotedUsers:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Update promotion views/interactions (called when user views/interacts with promoted profile)
export const updatePromotionStats = async (req, res) => {
  try {
    const { promotionId, action } = req.body; // action: 'view' or 'interaction'

    const promotion = await Promotion.findById(promotionId);
    if (!promotion) {
      return res.status(404).json({
        success: false,
        message: "Promotion not found",
      });
    }

    if (action === "view") {
      promotion.viewsCount += 1;
    } else if (action === "interaction") {
      promotion.interactionsCount += 1;
    }

    await promotion.save();

    res.status(200).json({
      success: true,
      message: "Stats updated successfully",
    });
  } catch (error) {
    console.error("Error in updatePromotionStats:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Cleanup expired promotions (cron job)
export const cleanupExpiredPromotions = async () => {
  try {
    const expiredPromotions = await Promotion.find({
      status: "active",
      endTime: { $lt: new Date() },
    });

    for (const promotion of expiredPromotions) {
      // Update promotion status
      promotion.status = "expired";
      promotion.isActive = false;
      await promotion.save();

      // Update user status
      const user = await User.findById(promotion.user);
      if (user && user.activePromotionId?.toString() === promotion._id.toString()) {
        user.isPromoted = false;
        user.promotionEndTime = null;
        user.activePromotionId = null;
        await user.save();
      }
    }

    console.log(`Cleaned up ${expiredPromotions.length} expired promotions`);
  } catch (error) {
    console.error("Error in cleanupExpiredPromotions:", error);
  }
}; 