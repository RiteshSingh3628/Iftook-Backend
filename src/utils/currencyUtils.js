// Currency utility functions for handling INR and USD conversions

// Cache for exchange rates to avoid too many API calls
let exchangeRateCache = {
  rate: 0.012, // Default fallback rate
  lastUpdated: null,
  cacheDuration: 60 * 60 * 1000, // 1 hour cache
};

/**
 * Fetch real-time exchange rate from API
 * @returns {Promise<number>} - Exchange rate
 */
const fetchExchangeRate = async () => {
  try {
    // Check if we have a valid cached rate
    if (exchangeRateCache.lastUpdated && 
        (Date.now() - exchangeRateCache.lastUpdated) < exchangeRateCache.cacheDuration) {
      console.log('Using cached exchange rate:', exchangeRateCache.rate);
      return exchangeRateCache.rate;
    }

    // Fetch from free currency API
    const response = await fetch('https://api.exchangerate-api.com/v4/latest/INR');
    const data = await response.json();
    
    if (data && data.rates && data.rates.USD) {
      const rate = data.rates.USD;
      exchangeRateCache = {
        rate,
        lastUpdated: Date.now(),
        cacheDuration: 60 * 60 * 1000, // 1 hour cache
      };
      console.log('Fetched new exchange rate:', rate);
      return rate;
    } else {
      console.warn('Failed to fetch exchange rate, using cached/default rate');
      return exchangeRateCache.rate;
    }
  } catch (error) {
    console.error('Error fetching exchange rate:', error);
    return exchangeRateCache.rate; // Return cached or default rate
  }
};

/**
 * Get current exchange rate (async)
 * @returns {Promise<number>} - Current INR to USD rate
 */
export const getCurrentExchangeRate = async () => {
  return await fetchExchangeRate();
};

/**
 * Check if user is from India
 * @param {string} country - User's country
 * @returns {boolean} - True if user is from India
 */
export const isIndianUser = (country) => {
  return country?.toLowerCase() === 'india';
};

/**
 * Get currency symbol based on country
 * @param {string} country - User's country
 * @returns {string} - Currency symbol
 */
export const getCurrencySymbol = (country) => {
  if (isIndianUser(country)) {
    return '₹';
  } else {
    return '$';
  }
};

/**
 * Get currency code based on country
 * @param {string} country - User's country
 * @returns {string} - Currency code
 */
export const getCurrencyCode = (country) => {
  if (isIndianUser(country)) {
    return 'INR';
  } else {
    return 'USD';
  }
};

/**
 * Convert amount from INR to USD
 * @param {number} inrAmount - Amount in INR
 * @param {number} rate - Exchange rate (optional, will fetch if not provided)
 * @returns {Promise<number>} - Amount in USD
 */
export const convertInrToUsd = async (inrAmount, rate = null) => {
  const exchangeRate = rate || await fetchExchangeRate();
  return inrAmount * exchangeRate;
};

/**
 * Convert amount from USD to INR
 * @param {number} usdAmount - Amount in USD
 * @param {number} rate - Exchange rate (optional, will fetch if not provided)
 * @returns {Promise<number>} - Amount in INR
 */
export const convertUsdToInr = async (usdAmount, rate = null) => {
  const exchangeRate = rate || await fetchExchangeRate();
  return usdAmount / exchangeRate;
};

/**
 * Format amount based on country
 * @param {number} amount - Amount to format
 * @param {string} country - User's country
 * @returns {string} - Formatted amount
 */
export const formatAmount = (amount, country) => {
  if (isIndianUser(country)) {
    // Format as INR (no decimal places)
    return `₹${Math.round(amount).toLocaleString('en-IN')}`;
  } else {
    // Format as USD (2 decimal places)
    return `$${amount.toFixed(2)}`;
  }
};

/**
 * Format amount without symbol (just the number)
 * @param {number} amount - Amount to format
 * @param {string} country - User's country
 * @returns {string} - Formatted amount without symbol
 */
export const formatAmountWithoutSymbol = (amount, country) => {
  if (isIndianUser(country)) {
    return Math.round(amount).toLocaleString('en-IN');
  } else {
    return amount.toFixed(2);
  }
};

