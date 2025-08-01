import express from "express";
import {
  signup,
  login,
  logout,
  googleAuth,
  googleRegister,
  checkUserExists,
  sendOtp,
  refreshToken,
  sendOtpToEmail,
  
  verifyOtpFromEmail,
} from "../controllers/authController.js";
import { protectRoute } from "../middleware/auth.js";

const router = express.Router();

router.post("/signup", signup);
router.post("/login", login);
router.post("/send-otp", sendOtp);
router.post("/check-user-exists", checkUserExists);
router.post("/google/login", googleAuth);
router.post("/google/register", googleRegister);
router.post("/logout", protectRoute, logout);
router.post("/refresh-token", refreshToken);
router.post("/genOTP",sendOtpToEmail)
router.post("/verifyOTP",verifyOtpFromEmail)
router.get("/me", protectRoute, (req, res) => {
  res.send({
    success: true,
    user: req.user,
  });
});

export default router;
