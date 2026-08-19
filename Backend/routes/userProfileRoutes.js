import express from 'express';
import { 
  getUserProfileHandler, 
  updateUserProfileHandler,
  getAvatarUploadUrlHandler,
  updateAvatarUrlHandler 
} from '../controllers/userProfileController.js';
import { authMiddleware } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

// Get user profile
router.get('/profile', getUserProfileHandler);

// Update user profile
router.put('/profile', updateUserProfileHandler);

// Get presigned URL for avatar upload
router.post('/avatar/upload-url', getAvatarUploadUrlHandler);

// Update avatar URL in Cognito
router.put('/avatar', updateAvatarUrlHandler);

export default router;