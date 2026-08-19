import express from 'express';
import { 
  getAIRecommendation, 
  getBatchAIRecommendations,
  getMethodologyDocuments,
  getSubprojectMethodologyDocuments
} from '../controllers/aiRecommendationController.js';
import verifyToken from '../middleware/authMiddleware.js';

const router = express.Router();

/**
 * @route POST /api/ai/recommendation
 * @desc Get AI recommendation for a single validation error/warning
 * @access Private
 */
router.post('/recommendation', verifyToken, getAIRecommendation);

/**
 * @route POST /api/ai/recommendations/batch
 * @desc Get AI recommendations for multiple validation errors/warnings
 * @access Private
 */
router.post('/recommendations/batch', verifyToken, getBatchAIRecommendations);

/**
 * @route GET /api/ai/methodology-documents/:methodologyCode
 * @desc Get document requirements for a specific methodology
 * @access Private
 */
router.get('/methodology-documents/:methodologyCode', verifyToken, getMethodologyDocuments);

/**
 * @route GET /api/ai/methodology-documents/subproject/:subprojectId
 * @desc Get document requirements for current subproject's methodology
 * @access Private
 */
router.get('/methodology-documents/subproject/:subprojectId', verifyToken, getSubprojectMethodologyDocuments);

export default router;

