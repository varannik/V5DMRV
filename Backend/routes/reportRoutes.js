import express from 'express';
import { generateReport } from '../controllers/reportController.js';
import authMiddleware from '../middleware/authMiddleware.js';
 
const router = express.Router();
 
router.get('/generate-report', authMiddleware, generateReport);
 
export default router;