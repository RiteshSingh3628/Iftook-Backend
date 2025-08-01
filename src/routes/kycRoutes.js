import express from 'express';
import { getKycUsers, verifyKycUser } from '../controllers/kycController.js';

const router = express.Router();

// GET all users with KYC data (admin)
router.get('/users', getKycUsers);

// PATCH verify/reject a user's KYC (admin)
router.patch('/verify/:userId', verifyKycUser);

export default router; 