import express from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";
import path from "path";
import multer from "multer";
import { fileURLToPath } from "url";
import fs from "fs"; // Add this import
import {
  initializeSocket,
  isUserOnline,
  getAllOnlineUsers,
  isUserInCall,
  getUserCallInfo,
  getAllUsersInCalls,
} from "../src/socket/socket.server.js";

// Routes
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import matchRoutes from "./routes/matchRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import meetingRoute from "./routes/meetingRoutes.js";
import friendRoute from "./routes/friendRoutes.js";
import dashboardRoute from "./routes/dashboardRoutes.js";
import chatRoute from "./routes/chatRoutes.js";
import liveStreamRoutes from "./routes/liveStreamRoutes.js"; // Add this line
import instaTalkRoutes from "./routes/instaTalkRoutes.js"; // Add this line
import ratingRoutes from "./routes/ratingRoutes.js";
import activityRoutes from "./routes/activityRoutes.js";
import promotionRoutes from "./routes/promotionRoutes.js";
import currencyRoutes from "./routes/currencyRoutes.js";
import taxesRoutes from "./routes/taxesRoutes.js"
import adminController from './routes/adminUserActivityRoutes.js'
import kycRoutes from './routes/kycRoutes.js';
import supportRoutes from "./routes/supportRoutes.js";

import { connectDB } from "./config/db.js";
import passport from "passport";
import session from "express-session";
import "./services/auth.js";
import { googleAuth } from "./controllers/authController.js";
import Payment from "./models/Payment.js";
import { initializeCronJobs } from "./services/cronService.js";
import './services/meetingSchedular.js'
import interestRoutes from './routes/interestRoutes.js'

import http from "http";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Setup multer for file uploads
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.join(__dirname, "../uploads");

// Ensure uploads directory exists
if (!fs.existsSync(uploadsDir)) {
  console.log(`Creating uploads directory: ${uploadsDir}`);
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer storage
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    // Double-check directory exists before trying to save
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const fileExt = path.extname(file.originalname);
    cb(null, file.fieldname + "-" + uniqueSuffix + fileExt);
  },
});

// File filter to only allow images
const fileFilter = (req, file, cb) => {
  console.log("Received file:", file.originalname, "mimetype:", file.mimetype);
  if (file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    console.log("Rejected non-image file:", file.mimetype);
    cb(null, false);
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: fileFilter,
});

// Middleware
app.use(express.json());
app.use(cookieParser());

app.use(
  cors({
    origin: [
      "https://iftook.vercel.app",
      "http://localhost:3000",
      "http://localhost:5173",
      "https://iftook-admin.vercel.app",
      "https://iftookadmin.vercel.app",
    ],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  })
);

// Add request logging middleware
app.use((req, res, next) => {
  console.log(`🔄 [Server] ${req.method} ${req.path}`);
  next();
});



app.use(session({ secret: "secret", resave: false, saveUninitialized: true }));
app.use(passport.initialize());
app.use(passport.session());

