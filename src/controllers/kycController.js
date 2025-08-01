import User from '../models/User.js';

// Get users with KYC data for admin
export const getKycUsers = async (req, res) => {
  try {
    const users = await User.find({}, {
      name: 1,
      email: 1,
      createdAt: 1,
      'governmentDocuments.documentNumber': 1,
      'governmentDocuments.documentImage': 1,
      'governmentDocuments.isVerified': 1,
      'governmentDocuments.verificationNotes': 1,
      'bankDetails': 1,
      // Add phone if you have a field for it
    });
    res.status(200).json({ success: true, users });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch KYC users', error: error.message });
  }
};

// Admin verifies or rejects a user's KYC
export const verifyKycUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isVerified, verificationNotes } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.governmentDocuments.isVerified = isVerified;
    user.governmentDocuments.verificationDate = new Date();
    user.governmentDocuments.verificationNotes = verificationNotes || '';
    await user.save();

    res.status(200).json({ success: true, message: `User KYC ${isVerified ? 'verified' : 'rejected'}` });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update KYC status', error: error.message });
  }
};
