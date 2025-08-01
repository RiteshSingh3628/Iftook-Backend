import cron from 'node-cron';
import { cleanupExpiredPromotions } from '../controllers/promotionController.js';

// Initialize cron jobs
export const initializeCronJobs = () => {
  console.log('🕐 Initializing cron jobs...');

  // Clean up expired promotions every hour
  cron.schedule('0 * * * *', async () => {
    console.log('🧹 Running expired promotions cleanup...');
    try {
      await cleanupExpiredPromotions();
      console.log('✅ Expired promotions cleanup completed');
    } catch (error) {
      console.error('❌ Error in expired promotions cleanup:', error);
    }
  });

  // Clean up expired promotions every 5 minutes (for testing)
  // cron.schedule('*/5 * * * *', async () => {
  //   console.log('🧹 Running expired promotions cleanup (test)...');
  //   try {
  //     await cleanupExpiredPromotions();
  //     console.log('✅ Expired promotions cleanup completed (test)');
  //   } catch (error) {
  //     console.error('❌ Error in expired promotions cleanup (test):', error);
  //   }
  // });

  console.log('✅ Cron jobs initialized successfully');
}; 