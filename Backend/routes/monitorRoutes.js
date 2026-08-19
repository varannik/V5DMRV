import express from 'express';
import { getDashboard } from '../controllers/monitorController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/monitor', authMiddleware, getDashboard);

export default router;