app.get(
  "/auth/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);

app.get(
  "/auth/google/callback",
  passport.authenticate("google", { failureRedirect: "/" }),
  googleAuth
);
app.get("/payment/success", async (req, res) => {
  try {
    const { merchantReferenceId } = req.query; // Extract from query params

    if (!merchantReferenceId) {
      return res.status(400).json({ message: "Missing merchantReferenceId" });
    }

    // Find the payment in the database
    const payment = await Payment.findOne({ merchantReferenceId });

    if (!payment) {
      return res.status(404).json({ message: "Payment not found" });
    }

    // Update payment status to success
    payment.paymentStatus = "success";
    await payment.save();

    return res.status(200).json({ message: "Payment successful", payment });
  } catch (error) {
    console.error("Error processing success webhook:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});


app.get("/payment/failed", async (req, res) => {
  try {
    const { merchantReferenceId } = req.query; // Extract from query params

    if (!merchantReferenceId) {
      return res.status(400).json({ message: "Missing merchantReferenceId" });
    }

    // Find the payment in the database
    const payment = await Payment.findOne({ merchantReferenceId });

    if (!payment) {
      return res.status(404).json({ message: "Payment not found" });
    }

    // Update payment status to failed
    payment.paymentStatus = "failed";
    await payment.save();

    return res.status(200).json({ message: "Payment failed", payment });
  } catch (error) {
    console.error("Error processing failed webhook:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
});

// Serve uploaded files statically
app.use("/uploads", express.static(uploadsDir));

// Image upload endpoint with improved error handling
app.post("/api/upload/image", (req, res) => {
  upload.single("image")(req, res, (err) => {
    if (err) {
      console.error("Multer error during upload:", err);
      return res.status(400).json({
        success: false,
        message: err.message || "Error uploading file",
      });
    }

    if (!req.file) {
      console.error("No file received or file type rejected");
      return res.status(400).json({
        success: false,
        message: "No image uploaded or file type not supported",
      });
    }

    try {
      // Create the URL for the uploaded file
      const baseUrl = "https://api.iftook.com";
      const imageUrl = `${baseUrl}/uploads/${req.file.filename}`;

      console.log("File successfully uploaded:", req.file.filename);
      console.log("Image URL:", imageUrl);

      return res.status(200).json({
        success: true,
        imageUrl: imageUrl,
        filename: req.file.filename,
      });
    } catch (error) {
      console.error("Error processing uploaded file:", error);
      return res.status(500).json({
        success: false,
        message: "Error processing uploaded file",
      });
    }
  });
});

// API Routes
console.log('🔄 [Server] Mounting API routes...');
app.use("/api/auth", authRoutes);
console.log('✅ [Server] Auth routes mounted at /api/auth');

console.log('🔄 [Server] Mounting user routes...');
app.use("/api/users", userRoutes);
console.log('✅ [Server] User routes mounted at /api/users');

app.use("/api/matches", matchRoutes);
app.use("/api/taxes",taxesRoutes)
app.use("/api/payments", paymentRoutes);
app.use("/api/meeting", meetingRoute);
app.use("/api/calls", meetingRoute);
app.use("/api/friend", friendRoute);
app.use("/api/dashboard", dashboardRoute);
app.use("/api/chat-room", chatRoute);
app.use("/api/live-stream", liveStreamRoutes);
app.use("/api/insta-talk", instaTalkRoutes);
app.use("/api/ratings", ratingRoutes);
app.use("/api/posts", activityRoutes);
app.use("/api/promotions", promotionRoutes);
app.use("/api/currency", currencyRoutes);
app.use("/api/adminControl", adminController);
app.use("/api/kyc", kycRoutes);
app.use("/api/interests",interestRoutes)
app.use("/api/support", supportRoutes);

console.log('✅ [Server] All API routes mounted');

// User online status API routes
app.get("/api/online-status/:userId", (req, res) => {
  const { userId } = req.params;
  const online = isUserOnline(userId);
  res.json({ userId, online });
});

app.get("/api/online-users", (req, res) => {
  const onlineUsers = getAllOnlineUsers();
  res.json({ onlineUsers });
});

app.post("/api/online-status/batch", (req, res) => {
  const { userIds } = req.body;

  if (!userIds || !Array.isArray(userIds)) {
    return res.status(400).json({ message: "Invalid userIds array" });
  }

  const statuses = {};
  userIds.forEach((userId) => {
    statuses[userId] = isUserOnline(userId);
  });

  res.json({ statuses });
});

// User call status API routes
app.get("/api/call-status/:userId", (req, res) => {
  const { userId } = req.params;
  const inCall = isUserInCall(userId);
  const callInfo = inCall ? getUserCallInfo(userId) : null;

  res.json({
    userId,
    inCall,
    callInfo,
  });
});

app.get("/api/users-in-call", (req, res) => {
  const usersInCall = getAllUsersInCalls();
  res.json({ usersInCall });
});

app.post("/api/call-status/batch", (req, res) => {
  const { userIds } = req.body;

  if (!userIds || !Array.isArray(userIds)) {
    return res.status(400).json({ message: "Invalid userIds array" });
  }

  const statuses = {};
  userIds.forEach((userId) => {
    const inCall = isUserInCall(userId);
    statuses[userId] = {
      inCall,
      callInfo: inCall ? getUserCallInfo(userId) : null,
    };
  });

  res.json({ statuses });
});

// Database Connection
connectDB();

// Initialize cron jobs
initializeCronJobs();

// Create a single HTTP server
const server = http.createServer(app);

// Initialize Socket.io with the server
initializeSocket(server);

// ✅ Start server only in local development
if (process.env.NODE_ENV !== "prod") {
  // Use the server with socket.io attached to listen for connections
  server.listen(PORT, () => {
    console.log(`🔥 Server running on http://localhost:${PORT}`);
    console.log(
      `🔌 Socket.io server available at http://localhost:${PORT}/socket.io/`
    );
  });
}

// ✅ Export app for Vercel
export default app;
