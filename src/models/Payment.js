import mongoose from "mongoose";

const { Schema, model } = mongoose; // ✅ Extract Schema and model from mongoose

const paymentSchema = new Schema({
  sender: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true, // The user making the payment
  },
  receiver: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: function () {
      return this.paymentCategory === "earning"; // Receiver required for earnings
    },
  },
  amount: {
    type: Number,
    required: true,
    min: 0, // Ensures valid amounts
  },
  paymentStatus: {
    type: String,
    required: true,
    enum: ["pending", "success", "failed", "refunded","paid","dispute"],
  },
  modeOfPayment:{
    type:String,
    default:"paygic"
  },
  paymentDate: {
    type: Date,
    required: true,
    default: Date.now,
  },
  paymentType: {
    type: String,
    enum: [
      "earning",
      "withdrawal",
      "refund",
      "wallet_deposit",
      "wallet_payment",
    ],
  },
  transactionId: {
    type: String,
    unique: true,
    sparse: true, // Ensures uniqueness if present
  },
  merchantReferenceId: {
    type: String,
  },
  title: {
    type: String,
    required: true,
  },
  notes: {
    type: String, // Additional details like refund reasons, etc.
  },
  walletBalanceAfterTransaction: {
    type: Number, // Store the user's wallet balance after a wallet transaction
  },
  // additional fields for taxes
  indianTDS:{
    type:Number
  },
  internationalTDS:{
    type:Number
  },
  gst:{
    type:Number
  },
  platformCommission:{
    type:Number
  },
  gatewayCharge:{
    type:Number
  },
  netamount:{
    type:Number
  }
});

const Payment = model("Payment", paymentSchema);
export default Payment;
