import Payment from "../models/Payment.js";
import User from "../models/User.js";
import {
  generateMerchantToken,
  createPaymentPage,
  checkPaymentStatus,
} from "../services/paygicService.js";
import BankTransfer from "../models/BankTransfer.js";
import axios from "axios";
import TaxesModel from "../models/TaxesModel.js";

const CASHKAVACH_BASE_URL = "https://api.cashkavach.com/api";
const CASHKAVACH_KEY = process.env.CASHKAVACH_KEY;


// Create a payment
export const createPayment = async (req, res) => {
  try {
    const { amount } = req.body;
    if (!amount) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    const user = await User.findById(req.user._id).select("-password");

    if (!user) {
      return res.status(400).json({ message: "User is required" });
    }

    // Use proper API base URL from env variables or request context
    const apiBaseUrl =
      process.env.API_BASE_URL || `${req.protocol}://${req.get("host")}`;
    const redirectBaseUrl = `${apiBaseUrl}/api/payments`;

    const token = await generateMerchantToken();
    const merchantReferenceId = `REF${Date.now()}`;

    const paymentData = {
      mid: "IFTOOK", // Your merchant ID
      merchantReferenceId: merchantReferenceId,
      amount: amount.toString(),
      customer_mobile: user.phone || "7014892480", // Use user's phone if available
      customer_name: user.name,
      customer_email: user.email,
      redirect_URL: `${redirectBaseUrl}/redirect/success?merchantReferenceId=${merchantReferenceId}`,
      failed_URL: `${redirectBaseUrl}/redirect/failure?merchantReferenceId=${merchantReferenceId}`,
    };

    const paygicResponse = await createPaymentPage(paymentData, token);

    const newPayment = new Payment({
      sender: user._id,
      amount,
      paymentType: "wallet_deposit",
      paymentStatus: "pending", // Initial status
      title: "Wallet Top Up",
      notes: "Wallet Top Up description",
      merchantReferenceId: paymentData.merchantReferenceId,
    });

    await newPayment.save();

    return res.status(201).json({
      message: "Payment initiated successfully",
      payment: newPayment,
      payPageUrl: paygicResponse.payPageUrl,
      merchantReferenceId: merchantReferenceId, // Explicitly send merchantReferenceId
    });
  } catch (error) {
    console.error("Error creating payment:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Add this new function to handle payment redirects and verify payment status
export const handlePaymentRedirect = async (req, res) => {
  try {
    const { merchantReferenceId } = req.query;
    const { status } = req.params; // 'success' or 'failure' from URL path

    if (!merchantReferenceId) {
      return res
        .status(400)
        .json({ message: "Merchant reference ID is required." });
    }

    const payment = await Payment.findOne({ merchantReferenceId });
    if (!payment) {
      return res.status(404).json({ message: "Payment record not found." });
    }

    // Avoid processing already completed or failed payments
    if (
      payment.paymentStatus === "completed" ||
      payment.paymentStatus === "failed"
    ) {
      return res.status(200).json({
        message: `Payment already processed with status: ${payment.paymentStatus}`,
        paymentStatus: payment.paymentStatus,
      });
    }

    // Generate token and check payment status with Paygic
    const token = await generateMerchantToken();
    const statusCheckData = {
      mid: "IFTOOK", // Your merchant ID
      merchantReferenceId: merchantReferenceId,
    };

    const paygicResponse = await checkPaymentStatus(statusCheckData, token);

    console.log("Payment status check response:", paygicResponse);

    let paymentStatus = "pending";

    // Check the txnStatus from Paygic response
    if (paygicResponse.txnStatus === "SUCCESS") {
      paymentStatus = "completed";

      // Update user wallet balance
      const user = await User.findById(payment.sender);
      if (user) {
        user.wallet = (user.wallet || 0) + payment.amount;
        await user.save();
      }
    } else if (paygicResponse.txnStatus === "FAILED" || status === "failure") {
      paymentStatus = "failed";
    }

    // Update payment status
    payment.paymentStatus = paymentStatus;
    await payment.save();

    // Return HTML response with embedded data for WebView to extract
    // This allows the WebView to close itself and pass data back to the Flutter app
    return res.send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${
            paymentStatus === "completed"
              ? "Payment Successful"
              : "Payment Failed"
          }</title>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            body {
              font-family: Arial, sans-serif;
              text-align: center;
              padding: 20px;
              background-color: #f5f5f5;
            }
            .container {
              background-color: white;
              border-radius: 8px;
              padding: 20px;
              box-shadow: 0 2px 10px rgba(0,0,0,0.1);
              max-width: 500px;
              margin: 0 auto;
            }
            .success {
              color: #4CAF50;
            }
            .failure {
              color: #F44336;
            }
            h1 {
              margin-bottom: 20px;
            }
            p {
              margin-bottom: 15px;
              font-size: 16px;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <h1 class="${
              paymentStatus === "completed" ? "success" : "failure"
            }">
              ${
                paymentStatus === "completed"
                  ? "Payment Successful!"
                  : "Payment Failed"
              }
            </h1>
            <p>Reference ID: ${merchantReferenceId}</p>
            <p>Amount: ₹${payment.amount}</p>
            <p>Status: ${paymentStatus.toUpperCase()}</p>
            <p id="message">Redirecting back to app...</p>
          </div>
          
          <script>
            // Store payment data for Flutter WebView to retrieve
            window.paymentData = {
              status: "${paymentStatus}",
              merchantReferenceId: "${merchantReferenceId}"
            };
            
            // The Flutter WebView will detect this and handle the redirect
            document.addEventListener('DOMContentLoaded', function() {
              // Give the WebView time to extract the data
              setTimeout(function() {
                // Send message to Flutter (if needed)
                if (window.flutter_inappwebview) {
                  window.flutter_inappwebview.callHandler('paymentComplete', window.paymentData);
                }
              }, 500);
            });
          </script>
        </body>
      </html>
    `);
  } catch (error) {
    console.error("Error handling payment redirect:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Add webhook handler for Paygic callbacks
export const handlePaymentWebhook = async (req, res) => {
  try {
    console.log("Payment webhook received:", req.body);

    const { data, txnStatus } = req.body;

    if (!data || !data.merchantReferenceId) {
      return res.status(400).json({ message: "Invalid webhook data" });
    }

    const { merchantReferenceId, amount } = data;

    // Find the payment record
    const payment = await Payment.findOne({ merchantReferenceId });
    if (!payment) {
      return res.status(404).json({ message: "Payment record not found." });
    }

    // Only process if payment is still pending
    if (payment.paymentStatus === "pending") {
      if (txnStatus === "SUCCESS") {
        payment.paymentStatus = "completed";

        // Update user wallet balance
        const user = await User.findById(payment.sender);
        if (user) {
          user.wallet = (user.wallet || 0) + payment.amount;
          await user.save();
        }
      } else {
        payment.paymentStatus = "failed";
      }

      await payment.save();
    }

    return res.status(200).json({ message: "Webhook processed successfully" });
  } catch (error) {
    console.error("Error handling payment webhook:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const getUserTransactions = async (req, res) => {
  try {
    const userId = req.params.id; // Get userId from request params

    if (!userId) {
      return res.status(400).json({ message: "User ID is required" });
    }

    // Fetch transactions where user is either sender or receiver
    const transactions = await Payment.find({
      $or: [{ sender: userId }, { receiver: userId }],
    }).sort({ paymentDate: -1 }); // Sort by latest

    return res.status(200).json({ transactions });
  } catch (error) {
    console.error("Error fetching transactions:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const fetchAllPayments = async (req, res) => {
  try {
    // Fetch categorized transactions
    const paymentsReceived = await Payment.find({
      paymentType: "earning",
    })
      .populate("sender", "name email")
      .populate("receiver", "name email")
      .sort({ paymentDate: -1 });

    const paymentsWithdrawn = await Payment.find({
      paymentType: "withdrawal",
    })
      .populate("sender", "name email bankDetails governmentDocuments")
      .populate("receiver", "name email")
      .sort({ paymentDate: -1 });


    const walletTransactions = await Payment.find({
      paymentType: { $in: ["wallet_deposit", "wallet_payment", "refund"] },
    })
      .populate("sender", "name email walletBalance")
      .populate("receiver", "name email")
      .sort({ paymentDate: -1 });

    return res.status(200).json({
      success: true,
      data: {
        paymentsReceived,
        paymentsWithdrawn,
        walletTransactions,
      },
    });
  } catch (error) {
    console.error("Error fetching payments:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

export const initiateTransferToBank = async (req, res) => {
  try {
    const {
      bankName,
      accountNo,
      ifsc,
      accountHolderName,
      accountType,
      amount,
      txnMode,
      remarks,
    } = req.body;

    // Enforce minimum withdrawal amount
    if (!amount || parseFloat(amount) < 1000) {
      return res.status(400).json({
        success: false,
        message: 'Minimum withdrawal amount is ₹1000',
      });
    }

    // Block multiple pending withdrawal requests
    const existingPending = await Payment.findOne({
      sender: req.user._id,
      paymentType: "withdrawal",
      paymentStatus: "pending"
    });
    if (existingPending) {
      return res.status(400).json({
        success: false,
        message: "You already have a pending withdrawal request. Please wait until it is processed."
      });
    }

    const orderId = `IFTOOK${Date.now()}`;

    // taxdetails
    const taxdetails = await TaxesModel.findById("687735597698e10d0413361e");
    // deduction of the taxes and other charges

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(400).json({ success: false, message: "User not found" });
    }
    // Check if withdrawal amount is greater than wallet balance
    if (parseFloat(amount) > (user.walletBalance || 0)) {
      return res.status(400).json({
        success: false,
        message: "Insufficient wallet balance"
      });
    }
    if (!user.location?.country) {
      return res.status(400).json({ success: false, message: "User country not set" });
    }
    if (!taxdetails) {
      return res.status(500).json({ success: false, message: "Tax details not found" });
    }

    const isIndian = user.location.country.toLowerCase() === "india";
    const tdsPercent = isIndian ? taxdetails.IndianTDS : taxdetails.InternationalTDS;
    const gstPercent = taxdetails.gst;
    const companyCommissionPercent = taxdetails.companyCommission;
    const paymentGatewayPercent = taxdetails.paymentGateway;

    const amountNum = parseFloat(amount);

    const tds = (tdsPercent / 100) * amountNum;
    const gst = (gstPercent / 100) * amountNum;
    const companyCommission = (companyCommissionPercent / 100) * amountNum;
    const paymentGateway = (paymentGatewayPercent / 100) * amountNum;

    const totalDeductions = tds + gst + companyCommission + paymentGateway;
    const netAmount = amountNum - totalDeductions;

    if (netAmount <= 0) {
      return res.status(400).json({ success: false, message: "Net amount after deductions is not valid" });
    }

    const payoutData = {
      OrderId: orderId,
      BankName: bankName,
      AccountNo: accountNo,
      Ifsc: ifsc,
      AccountHolderName: accountHolderName,
      AccountType: accountType,
      Amount: netAmount.toFixed(2).toString(),
      TxnMode: txnMode || "IMPS",
      Remarks: remarks || "Wallet Withdrawal",
      latitude: "28.6798",
      longitude: "77.0927",
    };

    const response = await axios.post(
      `${CASHKAVACH_BASE_URL}/PayoutTransfer`,
      payoutData,
      {
        headers: {
          AuthorizedKey: CASHKAVACH_KEY,
          "Content-Type": "application/json",
        },
      }
    );

    // Extract status from response based on statusCode
    let transferStatus = "PENDING";
    if (response.data.statusCode === "TUP") {
      transferStatus = "PENDING";
    } else if (response.data.statusCode === "TXN") {
      transferStatus = "SUCCESS";
    } else {
      transferStatus = "FAILED";
    }

    // Create bank transfer record
    const bankTransfer = new BankTransfer({
      userId: req.user._id,
      orderId,
      ...payoutData,
      status: transferStatus,
      utrNumber: response.data.dataContent?.bankrrnno || null,
    });
    await bankTransfer.save();

    // Create withdrawal payment record
    if(isIndian){
      const payment = new Payment({
        sender: req.user._id,
        amount: parseFloat(amount),
        paymentType: "withdrawal",
        paymentStatus: "pending",
        title: "Bank Transfer",
        notes: remarks || "Wallet withdrawal to bank",
        merchantReferenceId: orderId,
        indianTDS:tds,
        gst:gst,
        platformCommission:companyCommission,
        gatewayCharge:paymentGateway,
        netamount:netAmount
        
      });
      await payment.save();
    }
    else{
      const payment = new Payment({
        sender: req.user._id,
        amount: parseFloat(amount),
        paymentType: "withdrawal",
        paymentStatus: "pending",
        title: "Bank Transfer",
        notes: remarks || "Wallet withdrawal to bank",
        merchantReferenceId: orderId,
        internationalTDS:tds,
        gst:gst,
        platformCommission:companyCommission,
        gatewayCharge:paymentGateway,
        netamount:netAmount
        
      });
      await payment.save();

    }

    // Deduct amount from user's wallet
    if (user) {
      user.blockedFunds = (user.blockedFunds || 0) + parseFloat(amount);
      await user.save();
    }

    return res.status(200).json({
      success: true,
      message: "Transfer initiated successfully",
      data: {
        orderId,
        status: transferStatus,
        ...response.data,
      },
    });
  } catch (error) {
    console.error("Bank transfer error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Transfer failed",
      error: error.response?.data || error.message,
    });
  }
};

export const checkTransferStatus = async (req, res) => {
  try {
    const { orderId } = req.body;

    const response = await axios.post(
      `${CASHKAVACH_BASE_URL}/DoCheckStatus`,
      { orderId },
      {
        headers: {
          AuthorizedKey: CASHKAVACH_KEY,
          "Content-Type": "application/json",
        },
      }
    );

    // Update transfer status in our database
    const transfer = await BankTransfer.findOne({ orderId });
    if (transfer) {
      transfer.status = response.data.dataContent[0].Status;
      transfer.utrNumber = response.data.dataContent[0].UTRNumber;
      await transfer.save();
    }

    return res.status(200).json({
      success: true,
      data: response.data,
    });
  } catch (error) {
    console.error("Status check error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Add this new function for payment verification
export const verifyPayment = async (req, res) => {
  try {
    const { merchantReferenceId } = req.params;

    if (!merchantReferenceId) {
      return res
        .status(400)
        .json({ message: "Merchant reference ID is required." });
    }

    const payment = await Payment.findOne({ merchantReferenceId });
    if (!payment) {
      return res.status(404).json({ message: "Payment record not found." });
    }

    // If payment is still pending, check status with Paygic
    if (payment.paymentStatus === "pending") {
      const token = await generateMerchantToken();
      const statusCheckData = {
        mid: "IFTOOK", // Your merchant ID
        merchantReferenceId: merchantReferenceId,
      };

      const paygicResponse = await checkPaymentStatus(statusCheckData, token);
      console.log("Payment verification response:", paygicResponse);

      // Update payment status based on Paygic response
      if (paygicResponse.txnStatus === "SUCCESS") {
        payment.paymentStatus = "completed";

        // Update user wallet balance
        const user = await User.findById(payment.sender);
        if (user) {
          user.wallet = (user.wallet || 0) + payment.amount;
          await user.save();
        }
      } else if (paygicResponse.txnStatus === "FAILED") {
        payment.paymentStatus = "failed";
      }

      await payment.save();
    }

    return res.status(200).json({
      message: `Payment status: ${payment.paymentStatus}`,
      paymentStatus: payment.paymentStatus,
      amount: payment.amount,
      date: payment.paymentDate,
    });
  } catch (error) {
    console.error("Error verifying payment:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Create payment entry for frontend-initiated payments (Paygic handled on frontend) --Wallet Top Up
export const createPaymentEntry = async (req, res) => {
  try {
    const {
      amount,
      merchantReferenceId,
      customerName,
      customerEmail,
      customerMobile,
    } = req.body;

    if (!amount || !merchantReferenceId) {
      return res
        .status(400)
        .json({ message: "Amount and merchant reference ID are required" });
    }

    const user = await User.findById(req.user._id).select("-password");
    if (!user) {
      return res.status(400).json({ message: "User is required" });
    }

    // Check if payment entry already exists
    const existingPayment = await Payment.findOne({ merchantReferenceId });
    if (existingPayment) {
      return res.status(400).json({
        message: "Payment entry already exists",
        payment: existingPayment,
      });
    }

    const newPayment = new Payment({
      sender: user._id,
      amount,
      paymentType: "wallet_deposit",
      paymentStatus: "pending", // Initial status
      title: "Wallet Top Up",
      notes: "Wallet Top Up via Paygic",
      merchantReferenceId: merchantReferenceId,
    });

    await newPayment.save();

    return res.status(201).json({
      message: "Payment entry created successfully",
      payment: newPayment,
    });
  } catch (error) {
    console.error("Error creating payment entry:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Update payment status and add money to wallet on success
export const updatePaymentStatusAndWallet = async (req, res) => {
  try {
    const { merchantReferenceId, paymentStatus } = req.body;

    if (!merchantReferenceId || !paymentStatus) {
      return res.status(400).json({
        message: "Merchant reference ID and payment status are required",
      });
    }

    // Find the payment record
    const payment = await Payment.findOne({ merchantReferenceId });
    if (!payment) {
      return res.status(404).json({ message: "Payment record not found" });
    }

    // Check if payment is already processed
    if (
      payment.paymentStatus === "success" ||
      payment.paymentStatus === "completed"
    ) {
      return res.status(400).json({
        message: "Payment already processed",
        payment: payment,
      });
    }

    // Update payment status
    payment.paymentStatus = paymentStatus;
    await payment.save();

    // If payment is successful, add money to wallet
    if (paymentStatus === "success" || paymentStatus === "completed") {
      const user = await User.findById(payment.sender);
      if (user) {
        // Update user wallet balance
        const previousBalance = user.walletBalance || 0;
        const newBalance = previousBalance + payment.amount;

        user.walletBalance = newBalance;
        await user.save();

        // Update payment record with wallet balance after transaction
        payment.walletBalanceAfterTransaction = newBalance;
        await payment.save();

        return res.status(200).json({
          message: "Payment successful and wallet updated",
          payment: payment,
          previousBalance: previousBalance,
          newBalance: newBalance,
          amountAdded: payment.amount,
        });
      } else {
        return res.status(404).json({ message: "User not found" });
      }
    }

    return res.status(200).json({
      message: `Payment status updated to ${paymentStatus}`,
      payment: payment,
    });
  } catch (error) {
    console.error("Error updating payment status and wallet:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Add money to wallet (dedicated function for payment flow)
export const addMoneyToWalletFromPayment = async (req, res) => {
  try {
    const { merchantReferenceId } = req.body;

    if (!merchantReferenceId) {
      return res
        .status(400)
        .json({ message: "Merchant reference ID is required" });
    }

    // Find the payment record
    const payment = await Payment.findOne({ merchantReferenceId });
    if (!payment) {
      return res.status(404).json({ message: "Payment record not found" });
    }

    // Check if payment is successful
    if (
      payment.paymentStatus !== "success" &&
      payment.paymentStatus !== "completed"
    ) {
      return res.status(400).json({
        message: "Payment is not successful yet",
        currentStatus: payment.paymentStatus,
      });
    }

    // Check if money is already added to wallet
    if (payment.walletBalanceAfterTransaction !== undefined) {
      return res.status(400).json({
        message: "Money already added to wallet for this payment",
        payment: payment,
      });
    }

    const user = await User.findById(payment.sender);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Update user wallet balance
    const previousBalance = user.walletBalance || 0;
    const newBalance = previousBalance + payment.amount;

    user.walletBalance = newBalance;
    await user.save();

    // Update payment record with wallet balance after transaction
    payment.walletBalanceAfterTransaction = newBalance;
    await payment.save();

    return res.status(200).json({
      message: "Money added to wallet successfully",
      payment: payment,
      previousBalance: previousBalance,
      newBalance: newBalance,
      amountAdded: payment.amount,
    });
  } catch (error) {
    console.error("Error adding money to wallet from payment:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Check payment status with Paygic and update accordingly
export const checkAndUpdatePaymentStatus = async (req, res) => {
  try {
    const { merchantReferenceId } = req.body;

    if (!merchantReferenceId) {
      return res
        .status(400)
        .json({ message: "Merchant reference ID is required" });
    }

    // Find the payment record
    const payment = await Payment.findOne({ merchantReferenceId });
    if (!payment) {
      return res.status(404).json({ message: "Payment record not found" });
    }

    // If payment is already processed, return current status
    if (
      payment.paymentStatus === "success" ||
      payment.paymentStatus === "completed"
    ) {
      return res.status(200).json({
        message: "Payment already processed",
        payment: payment,
        alreadyProcessed: true,
      });
    }

    try {
      // Generate token and check payment status with Paygic
      const token = await generateMerchantToken();
      const statusCheckData = {
        mid: "IFTOOK", // Your merchant ID
        merchantReferenceId: merchantReferenceId,
      };

      const paygicResponse = await checkPaymentStatus(statusCheckData, token);
      console.log("Paygic payment status check response:", paygicResponse);

      let newPaymentStatus = payment.paymentStatus; // Keep current status as default

      // Update payment status based on Paygic response
      if (paygicResponse.txnStatus === "SUCCESS") {
        newPaymentStatus = "success";

        // Update payment status
        payment.paymentStatus = newPaymentStatus;
        await payment.save();

        // Add money to wallet
        const user = await User.findById(payment.sender);
        if (user) {
          const previousBalance = user.walletBalance || 0;
          const newBalance = previousBalance + payment.amount;

          user.walletBalance = newBalance;
          await user.save();

          // Update payment record with wallet balance after transaction
          payment.walletBalanceAfterTransaction = newBalance;
          await payment.save();

          return res.status(200).json({
            message: "Payment verified and wallet updated successfully",
            payment: payment,
            previousBalance: previousBalance,
            newBalance: newBalance,
            amountAdded: payment.amount,
            paygicStatus: paygicResponse.txnStatus,
          });
        }
      } else if (paygicResponse.txnStatus === "FAILED") {
        newPaymentStatus = "failed";
        payment.paymentStatus = newPaymentStatus;
        await payment.save();
      }

      return res.status(200).json({
        message: `Payment status checked and updated to ${newPaymentStatus}`,
        payment: payment,
        paygicStatus: paygicResponse.txnStatus,
      });
    } catch (paygicError) {
      console.error("Error checking with Paygic:", paygicError);
      return res.status(200).json({
        message: "Could not verify with Paygic, but payment record exists",
        payment: payment,
        error: "Paygic verification failed",
      });
    }
  } catch (error) {
    console.error("Error checking and updating payment status:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// Admin: Change payment status and add a note
export const adminUpdatePaymentStatus = async (req, res) => {
  try {
    
    const { paymentId } = req.params;
    const { status, note,transactionId } = req.body;
    console.log("status",status);
    // Check if user is admin
    const adminUser = await User.findById(req.user._id);
    if (!adminUser || adminUser.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Not authorized. Only admin can update payment status."
      });
    }

    // Validate status
    const validStatuses = ["pending", "success", "failed", "refunded","paid","dispute"];
    if (!status || !validStatuses.includes(status.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${validStatuses.join(", ")}`
      });
    }

    // Find payment
    const payment = await Payment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found"
      });
    }

    payment.paymentStatus = status;
    if (note) {
      payment.notes = note;
    }
    if(transactionId){
      payment.transactionId = transactionId
    }
    await payment.save();

    return res.status(200).json({
      success: true,
      message: "Payment status updated successfully",
      payment
    });
  } catch (error) {
    console.error("Error updating payment status by admin:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message
    });
  }
};
//admin: Update note
export const adminUpdateNote = async (req, res) => {
  try {
    console.log(res.body)
    
    const { noteId } = req.params;
    const { note } = req.body;
    // Check if user is admin
    const adminUser = await User.findById(req.user._id);
    if (!adminUser || adminUser.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Not authorized. Only admin can update payment note."
      });
    }
    // Find payment
    const payment = await Payment.findById(noteId);
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found"
      });
    }
    if (note) {
      payment.notes = note;
    }
    await payment.save();

    return res.status(200).json({
      success: true,
      message: "Payment note updated successfully",
      payment
    });
  } catch (error) {
    console.error("Error updating payment status by admin:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message
    });
  }
};



