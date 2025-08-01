import express from 'express';
import { getExchangeRate, getExchangeRates } from '../controllers/currencyController.js';

const router = express.Router();

// Get current exchange rate
router.get('/rate', getExchangeRate);

// Get exchange rates with parameters
router.get('/rates', getExchangeRates);

export default router; 