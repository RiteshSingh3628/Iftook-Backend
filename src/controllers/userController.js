import cloudinary from "../config/cloudinary.js";
import Friend from "../models/Friend.js";
import Payment from "../models/Payment.js";
import User from "../models/User.js";
import Meeting from '../models/Meeting.js';
import InstaTalk from '../models/instaTalk.js';
import { convertEarningsToUserCurrency, convertWalletBalanceToUserCurrency } from '../utils/currencyUtils.js';

export const updateProfile = async (req, res) => {
  // image => cloudinary -> image.cloudinary.your => mongodb

  try {
    const { image, ...otherData } = req.body;

    let updatedData = otherData;

    if (image) {
      // base64 format
      if (image.startsWith("data:image")) {
        try {
          const uploadResponse = await cloudinary.uploader.upload(image);
          updatedData.image = uploadResponse.secure_url;
        } catch (error) {
          console.error("Error uploading image:", uploadError);

          return res.status(400).json({
            success: false,
            message: "Error uploading image",
          });
        }
      }
    }

    const updatedUser = await User.findByIdAndUpdate(req.user.id, updatedData, {
      new: true,
    });

    res.status(200).json({
      success: true,
      user: updatedUser,
    });
  } catch (error) {
    console.log("Error in updateProfile: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getAllUsers = async (req, res) => {
  try {
    const admin = await User.findById(req.user._id);
    if (admin.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "Not authorized to access this route",
      });
    }
    console.log("Get all users");
    const users = await User.find({ role: "user" })
      .select("-password")
      .sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      users,
    });
  } catch (error) {
    console.log("Error in getAllUsers: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const searchUser = async (req, res) => {
  try {
    const { search } = req.query;
    const loggedInUser = await User.findById(req.user._id);

    if (!loggedInUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    let genderFilter = {};
    if (loggedInUser.role !== "admin") {
      genderFilter = {
        gender: loggedInUser.gender === "male" ? "female" : "male",
      };
    }

    // Fetch users based on search query
    const users = await User.find({
      ...genderFilter,
      $or: [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ],
      role: { $ne: "admin" },
    }).select("-password");

    // For each user, check if they are already a friend
    const usersWithFriendStatus = await Promise.all(
      users.map(async (user) => {
        const existingFriend = await Friend.findOne({
          $or: [
            { requester: loggedInUser._id, receiver: user._id },
            { requester: user._id, receiver: loggedInUser._id },
          ],
          status: "accepted",
        });

        // Add a field `isFriend` to indicate whether the user is a friend
        return { ...user.toObject(), isFriend: !!existingFriend };
      })
    );

    res.status(200).json({
      success: true,
      users: usersWithFriendStatus,
    });
  } catch (error) {
    console.error("Error in searchUser: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const changeOnlineStatus = async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Toggle the boolean manually
    user.isOnline = !user.isOnline;
    await user.save();

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    console.error("Error in changeOnlineStatus: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getUserProfile = async (req, res) => {
  try {
    console.log('🔄 [GetUserProfile] Fetching profile for user:', req.user._id);
    console.log('🔄 [GetUserProfile] Request URL:', req.originalUrl);
    console.log('🔄 [GetUserProfile] Request method:', req.method);
    
    // Force a fresh read from the database with explicit options
    const user = await User.findById(req.user._id)
      .select("-password")
      .lean()
      .exec();
    if (!user) {
      console.log('❌ [GetUserProfile] User not found:', req.user._id);
      res.status(404).json({
        success: false,
        message: "User not found",
      });
      return;
    }
    
    console.log('🔄 [GetUserProfile] Raw user earnings from DB:', JSON.stringify(user.earnings, null, 2));
    console.log('🔄 [GetUserProfile] Raw user earningsEnabled from DB:', JSON.stringify(user.earningsEnabled, null, 2));
    
    // Ensure earningsEnabled object has all required fields
    if (!user.earningsEnabled) {
      user.earningsEnabled = {
        chat: true,
        voice: true,
        video: true,
        live: true,
        instaTalk: true,
        subscription: true,
      };
    }
    
    console.log('🔄 [GetUserProfile] Final earningsEnabled after defaults:', JSON.stringify(user.earningsEnabled, null, 2));
    
    // Convert earnings and wallet balance to user's currency based on their country
    const userCountry = user.location?.country;
    const convertedEarnings = await convertEarningsToUserCurrency(user.earnings, userCountry);
    const convertedWalletBalance = await convertWalletBalanceToUserCurrency(user.walletBalance, userCountry);
    
    // Update user object with converted values
    user.earnings = convertedEarnings;
    user.walletBalance = convertedWalletBalance;
    
    console.log('🔄 [GetUserProfile] User country:', userCountry);
    console.log('🔄 [GetUserProfile] Converted earnings:', JSON.stringify(convertedEarnings, null, 2));
    console.log('🔄 [GetUserProfile] Converted wallet balance:', convertedWalletBalance);
    console.log('🔄 [GetUserProfile] Sending response to frontend');
    
    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    console.log("Error in getUserProfile: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
// export const getUserProfileByID = async (req, res) => {
//   try {
//     const { userId } = req.params.userId;
//     const user = await User.findById(userId);
//     if (!user) {
//       res.status(404).json({
//         success: false,
//         message: "User not found",
//       });
//     }
//     res.status(200).json({
//       success: true,
//       user,
//     });
//   } catch (error) {
//     console.log("Error in getUserProfile: ", error);
//     res.status(500).json({
//       success: false,
//       message: "Internal server error",
//     });
//   }
// };
export const getUserProfileByID = async (req, res) => {
  try {
    const { userId } = req.params;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }
    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    console.log("Error in getUserProfileByID: ", error); // Corrected log message
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getWallet = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Fetch only wallet-related payments
    const payments = await Payment.find({
      $or: [{ sender: userId }, { receiver: userId }],
      // paymentType: { $in: ["wallet_deposit", "wallet_payment", "withdrawal"] }
    }).sort({ paymentDate: -1 }); // Newest transactions first

    res.status(200).json({
      success: true,
      data: {
        balance: user.walletBalance,
        transactions: payments,
      },
    });
  } catch (error) {
    console.error("Error in getWallet: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const addMoneyToWallet = async (req, res) => {
  try {
    const { amount, paymentId } = req.body;
    const userId = req.params.userId;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }
    const payment = await Payment.findOne({ merchantReferenceId: paymentId });
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found",
      });
    }
    if (payment.paymentStatus !== "success") {
      return res.status(404).json({
        success: false,
        message: "Payment not verified",
      });
    }

    // Update wallet balance without triggering validation for other fields
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $inc: { walletBalance: amount } }, // Increment wallet balance
      { new: true, runValidators: false } // Avoid validation errors
    );

    res.status(200).json({
      success: true,
      message: "Wallet balance updated successfully",
      balance: updatedUser.walletBalance,
    });
  } catch (error) {
    console.error("Error in addMoneyToWallet: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const deductMoneyToWallet = async (req, res) => {
  try {
    const { amount } = req.body;
    const userId = req.params.userId;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Update wallet balance without triggering validation for other fields
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $inc: { walletBalance: -amount } }, // Increment wallet balance
      { new: true, runValidators: false } // Avoid validation errors
    );

    res.status(200).json({
      success: true,
      message: "Wallet balance deducted and updated successfully",
      balance: updatedUser.walletBalance,
    });
  } catch (error) {
    console.error("Error in deductMoneyToWallet: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
export const addMoneyToReceiverWallet = async (req, res) => {
  try {
    const { amount } = req.body;
    const userId = req.params.userId;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Update wallet balance without triggering validation for other fields
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $inc: { walletBalance: +amount } }, // Increment wallet balance
      { new: true, runValidators: false } // Avoid validation errors
    );
    const payment = new Payment({
      sender: req.user._id,
      receiver: userId,
      amount,
      status: "success",
      paymentType: "earning",
    });
    await payment.save();

    res.status(200).json({
      success: true,
      message: "Wallet balance deducted and updated successfully",
      balance: updatedUser.walletBalance,
    });
  } catch (error) {
    console.error("Error in deductMoneyToWallet: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const blockUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const { blockReason } = req.body;

    // Find user
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Check if the user is already blocked
    if (user.isBlocked) {
      return res.status(400).json({
        success: false,
        message: "User is already blocked",
      });
    }

    // Block user
    user.isBlocked = true;
    user.blockReason = blockReason;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "User blocked successfully",
    });
  } catch (error) {
    console.error("Error in blockUser: ", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const unblockUser = async (req, res) => {
  try {
    const { userId } = req.params;

    // Find user
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Check if the user is already unblocked
    if (!user.isBlocked) {
      return res.status(400).json({
        success: false,
        message: "User is already unblocked",
      });
    }

    // Unblock user
    user.isBlocked = false;
    user.blockReason = "";
    await user.save();

    return res.status(200).json({
      success: true,
      message: "User unblocked successfully",
    });
  } catch (error) {
    console.error("Error in unblockUser: ", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const promoteUser = async (req, res) => {
  try {
    const { userId } = req.params;

    // Find user
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Check if the user is already unblocked
    if (user.isPromoted) {
      return res.status(400).json({
        success: false,
        message: "User is already promoted",
      });
    }

    // Unblock user
    user.isPromoted = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "User promoted successfully",
    });
  } catch (error) {
    console.error("Error in promoteduser: ", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getAllPromotedUsers = async (req, res) => {
  try {
    const users = await User.find({ isPromoted: true })
      .populate('activePromotionId')
      .select("-password")
      .sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      users,
    });
  } catch (error) {
    console.error("Error in getAllPromotedUsers: ", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
// ✅ Add a Review for a User
export const addReview = async (req, res) => {
  try {
    const { userId, reviewerId, rating, comment } = req.body;

    if (!userId || !reviewerId || !comment) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    // Find the user being reviewed
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Check if the user has already reviewed
    const existingReview = user.reviews.find((review) =>
      review.user.equals(reviewerId)
    );

    if (existingReview) {
      return res
        .status(400)
        .json({ message: "You have already reviewed this user" });
    }

    // Add the new review
    user.reviews.push({ user: reviewerId, rating, comment });

    // Recalculate average rating
    const totalRatings = user.reviews.reduce((sum, r) => sum + r.rating, 0);
    user.averageRating = totalRatings / user.reviews.length;

    await user.save();

    res.status(200).json({ message: "Review added successfully", user });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ✅ Fetch All Reviews for a User
export const getUserReviews = async (req, res) => {
  try {
    const { userId } = req.params;

    const user = await User.findById(userId).populate(
      "reviews.user",
      "name email"
    );
    if (!user) return res.status(404).json({ message: "User not found" });

    res.status(200).json({
      success: true,
      data: {
        reviews: user.reviews,
        averageRating: user.averageRating,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ✅ Delete a Review
export const deleteReview = async (req, res) => {
  try {
    const { userId, reviewId } = req.params;

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Remove review
    user.reviews = user.reviews.filter(
      (review) => review._id.toString() !== reviewId
    );

    // Recalculate average rating
    if (user.reviews.length > 0) {
      const totalRatings = user.reviews.reduce((sum, r) => sum + r.rating, 0);
      user.averageRating = totalRatings / user.reviews.length;
    } else {
      user.averageRating = 0;
    }

    await user.save();

    res.status(200).json({ message: "Review deleted successfully", user });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getRatingsAndReviews = async (req, res) => {
  try {
    // Fetch profile with the most negative rating (lowest averageRating)
    const mostNegativeProfile = await User.findOne({ role: "user" })
      .sort({ averageRating: 1 })
      .limit(1);

    // Fetch profile with the most positive rating (highest averageRating)
    const mostPositiveProfile = await User.findOne()
      .sort({ averageRating: -1 })
      .limit(1);

    // Fetch all user reviews (name, email, averageRating, and reviews)
    const allReviews = await User.find({ role: "user" }).select(
      "name email averageRating reviews"
    );

    res.status(200).json({
      message: "Rating and Review Data",
      mostNegativeProfile,
      mostPositiveProfile,
      allReviews,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getDatingFeed = async (req, res) => {
  try {
    const userId = req.user.id;

    // First get the current user to determine their gender
    const currentUser = await User.findById(userId);
    if (!currentUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Get all friend relationships for this user with status "accepted"
    const friendships = await Friend.find({
      $or: [
        { requester: userId, status: "accepted" },
        { receiver: userId, status: "accepted" },
      ],
    });

    // Extract friend IDs (both requester and receiver, excluding the user's own ID)
    const friendIds = friendships.map((friendship) => {
      if (friendship.requester.toString() === userId.toString()) {
        return friendship.receiver;
      } else {
        return friendship.requester;
      }
    });

    console.log(
      `Filtering out ${friendIds.length} friends from feed for user ${userId}`
    );

    // Find users excluding the current user, all friends, and blocked users (removed gender filter)
    const users = await User.find({
      _id: { $ne: userId, $nin: friendIds },
      // Removed the gender filter here
    }).select("-password -refreshToken -__v");

    // Filter out blocked users
    const filteredUsers = users.filter(user => {
      const isBlocked = currentUser.blockedUsers && 
        currentUser.blockedUsers.some(blockedId => 
          blockedId.toString() === user._id.toString()
        );
      
      if (isBlocked) {
        console.log(`🔄 [DatingFeed] Filtered out blocked user: ${user.name} (${user._id})`);
      }
      
      return !isBlocked;
    });

    console.log(`✅ [DatingFeed] Returning ${filteredUsers.length} users (filtered out ${users.length - filteredUsers.length} blocked users)`);

    // Enrich users with friendship status
    const enrichedUsers = await Promise.all(
      filteredUsers.map(async (user) => {
        // Check if there's a pending friendship
        const pendingFriendship = await Friend.findOne({
          $or: [
            { requester: userId, receiver: user._id, status: "pending" },
            { requester: user._id, receiver: userId, status: "pending" },
          ],
        });

        const userObj = user.toObject();

        if (pendingFriendship) {
          userObj.isFriend = false;
          userObj.friendshipStatus = "pending";
          userObj.isRequester =
            pendingFriendship.requester.toString() === userId.toString();
        } else {
          userObj.isFriend = false;
          userObj.friendshipStatus = null;
        }

        // Add earnings settings to show which services are available
        userObj.earningsEnabled = user.earningsEnabled || {
          chat: true,
          voice: true,
          video: true,
          live: true,
          instaTalk: true,
          subscription: true,
        };

        // Convert user's earnings to requesting user's currency
        const userCountry = currentUser.location?.country;
        const convertedEarnings = await convertEarningsToUserCurrency(user.earnings, userCountry);
        userObj.earnings = convertedEarnings;

        return userObj;
      })
    );

    // Sort users: promoted users first, then regular users
    enrichedUsers.sort((a, b) => {
      const aIsPromoted = a.isPromoted && a.promotionEndTime && new Date(a.promotionEndTime) > new Date();
      const bIsPromoted = b.isPromoted && b.promotionEndTime && new Date(b.promotionEndTime) > new Date();
      
      if (aIsPromoted && !bIsPromoted) return -1;
      if (!aIsPromoted && bIsPromoted) return 1;
      
      // If both are promoted or both are not promoted, sort by promotion end time (earlier first for promoted)
      if (aIsPromoted && bIsPromoted) {
        return new Date(a.promotionEndTime) - new Date(b.promotionEndTime);
      }
      
      // For non-promoted users, keep random order
      return 0;
    });

    // Shuffle non-promoted users only (keep promoted users at the top)
    const promotedUsers = enrichedUsers.filter(user => 
      user.isPromoted && user.promotionEndTime && new Date(user.promotionEndTime) > new Date()
    );
    const regularUsers = enrichedUsers.filter(user => 
      !user.isPromoted || !user.promotionEndTime || new Date(user.promotionEndTime) <= new Date()
    );
    
    // Shuffle regular users
    for (let i = regularUsers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [regularUsers[i], regularUsers[j]] = [regularUsers[j], regularUsers[i]];
    }
    
    // Combine promoted users first, then regular users
    const finalUsers = [...promotedUsers, ...regularUsers];

    res.status(200).json({
      success: true,
      users: finalUsers,
      filteredCount: friendIds.length,
      currentUserGender: currentUser.gender,
      // Removed the showingGender field since we're not filtering by gender anymore
    });
  } catch (error) {
    console.error("Error in getDatingFeed:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};

export const updateFCMToken = async (req, res) => {
  try {
    const { fcmToken } = req.body;

    if (!fcmToken) {
      return res.status(400).json({
        success: false,
        message: "FCM token is required",
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { deviceToken: fcmToken },
      { new: true }
    ); // Update FCM token
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }
    res.status(200).json({
      success: true,
      message: "FCM token updated successfully",
    });
  } catch (error) {
    console.error("Error in updateFCMToken: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const addToWishlist = async (req, res) => {
  try {
    const { userId } = req.body; // ID of user to add to wishlist
    const currentUser = await User.findById(req.user._id);

    if (!currentUser) {
      return res.status(404).json({
        success: false,
        message: "Current user not found",
      });
    }

    // Check if the user to be added is blocked
    if (currentUser.blockedUsers && currentUser.blockedUsers.includes(userId)) {
      return res.status(400).json({
        success: false,
        message: "Cannot add blocked user to wishlist",
      });
    }

    // Check if user is already in wishlist
    if (currentUser.wishlist.includes(userId)) {
      return res.status(400).json({
        success: false,
        message: "User already in wishlist",
      });
    }

    // Add to wishlist
    currentUser.wishlist.push(userId);
    await currentUser.save();

    res.status(200).json({
      success: true,
      message: "Added to wishlist successfully",
      wishlist: currentUser.wishlist,
    });
  } catch (error) {
    console.error("Error in addToWishlist: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const removeFromWishlist = async (req, res) => {
  try {
    const { userId } = req.params;
    const currentUser = await User.findById(req.user._id);

    if (!currentUser) {
      return res.status(404).json({
        success: false,
        message: "Current user not found",
      });
    }

    // Remove from wishlist
    currentUser.wishlist = currentUser.wishlist.filter(
      (id) => id.toString() !== userId
    );
    await currentUser.save();

    res.status(200).json({
      success: true,
      message: "Removed from wishlist successfully",
      wishlist: currentUser.wishlist,
    });
  } catch (error) {
    console.error("Error in removeFromWishlist: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getWishlist = async (req, res) => {
  try {
    // Get current user with populated wishlist
    const currentUser = await User.findById(req.user._id).populate({
      path: "wishlist",
      select: "-password", // Excludes only the password field
    });

    if (!currentUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Filter out blocked users from wishlist
    const filteredWishlist = currentUser.wishlist.filter((wishlistUser) => {
      // Check if the wishlist user is in the current user's blocked list
      const isBlocked = currentUser.blockedUsers && 
        currentUser.blockedUsers.some(blockedId => 
          blockedId.toString() === wishlistUser._id.toString()
        );
      
      if (isBlocked) {
        console.log(`🔄 [Wishlist] Filtered out blocked user: ${wishlistUser.name} (${wishlistUser._id})`);
      }
      
      return !isBlocked;
    });

    console.log(`✅ [Wishlist] Returning ${filteredWishlist.length} wishlist items (filtered out blocked users)`);

    res.status(200).json({
      success: true,
      wishlist: filteredWishlist,
    });
  } catch (error) {
    console.error("Error in getWishlist: ", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const updateUnavailableDates = async (req, res) => {
  try {
    const { unavailableDates } = req.body; // Array of ISO date strings (e.g., ['2025-07-06'])
    if (!Array.isArray(unavailableDates)) {
      return res.status(400).json({ success: false, message: 'unavailableDates must be an array of date strings' });
    }
    // Update user
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { unavailableDates: unavailableDates.map(date => new Date(date)) },
      { new: true }
    );
    // Auto-cancel meetings for those dates
    for (const dateStr of unavailableDates) {
      const dayStart = new Date(dateStr);
      dayStart.setHours(0,0,0,0);
      const dayEnd = new Date(dateStr);
      dayEnd.setHours(23,59,59,999);
      // Cancel meetings
      await Meeting.updateMany(
        {
          $and: [
            { scheduledTime: { $gte: dayStart, $lte: dayEnd } },
            { status: { $in: ['waiting', 'ongoing'] } },
            { $or: [ { user: user._id }, { participant: user._id } ] }
          ]
        },
        { $set: { status: 'rejected', rejectedAt: new Date(), rejectionReason: 'User unavailable' } }
      );
      // Cancel InstaTalks
      await InstaTalk.updateMany(
        {
          $and: [
            { scheduledTime: { $gte: dayStart, $lte: dayEnd } },
            { status: { $in: ['waiting', 'ongoing'] } },
            { $or: [ { user: user._id }, { participant: user._id } ] }
          ]
        },
        { $set: { status: 'rejected', endedAt: new Date() } }
      );
    }
    res.status(200).json({ success: true, user });
  } catch (error) {
    console.error('Error updating unavailable dates:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateEarningsSettings = async (req, res) => {
  try {
    const updates = req.body.earnings;
    console.log('🔄 [Earnings Settings] Update request received for user:', req.user._id);
    console.log('🔄 [Earnings Settings] Request body:', JSON.stringify(req.body, null, 2));
    
    if (!updates) {
      console.log('❌ [Earnings Settings] No earnings settings provided');
      return res.status(400).json({ success: false, message: 'No earnings settings provided' });
    }
    
    const user = await User.findById(req.user._id);
    if (!user) {
      console.log('❌ [Earnings Settings] User not found:', req.user._id);
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    
    console.log('🔄 [Earnings Settings] Current user earnings settings:', JSON.stringify(user.earnings, null, 2));
    console.log('🔄 [Earnings Settings] Current user earnings enabled:', JSON.stringify(user.earningsEnabled, null, 2));
    
    // Ensure earningsEnabled object exists
    if (!user.earningsEnabled) {
      user.earningsEnabled = {
        chat: true,
        voice: true,
        video: true,
        live: true,
        instaTalk: true,
        subscription: true,
      };
    }
    
    // Build update object for earningsEnabled field
    const updateObject = {};
    for (const [key, value] of Object.entries(updates)) {
      updateObject[`earningsEnabled.${key}`] = value;
      console.log(`🔄 [Earnings Settings] Setting earningsEnabled.${key} = ${value}`);
    }
    
    console.log('🔄 [Earnings Settings] Update object:', JSON.stringify(updateObject, null, 2));
    
    // Use direct MongoDB update with $set
    const result = await User.updateOne(
      { _id: req.user._id },
      { $set: updateObject }
    );
    
    console.log('✅ [Earnings Settings] MongoDB update result:', result);
    
    // Fetch the updated user to verify
    const updatedUser = await User.findById(req.user._id);
    console.log('🔄 [Earnings Settings] Fetched user after update:', JSON.stringify(updatedUser.earningsEnabled, null, 2));
    
    // Log what the API is returning to the frontend
    const responseData = { success: true, earningsEnabled: updatedUser.earningsEnabled };
    console.log('📤 [Earnings Settings] API Response being sent to frontend:', JSON.stringify(responseData, null, 2));
    
    res.status(200).json(responseData);
  } catch (error) {
    console.error('❌ [Earnings Settings] Error updating earnings settings:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const uploadVerificationDocuments = async (req, res) => {
  try {
    const { panNumber, panImage, documentType, documentNumber, documentImage, country } = req.body;
    console.log('🔄 [Verification] Upload request received for user:', req.user._id);
    console.log('🔄 [Verification] Request body:', JSON.stringify(req.body, null, 2));

    const user = await User.findById(req.user._id);
    if (!user) {
      console.log('❌ [Verification] User not found:', req.user._id);
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Check if documents are already uploaded and under review
    if (user.governmentDocuments.isVerified === false && 
        (user.governmentDocuments.documentImage || user.panDetails.panImage)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Documents are already uploaded and under review. Please wait for verification.' 
      });
    }

    // Update PAN details
    if (panNumber && panImage) {
      user.panDetails.panNumber = panNumber;
      user.panDetails.panImage = panImage;
    }

    // Update government documents
    if (documentType && documentNumber && documentImage) {
      user.governmentDocuments.documentType = documentType;
      user.governmentDocuments.documentNumber = documentNumber;
      user.governmentDocuments.documentImage = documentImage;
      user.governmentDocuments.country = country || '';
      user.governmentDocuments.isVerified = false; // Set to under review
      user.governmentDocuments.verificationDate = new Date();
    }

    await user.save();
    console.log('✅ [Verification] Documents uploaded successfully');
    console.log('🔄 [Verification] User verification status:', user.governmentDocuments.isVerified);

    res.status(200).json({ 
      success: true, 
      message: 'Documents uploaded successfully. Your profile is under review.',
      verificationStatus: user.governmentDocuments.isVerified
    });
  } catch (error) {
    console.error('❌ [Verification] Error uploading documents:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getVerificationStatus = async (req, res) => {
  try {
    console.log('🔄 [Verification] Status request for user:', req.user._id);
    console.log('🔄 [Verification] Request method:', req.method);
    console.log('🔄 [Verification] Request path:', req.path);
    console.log('🔄 [Verification] Request headers:', JSON.stringify(req.headers, null, 2));

    const user = await User.findById(req.user._id);
    if (!user) {
      console.log('❌ [Verification] User not found:', req.user._id);
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const verificationData = {
      panDetails: user.panDetails,
      governmentDocuments: user.governmentDocuments,
      isVerified: user.governmentDocuments.isVerified,
      verificationDate: user.governmentDocuments.verificationDate,
      verificationNotes: user.governmentDocuments.verificationNotes
    };

    console.log('🔄 [Verification] Status data:', JSON.stringify(verificationData, null, 2));

    res.status(200).json({ 
      success: true, 
      verification: verificationData
    });
  } catch (error) {
    console.error('❌ [Verification] Error getting status:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Admin endpoint to verify documents
export const verifyUserDocuments = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isVerified, verificationNotes } = req.body;

    // Check if admin
    const admin = await User.findById(req.user._id);
    if (admin.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "Not authorized to access this route",
      });
    }

    console.log('🔄 [Admin Verification] Processing verification for user:', userId);
    console.log('🔄 [Admin Verification] Verification data:', JSON.stringify(req.body, null, 2));

    const user = await User.findById(userId);
    if (!user) {
      console.log('❌ [Admin Verification] User not found:', userId);
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Update verification status
    user.governmentDocuments.isVerified = isVerified;
    user.governmentDocuments.verificationNotes = verificationNotes || '';
    user.governmentDocuments.verificationDate = new Date();

    await user.save();
    console.log('✅ [Admin Verification] User verification updated successfully');

    res.status(200).json({ 
      success: true, 
      message: `User verification ${isVerified ? 'approved' : 'rejected'} successfully`,
      verificationStatus: user.governmentDocuments.isVerified
    });
  } catch (error) {
    console.error('❌ [Admin Verification] Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
export const verifyBankDocuments = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isVerified, verificationNotes } = req.body;

    // Check if admin
    const admin = await User.findById(req.user._id);
    if (admin.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "Not authorized to access this route",
      });
    }

    console.log('🔄 [Admin Verification] Processing verification for user:', userId);
    console.log('🔄 [Admin Verification] Verification data:', JSON.stringify(req.body, null, 2));

    const user = await User.findById(userId);
    if (!user) {
      console.log('❌ [Admin Verification] User not found:', userId);
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Update verification status
    user.bankDetails.isVerified = isVerified;
    user.bankDetails.verificationNotes = verificationNotes || '';
    user.bankDetails.verificationDate = new Date();

    await user.save();
    console.log('✅ [Admin Verification] User verification updated successfully');

    res.status(200).json({ 
      success: true, 
      message: `User verification ${isVerified ? 'approved' : 'rejected'} successfully`,
      verificationStatus: user.governmentDocuments.isVerified
    });
  } catch (error) {
    console.error('❌ [Admin Verification] Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Report a user
export const reportUser = async (req, res) => {
  try {
    const { reportedUserId } = req.params;
    const { reason, description, category } = req.body;

    console.log('🔄 [Report] Report request received for user:', req.user._id);
    console.log('🔄 [Report] Reporting user:', reportedUserId);
    console.log('🔄 [Report] Report data:', JSON.stringify(req.body, null, 2));

    // Check if user is trying to report themselves
    if (req.user._id.toString() === reportedUserId) {
      return res.status(400).json({ 
        success: false, 
        message: 'You cannot report yourself' 
      });
    }

    // Check if reported user exists
    const reportedUser = await User.findById(reportedUserId);
    if (!reportedUser) {
      return res.status(404).json({ 
        success: false, 
        message: 'User to report not found' 
      });
    }

    // Check if user has already reported this user
    const existingReport = req.user.reports.find(
      report => report.reportedUser.toString() === reportedUserId
    );

    if (existingReport) {
      return res.status(400).json({ 
        success: false, 
        message: 'You have already reported this user' 
      });
    }

    // Add report to user's reports array
    req.user.reports.push({
      reportedUser: reportedUserId,
      reason,
      description: description || '',
      category
    });

    await req.user.save();
    console.log('✅ [Report] User reported successfully');

    res.status(200).json({ 
      success: true, 
      message: 'User reported successfully. Our team will review the report.' 
    });
  } catch (error) {
    console.error('❌ [Report] Error reporting user:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Block a user
export const blockUserById = async (req, res) => {
  try {
    const { userId } = req.params;
    const { reason } = req.body;

    console.log('🔄 [Block] Block request received for user:', req.user._id);
    console.log('🔄 [Block] Blocking user:', userId);
    console.log('🔄 [Block] Block reason:', reason);

    // Check if user is trying to block themselves
    if (req.user._id.toString() === userId) {
      return res.status(400).json({ 
        success: false, 
        message: 'You cannot block yourself' 
      });
    }

    // Check if user to block exists
    const userToBlock = await User.findById(userId);
    if (!userToBlock) {
      return res.status(404).json({ 
        success: false, 
        message: 'User to block not found' 
      });
    }

    // Check if user is already blocked
    if (req.user.blockedUsers.includes(userId)) {
      return res.status(400).json({ 
        success: false, 
        message: 'User is already blocked' 
      });
    }

    // Add user to blocked users list
    req.user.blockedUsers.push(userId);
    
    // Remove the blocked user from friends list if they exist
    if (req.user.matches && req.user.matches.includes(userId)) {
      req.user.matches = req.user.matches.filter(id => id.toString() !== userId);
      console.log('🔄 [Block] Removed user from matches/friends list');
    }
    
    // Remove from wishlist if they exist
    if (req.user.wishlist && req.user.wishlist.includes(userId)) {
      req.user.wishlist = req.user.wishlist.filter(id => id.toString() !== userId);
      console.log('🔄 [Block] Removed user from wishlist');
    }
    
    await req.user.save();

    console.log('✅ [Block] User blocked successfully');

    res.status(200).json({ 
      success: true, 
      message: 'User blocked successfully and removed from friends list' 
    });
  } catch (error) {
    console.error('❌ [Block] Error blocking user:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Unblock a user
export const unblockUserById = async (req, res) => {
  try {
    const { userId } = req.params;

    console.log('🔄 [Unblock] Unblock request received for user:', req.user._id);
    console.log('🔄 [Unblock] Unblocking user:', userId);

    // Remove user from blocked users list
    req.user.blockedUsers = req.user.blockedUsers.filter(
      id => id.toString() !== userId
    );
    await req.user.save();

    console.log('✅ [Unblock] User unblocked successfully');

    res.status(200).json({ 
      success: true, 
      message: 'User unblocked successfully' 
    });
  } catch (error) {
    console.error('❌ [Unblock] Error unblocking user:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get blocked users list
export const getBlockedUsers = async (req, res) => {
  try {
    console.log('🔄 [Blocked Users] Getting blocked users for:', req.user._id);

    const user = await User.findById(req.user._id).populate('blockedUsers', 'name email profilePicture');
    
    console.log('✅ [Blocked Users] Found ${user.blockedUsers.length} blocked users');

    res.status(200).json({ 
      success: true, 
      blockedUsers: user.blockedUsers 
    });
  } catch (error) {
    console.error('❌ [Blocked Users] Error getting blocked users:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get all reports (admin only)
export const getAllReports = async (req, res) => {
  try {
    // Check if admin
    const admin = await User.findById(req.user._id);
    if (admin.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "Not authorized to access this route",
      });
    }

    console.log('🔄 [Reports] Getting all reports for admin');

    const users = await User.find({ 'reports.0': { $exists: true } })
      .populate('reports.reportedUser', 'name email profilePicture')
      .select('_id name email profilePicture reports');

    const allReports = [];
    users.forEach(user => {
      user.reports.forEach(report => {
        allReports.push({
          id: report._id,
          reporter: { // The user who made the report
            id: user._id,
            name: user.name,
            profilePic: user.profilePicture,
            email: user.email
          },
          reportedUser: report.reportedUser, // Populated user object
          reason: report.reason,
          description: report.description,
          category: report.category,
          status: report.status,
          adminNotes: report.adminNotes,
          createdAt: report.createdAt
        });
      });
    });

    console.log(`✅ [Reports] Found ${allReports.length} reports`);

    res.status(200).json({ 
      success: true, 
      reports: allReports,
    });
  } catch (error) {
    console.error('❌ [Reports] Error getting reports:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Update report status (admin only)
export const updateReportStatus = async (req, res) => {
  try {
    const { reportId } = req.params;
    const { status, adminNotes } = req.body;

    // Check if admin
    const admin = await User.findById(req.user._id);
    if (admin.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "Not authorized to access this route",
      });
    }

    console.log('🔄 [Report Status] Updating report:', reportId);
    console.log('🔄 [Report Status] New status:', status);

    // Find the user with this report
    const user = await User.findOne({ 'reports._id': reportId });
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: 'Report not found' 
      });
    }

    // Update the report
    const report = user.reports.id(reportId);
    if (!report) {
      return res.status(404).json({ 
        success: false, 
        message: 'Report not found' 
      });
    }

    report.status = status;
    if (adminNotes) {
      report.adminNotes = adminNotes;
    }

    await user.save();
    console.log('✅ [Report Status] Report status updated successfully');

    res.status(200).json({ 
      success: true, 
      message: 'Report status updated successfully' 
    });
  } catch (error) {
    console.error('❌ [Report Status] Error updating report:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};



