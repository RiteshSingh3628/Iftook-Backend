import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const { Schema, model } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    googleId: { type: String, default: "" },
    profilePicture: { type: String, default: "" },
    dob: { type: Date, required: false },
    gender: { type: String, enum: ["male", "female"] },
    interestedIn: { type: String, enum: ["men", "women"] },
    about: { type: String, default: "" },
    profession: { type: String, default: "" },
    height: { type: String, default: "" },
    languages: { type: [String], default: [] },
    location: {
      country: { type: String, default: "" },
      state: { type: String, default: "" },
      city: { type: String, default: "" },
    },
    photos: { type: [String], default: [] },
    interests: { type: [String], default: [] },
    panDetails: {
      panNumber: { type: String, default: "" },
      panImage: { type: String, default: "" },
    },
    governmentDocuments: {
      documentType: {
        type: String,
        // enum: [
        //   "passport",
        //   "nationalId",
        //   "driverLicense",
        //   "socialSecurityCard",
        //   "panCard",
        //   "aadharCard",
        //   "voterCard",
        //   "other",
        // ],
        default: "",
      },
      documentNumber: { type: String, default: "" },
      documentImage: { type: String, default: "" },
      expiryDate: { type: Date },
      isVerified: { type: Boolean, default: false },
      country: { type: String, default: "" }, // Country of issue
      verificationDate: { type: Date },
      verificationNotes: { type: String, default: "" },
    },
    earnings: {
      chat: { type: Number, default: 150 },
      voice: { type: Number, default: 300 },
      video: { type: Number, default: 450 },
      live: { type: Number, default: 5 },
      instaTalk: { type: Number, default: 0 },
      subscription: { type: Number, default: 700 },
    },
    earningsEnabled: {
      chat: { type: Boolean, default: true },
      voice: { type: Boolean, default: true },
      video: { type: Boolean, default: true },
      live: { type: Boolean, default: true },
      instaTalk: { type: Boolean, default: true },
      subscription: { type: Boolean, default: true },
    },
    isOnline: { type: Boolean, default: false },
    isLive: { type: Boolean, default: false },
    status: { type: String, enum: ["online", "offline", "busy"], default: "offline" },
    role: { type: String, default: "user", enum: ["user", "admin"] },
    walletBalance: { type: Number, default: 0 },
    blockedFunds: { type: Number, default: 0 }, // Funds blocked during withdrawal
    likes: [{ type: Schema.Types.ObjectId, ref: "User" }],
    dislikes: [{ type: Schema.Types.ObjectId, ref: "User" }],
    matches: [{ type: Schema.Types.ObjectId, ref: "User" }],
    isBlocked: { type: Boolean, default: false },
    blockReason: { type: String, default: "" },
    isPromoted: { type: Boolean, default: false },
    promotionEndTime: { type: Date }, // When current promotion expires
    activePromotionId: { type: Schema.Types.ObjectId, ref: "Promotion" }, // Current active promotion
    
    // Blocked users list - users that this user has blocked
    blockedUsers: [{ type: Schema.Types.ObjectId, ref: "User" }],
    
    // Reports made by this user
    reports: [
      {
        reportedUser: { type: Schema.Types.ObjectId, ref: "User", required: true },
        reason: { type: String, required: true },
        description: { type: String, default: "" },
        category: { 
          type: String, 
          enum: ["inappropriate", "spam", "fake", "harassment", "other"],
          required: true 
        },
        createdAt: { type: Date, default: Date.now },
        status: { 
          type: String, 
          enum: ["pending", "reviewed", "resolved"],
          default: "pending"
        },
        adminNotes: { type: String, default: "" }
      }
    ],

    // ✅ User Ratings and Reviews
    reviews: [
      {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        rating: { type: Number, min: 1, max: 5 },
        comment: { type: String, default: "" },
        createdAt: { type: Date, default: Date.now },
      },
    ],

    // ✅ Average Rating (Calculated Field)
    averageRating: { type: Number, default: 0 },

    // Unavailable dates - days when the user is not available
    unavailableDates: [Date],

    deviceToken: { type: String, default: "" },
    wishlist: [{ type: Schema.Types.ObjectId, ref: "User" }],

    // Bank Details
    bankDetails: {
      accountType: {
        type: String,
        // enum: ["indian", "international"],
        required: false,
      },
      accountHolderName: {
        type: String,
        default: "",
      },
      bankName: {
        type: String,
        default: "",
      },
      accountNumber: {
        type: String,
        default: "",
      },
      // For Indian Banks
      ifscCode: {
        type: String,
        default: "",
      },
      // For International Banks
      swiftCode: {
        type: String,
        default: "",
      },
      iban: {
        type: String,
        default: "",
      },
      routingNumber: {
        type: String,
        default: "",
      },
      bankAddress: {
        street: { type: String, default: "" },
        city: { type: String, default: "" },
        state: { type: String, default: "" },
        country: { type: String, default: "" },
        postalCode: { type: String, default: "" },
      },
      isVerified: {
        type: Boolean,
        default: false,
      },
      verificationDate: { type: Date },
      verificationNotes: { type: String, default: "" },
      documents: [
        {
          type: { type: String },
          url: String,
          uploadedAt: { type: Date, default: Date.now },
        },
      ],
    },
  },
  { timestamps: true }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const User = model("User", userSchema);
export default User;