/**
 * Get appropriate amount based on country (convert if needed)
 * @param {number} amount - Amount to convert
 * @param {string} country - User's country
 * @returns {Promise<number>} - Converted amount
 */
export const getAppropriateAmount = async (amount, country) => {
  if (isIndianUser(country)) {
    // If amount is in USD, convert to INR
    return await convertUsdToInr(amount);
  } else {
    // If amount is in INR, convert to USD
    return await convertInrToUsd(amount);
  }
};

/**
 * Format wallet balance
 * @param {number} balance - Wallet balance
 * @param {string} country - User's country
 * @returns {string} - Formatted wallet balance
 */
export const formatWalletBalance = (balance, country) => {
  return formatAmount(balance, country);
};

/**
 * Format earnings
 * @param {number} earnings - Earnings amount
 * @param {string} country - User's country
 * @returns {string} - Formatted earnings
 */
export const formatEarnings = (earnings, country) => {
  return formatAmount(earnings, country);
};

/**
 * Format meeting/instatalk rates
 * @param {number} rate - Rate per minute
 * @param {string} country - User's country
 * @returns {string} - Formatted rate
 */
export const formatRate = (rate, country) => {
  return formatAmount(rate, country);
};

/**
 * Format promotion prices
 * @param {number} price - Promotion price
 * @param {string} country - User's country
 * @returns {string} - Formatted price
 */
export const formatPromotionPrice = (price, country) => {
  return formatAmount(price, country);
};

/**
 * Format tip amounts
 * @param {number} tip - Tip amount
 * @param {string} country - User's country
 * @returns {string} - Formatted tip
 */
export const formatTipAmount = (tip, country) => {
  return formatAmount(tip, country);
};

/**
 * Get currency display text for UI
 * @param {string} country - User's country
 * @returns {string} - Currency display text
 */
export const getCurrencyDisplayText = (country) => {
  if (isIndianUser(country)) {
    return 'INR';
  } else {
    return 'USD';
  }
};

/**
 * Convert user's earnings to appropriate currency based on their country
 * @param {Object} earnings - User's earnings object
 * @param {string} country - User's country
 * @returns {Promise<Object>} - Converted earnings object
 */
export const convertEarningsToUserCurrency = async (earnings, country) => {
  if (!earnings) return null;
  
  if (isIndianUser(country)) {
    // User is from India, return earnings as is (assuming they're in INR)
    return earnings;
  } else {
    // User is not from India, convert to USD
    const rate = await fetchExchangeRate();
    return {
      chat: await convertInrToUsd(earnings.chat || 150, rate),
      voice: await convertInrToUsd(earnings.voice || 300, rate),
      video: await convertInrToUsd(earnings.video || 450, rate),
      live: await convertInrToUsd(earnings.live || 5, rate),
      instaTalk: await convertInrToUsd(earnings.instaTalk || 0, rate),
      subscription: await convertInrToUsd(earnings.subscription || 700, rate),
    };
  }
};

/**
 * Convert user's wallet balance to appropriate currency based on their country
 * @param {number} balance - Wallet balance
 * @param {string} country - User's country
 * @returns {Promise<number>} - Converted balance
 */
export const convertWalletBalanceToUserCurrency = async (balance, country) => {
  if (isIndianUser(country)) {
    // User is from India, return balance as is (assuming it's in INR)
    return balance;
  } else {
    // User is not from India, convert to USD
    return await convertInrToUsd(balance);
  }
};

/**
 * Convert promotion prices to appropriate currency based on user's country
 * @param {Array} promotionPackages - Promotion packages
 * @param {string} country - User's country
 * @returns {Promise<Array>} - Converted packages
 */
export const convertPromotionPackagesToUserCurrency = async (promotionPackages, country) => {
  if (!promotionPackages || !Array.isArray(promotionPackages)) return promotionPackages;
  
  if (isIndianUser(country)) {
    // Keep as is for Indian users (assuming prices are in INR)
    return promotionPackages;
  } else {
    // Convert to USD for international users
    const rate = await fetchExchangeRate();
    return promotionPackages.map(pkg => ({
      ...pkg,
      price: pkg.price * rate
    }));
  }
}; 