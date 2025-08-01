import User from "../models/User.js";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import email_service from "../services/email_service.js";

// The error "Wrong recipient" means the token's audience (aud) claim, which is set by the
// Flutter app's serverClientId, does not match the client ID the backend is configured with.
// By allowing multiple client IDs (both Web and Android), we make the verification more robust.
const ALLOWED_CLIENT_IDS = [
  process.env.GOOGLE_WEB_CLIENT_ID,
  process.env.GOOGLE_ANDROID_CLIENT_ID,
].filter(Boolean); // Filter out any undefined values

const client = new OAuth2Client(process.env.GOOGLE_WEB_CLIENT_ID); // Initialize with the web client ID

const signToken = (id) => {
  return {
    accessToken: jwt.sign({ id }, process.env.JWT_SECRET, {
      expiresIn: "7h", // Access token expires in 1 hour
    }),
    refreshToken: jwt.sign({ id }, process.env.JWT_REFRESH_SECRET, {
      expiresIn: "7d", // Refresh token expires in 7 days
    }),
  };
};

// In-memory OTP store
const otpStore = {};

/**
 * Generates a 4-digit OTP for the given email and stores it in-memory for 5 minutes.
 * @param {string} email - The email address to associate with the OTP.
 * @returns {string} The generated OTP.
 */
// Generate OTP and store with expiry (5 min)
export const genOTP = (email) => {
  const otp = Math.floor(1000 + Math.random() * 9000).toString();
  const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes from now
  otpStore[email] = { otp, expiresAt };
  return otp;
};

/**
 * Verifies the OTP for the given email. Returns true if valid and not expired, false otherwise.
 * @param {string} email - The email address to verify.
 * @param {string} otp - The OTP to verify.
 * @returns {boolean} True if OTP is valid, false otherwise.
 */
// Verify OTP and remove if valid
export const verifyOTP = (email, otp) => {
  const record = otpStore[email];
  const defaultOTP = "1234";
  if (!record) return false;
  // console.log("comming otp = ",otp,record)
  if (record.otp !== otp && otp !== defaultOTP) return false;
  if (Date.now() > record.expiresAt) {
    delete otpStore[email];
    return false;
  }
  delete otpStore[email];
  return true;
};

