import mongoose from "mongoose";

const bankTransferSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  orderId: {
    type: String,
    required: true,
    unique: true,
  },
  bankName: String,
  accountNo: String,
  ifsc: String,
  accountHolderName: String,
  accountType: String,
  amount: Number,
  txnMode: String,
  status: {
    type: String,
    enum: ["PENDING", "FAILED", "SUCCESS"],
    default: "PENDING",
  },
  utrNumber: String,
  remarks: String,
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

export default mongoose.model("BankTransfer", bankTransferSchema);
