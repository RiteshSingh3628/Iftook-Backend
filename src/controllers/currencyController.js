import { getCurrentExchangeRate } from '../utils/currencyUtils.js';

// Get current exchange rate
export const getExchangeRate = async (req, res) => {
  try {
    const rate = await getCurrentExchangeRate();
    
    res.status(200).json({
      success: true,
      data: {
        rate,
        from: 'INR',
        to: 'USD',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in getExchangeRate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch exchange rate',
    });
  }
};

// Get multiple exchange rates
export const getExchangeRates = async (req, res) => {
  try {
    const { from = 'INR', to = 'USD' } = req.query;
    
    // For now, we only support INR to USD conversion
    if (from !== 'INR' || to !== 'USD') {
      return res.status(400).json({
        success: false,
        message: 'Only INR to USD conversion is supported',
      });
    }
    
    const rate = await getCurrentExchangeRate();
    
    res.status(200).json({
      success: true,
      data: {
        [from]: {
          [to]: rate,
        },
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in getExchangeRates:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch exchange rates',
    });
  }
}; 