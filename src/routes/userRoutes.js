import express from "express";
import { protectRoute } from "../middleware/auth.js";
import {
  addMoneyToWallet,
  addReview,
  changeOnlineStatus,
  deductMoneyToWallet,
  deleteReview,
  getAllPromotedUsers,
  getAllUsers,
  getDatingFeed,
  getRatingsAndReviews,
  getUserProfile,
  getUserProfileByID,
  getUserReviews,
  getWallet,
  promoteUser,
  searchUser,
  updateFCMToken,
  updateProfile,
  addToWishlist,
  removeFromWishlist,
  getWishlist,
  addMoneyToReceiverWallet,
  updateUnavailableDates,
  updateEarningsSettings,
  uploadVerificationDocuments,
  getVerificationStatus,
  verifyUserDocuments,
  reportUser,
  blockUserById,
  unblockUserById,
  getBlockedUsers,
  getAllReports,
  updateReportStatus,
  verifyBankDocuments,
} from "../controllers/userController.js";
import { getUserStatus } from "../controllers/meetingController.js";

const router = express.Router();

// Add a test route to verify router is working
router.get('/test', (req, res) => {
  console.log('✅ [Router] Test route hit');
  res.json({ message: 'User router is working' });
});

router.put("/update", protectRoute, updateProfile);
router.get("/all", protectRoute, getAllUsers);
router.put("/device-token/update", protectRoute, updateFCMToken);
router.get("/search", protectRoute, searchUser);
router.get("/profile", protectRoute, getUserProfile);
router.get("/profile/:userId", protectRoute, getUserProfileByID);
router.get("/feed", protectRoute, getDatingFeed);
// Old block/unblock routes removed - using new ones below
router.put("/promote/:userId", protectRoute, promoteUser);
router.get("/promote/all", protectRoute, getAllPromotedUsers);
router.put("/online-status/update/:userId", protectRoute, changeOnlineStatus);
router.get("/wallet/:userId", protectRoute, getWallet);
router.put("/wallet/add/:userId", protectRoute, addMoneyToWallet);
router.put("/wallet/deduct/:userId", protectRoute, deductMoneyToWallet);
router.put("/wallet/give/:userId", protectRoute, addMoneyToReceiverWallet);

router.put("/reviews/add", protectRoute, addReview);
router.get("/reviews/:userId", protectRoute, getUserReviews);
router.delete("/reviews/:userId/:reviewId", deleteReview); // Delete a review

router.get("/dashboard/reviews", protectRoute, getRatingsAndReviews);

router.post("/wishlist/add", protectRoute, addToWishlist);
router.delete("/wishlist/remove/:userId", protectRoute, removeFromWishlist);
router.get("/wishlist", protectRoute, getWishlist);

router.get("/status/:userId", getUserStatus);

router.put('/unavailable-dates', protectRoute, updateUnavailableDates);

// Add logging to see if this route is being registered
console.log('🔄 [Router] Registering earnings/settings route');
router.put('/earnings/settings', protectRoute, updateEarningsSettings);
console.log('✅ [Router] earnings/settings route registered');

// Add a test route without authentication to debug
router.get('/earnings/test', (req, res) => {
  console.log('✅ [Router] Earnings test route hit');
  res.json({ message: 'Earnings test route is working' });
});

// Add a test route for verification to debug
router.get('/verification/test', (req, res) => {
  console.log('✅ [Router] Verification test route hit');
  res.json({ message: 'Verification test route is working' });
});

// Verification routes
console.log('🔄 [Router] Registering verification routes');
router.post('/verification/upload', protectRoute, uploadVerificationDocuments);
router.get('/verification/status', protectRoute, getVerificationStatus);
router.put('/verification/:userId', protectRoute, verifyUserDocuments);
router.put('/bankVerification/:userId', protectRoute, verifyBankDocuments);
console.log('✅ [Router] Verification routes registered');

// Report and Block routes
console.log('🔄 [Router] Registering report and block routes');
router.post('/report/:reportedUserId', protectRoute, reportUser);
router.post('/block/:userId', protectRoute, (req, res, next) => {
  console.log('🔄 [Router] Block route hit for user:', req.params.userId);
  console.log('🔄 [Router] Block route method:', req.method);
  console.log('🔄 [Router] Block route path:', req.path);
  blockUserById(req, res, next);
});
router.delete('/block/:userId', protectRoute, unblockUserById);
router.get('/blocked', protectRoute, getBlockedUsers);
router.get('/reports', protectRoute, getAllReports);
router.put('/reports/:reportId/status', protectRoute, updateReportStatus);
console.log('✅ [Router] Report and block routes registered');

// Add a test route for block to debug
router.get('/block/test', (req, res) => {
  console.log('✅ [Router] Block test route hit');
  res.json({ message: 'Block test route is working' });
});

// Add a catch-all route to debug (moved to end)
router.use('*', (req, res) => {
  console.log('🔄 [Router] Catch-all route hit for:', req.method, req.path);
  res.status(404).json({ message: 'Route not found in user router', path: req.path });
});

// Add a test route without authentication to debug
router.get('/verification/status/test', (req, res) => {
  console.log('✅ [Router] Verification status test route hit');
  res.json({ message: 'Verification status test route is working' });
});

export default router;