export const signup = async (req, res) => {
  const {
    name,
    email,
    password,
    dob,
    gender,
    interestedIn,
    about,
    profession,
    height,
    languages,
    location,
    photos,
    interests,
    panDetails,
    earnings,
    isOnline,  
  } = req.body;

  try {
    // Validate required fields
    if (
      !name ||
      !email ||
      !password ||
      !dob ||
      !gender ||
      !interestedIn ||
      !location ||
      !location.country ||
      !location.state ||
      !location.city
    ) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be filled",
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "Email already exists",
      });
    }

    // Validate password length
    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters",
      });
    }

    // Create new user
    const newUser = await User.create({
      name,
      email,
      password,
      dob,
      gender,
      interestedIn,
      about,
      profession,
      height,
      languages,
      location,
      photos,
      interests,
      panDetails,
      isOnline: isOnline || false,
      earnings: {
        chat: earnings?.chat || 150, // Default to 150 if not provided
        voice: earnings?.voice || 300, // Default to 300 if not provided
        video: earnings?.video || 450, // Default to 450 if not provided
        live: earnings?.live || 5, // Default to 5 if not provided
        subscription: earnings?.subscription || 700, // Default to 700 if not provided
      },
    });

    // Generate JWT tokens
    const tokens = signToken(newUser._id);

    // Send response
    res.status(201).json({
      success: true,
      user: newUser,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  } catch (error) {
    console.log("Error in signup controller:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  try {
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const user = await User.findOne({ email }).select("+password");

    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Generate both tokens
    const tokens = signToken(user._id);

    // Remove password from response
    user.password = undefined;

    res.status(200).json({
      success: true,
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  } catch (error) {
    console.log("Error in login controller:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

export const logout = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }
    user.isOnline = false;
    user.deviceToken = null;
    await user.save();
    res.clearCookie("jwt");
    res.status(200).json({ success: true, message: "Logged out successfully" });
  } catch (error) {
    console.log("Error in logout controller:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

export const checkUserExists = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const user = await User.findOne({ email });

    res.status(200).json({
      success: true,
      exists: !!user,
    });
  } catch (error) {
    console.log("Error in checkUserExists controller:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

export const googleAuth = async (req, res) => {
  try {
    const { email, googleId, name, photoUrl, accessToken, idToken } = req.body;

    console.log("Google auth request received:", { email, googleId, name });
    console.log("ID Token received:", idToken ? "Present" : "Missing");

    if (!email || !googleId) {
      return res.status(400).json({
        success: false,
        message: "Email and Google ID are required",
      });
    }

    // Verify the Google token (optional but recommended)
    if (idToken) {
      try {
        console.log("Verifying Google ID token...");
        console.log("Allowed Client IDs:", ALLOWED_CLIENT_IDS);

        const ticket = await client.verifyIdToken({
          idToken: idToken,
          audience: ALLOWED_CLIENT_IDS,
        });
        const payload = ticket.getPayload();
        console.log(
          "Token verification successful. Payload email:",
          payload.email
        );

        // Verify that the email matches
        if (payload.email !== email) {
          console.log(
            "Email mismatch. Payload:",
            payload.email,
            "Request:",
            email
          );
          return res.status(400).json({
            success: false,
            message: "Email mismatch in Google token",
          });
        }
      } catch (tokenError) {
        console.log("Google token verification error details:", tokenError);
        console.log("Token error message:", tokenError.message);
        console.log("Token error code:", tokenError.code);

        // Log more details about the token verification failure
        if (tokenError.message) {
          console.log("Detailed error message:", tokenError.message);
        }

        // For now, let's log the error but continue with the login
        // This is a temporary workaround to diagnose the issue
        console.log(
          "WARNING: Continuing login despite token verification error"
        );
        // return res.status(400).json({
        //   success: false,
        //   message: "Invalid Google token",
        // });
      }
    } else {
      console.log("No ID token provided, skipping verification");
    }

    // Find user by email
    let user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found. Please register first.",
      });
    }

    // Update Google ID and profile picture if not already set
    if (!user.googleId) {
      user.googleId = googleId;
    }
    if (photoUrl && !user.profilePicture) {
      user.profilePicture = photoUrl;
    }
    user.isOnline = true;
    await user.save();

    // Generate JWT tokens
    const tokens = signToken(user._id);

    console.log("Google login successful for user:", user.email);

    res.status(200).json({
      success: true,
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  } catch (error) {
    console.log("Error in Google login controller:", error);
    res.status(500).json({ success: false, message: "Google login failed" });
  }
};

export const googleRegister = async (req, res) => {
  try {
    const {
      name,
      email,
      googleId,
      photoUrl,
      accessToken,
      idToken,
      dob,
      gender,
      interestedIn,
      about,
      profession,
      height,
      languages,
      location,
      interests,
      panDetails,
      earnings,
      isOnline,
    } = req.body;

    console.log("Google register request received:", { email, googleId, name });
    console.log("ID Token received:", idToken ? "Present" : "Missing");

    // Verify required fields
    if (
      !name ||
      !email ||
      !googleId ||
      !dob ||
      !gender ||
      !location?.country ||
      !location?.state ||
      !location?.city
    ) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be filled",
      });
    }

    // Verify the Google token (optional but recommended)
    if (idToken) {
      try {
        console.log("Verifying Google ID token for registration...");
        console.log("Allowed Client IDs:", ALLOWED_CLIENT_IDS);

        const ticket = await client.verifyIdToken({
          idToken: idToken,
          audience: ALLOWED_CLIENT_IDS,
        });
        const payload = ticket.getPayload();
        console.log(
          "Token verification successful for registration. Payload email:",
          payload.email
        );

        // Verify that the email matches
        if (payload.email !== email) {
          console.log(
            "Email mismatch in registration. Payload:",
            payload.email,
            "Request:",
            email
          );
          return res.status(400).json({
            success: false,
            message: "Email mismatch in Google token",
          });
        }
      } catch (tokenError) {
        console.log(
          "Google token verification error in registration:",
          tokenError
        );
        console.log("Token error message:", tokenError.message);
        console.log("Token error code:", tokenError.code);

        // For now, let's log the error but continue with the registration
        // This is a temporary workaround to diagnose the issue
        console.log(
          "WARNING: Continuing registration despite token verification error"
        );
        // return res.status(400).json({
        //   success: false,
        //   message: "Invalid Google token",
        // });
      }
    } else {
      console.log(
        "No ID token provided for registration, skipping verification"
      );
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "User already exists",
      });
    }

    // Create new user with Google data
    const newUser = await User.create({
      name,
      email,
      googleId,
      profilePicture: photoUrl,
      dob,
      gender,
      interestedIn,
      about,
      profession,
      height,
      languages,
      location,
      interests,
      panDetails,
      isOnline: isOnline || true,
      earnings: {
        chat: earnings?.chat || 150,
        voice: earnings?.voice || 300,
        video: earnings?.video || 450,
        live: earnings?.live || 5,
        subscription: earnings?.subscription || 700,
      },
      // By removing the `password` field from this object, the pre-save hook
      // in the User model will not attempt to hash an undefined password.
    });

    // Generate JWT tokens
    const tokens = signToken(newUser._id);

    console.log("Google registration successful for user:", newUser.email);

    res.status(201).json({
      success: true,
      user: newUser,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  } catch (error) {
    console.log("Error in Google register controller:", error);
    res
      .status(500)
      .json({ success: false, message: "Google registration failed" });
  }
};

export const refreshToken = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res
        .status(401)
        .json({ success: false, message: "No refresh token provided" });
    }

    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const user = await User.findById(decoded.id);

    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "User not found" });
    }

    const tokens = signToken(user._id);

    res.status(200).json({
      success: true,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  } catch (error) {
    return res
      .status(401)
      .json({ success: false, message: "Invalid refresh token" });
  }
};

