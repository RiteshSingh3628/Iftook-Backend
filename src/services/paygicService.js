import axios from "axios";

const PAYGIC_BASE_URL = "https://server.paygic.in/api/v2";

// Generate a merchant token
export const generateMerchantToken = async () => {
  try {
    const response = await axios.post(
      `${PAYGIC_BASE_URL}/createMerchantToken`,
      {
        mid: "IFTOOK",
        password: "VUY*^587v^%g",
      }
    );

    if (response.data.status) {
      return response.data.data.token; // Return the generated token
    } else {
      throw new Error("Failed to generate token");
    }
  } catch (error) {
    console.error("Error generating merchant token:", error);
    throw error;
  }
};

// Create a payment page
export const createPaymentPage = async (paymentData, token) => {
  try {
    const response = await axios.post(
      `${PAYGIC_BASE_URL}/createPaymentPage`,
      paymentData,
      {
        headers: {
          token: token, // Use the generated token
        },
      }
    );
    console.log("payment res: ", response.data);
    if (response.data.status) {
      return response.data.data; // Return the payment page URL and details
    } else {
      throw new Error("Failed to create payment page");
    }
  } catch (error) {
    console.error("Error creating payment page:", error);
    throw error;
  }
};

// Check payment status
export const checkPaymentStatus = async (merchantReferenceId, token) => {
  try {
    const response = await axios.post(
      `${PAYGIC_BASE_URL}/checkPaymentStatus`,
      {
        mid: "Your Merchant ID", // Replace with your Merchant ID
        merchantReferenceId, // Unique reference ID for the merchant
      },
      {
        headers: {
          token, // Use the generated token
        },
      }
    );

    if (response.data.status) {
      return response.data; // Return the payment status
    } else {
      throw new Error("Failed to check payment status");
    }
  } catch (error) {
    console.error("Error checking payment status:", error);
    throw error;
  }
};