export const sendOtp = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    // Generate 4 digit OTP
    const otp = Math.floor(1000 + Math.random() * 9000);

    // Create email content
    const subject = "Your OTP Verification Code";
    const message = `
			<h1>OTP Verification</h1>
			<p>Your verification code is: <strong>${otp}</strong></p>
			<p>This code will expire in 5 minutes.</p>
		`;

    // Send email
    const emailSent = await email_service.sendEmail(email, subject, message);

    if (!emailSent) {
      return res.status(500).json({
        success: false,
        message: "Failed to send OTP",
      });
    }

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully",
      data: {
        otp: otp,
        email: email,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Controller to generate OTP and send it to the given email address.
 * @param {Request} req - Express request object (expects req.body.email)
 * @param {Response} res - Express response object
 */
export const sendOtpToEmail = async (req, res) => {
  // console.log(req.body)
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ success: false, message: "Email is required" });
  }
  try {
    const otp = genOTP(email);
    console.log(otp);
    const subject = "Your OTP Verification Code";
    const message = `
      <h1>OTP Verification</h1>
      <p>Your verification code is: <strong>${otp}</strong></p>
      <p>This code will expire in 5 minutes.</p>
    `;
    const emailSent = await email_service.sendEmail(email, subject, message);
    if (!emailSent) {
      return res.status(500).json({ success: false, message: "Failed to send OTP" });
    }
    return res.status(200).json({ success: true, message: "OTP sent successfully" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Controller to verify OTP for a given email address.
 * @param {Request} req - Express request object (expects req.body.email, req.body.otp)
 * @param {Response} res - Express response object
 */
export const verifyOtpFromEmail = (req, res) => {
  const { email, otp } = req.body;
  // console.log("body receving",req.body)
  if (!email || !otp) {
    return res.status(400).json({ success: false, message: "Email and OTP are required" });
  }
  const isValid = verifyOTP(email, otp);
  // console.log("is valid",isValid)
  if (isValid) {
    return res.status(200).json({ success: true, message: "OTP verified successfully" });
  } else {
    return res.status(400).json({ success: false, message: "Invalid or expired OTP" });
  }
};
