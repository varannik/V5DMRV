import express from 'express';
import {
  submitDemoRequest,
  getAllDemoRequests,
  updateDemoRequestStatus,
} from '../controllers/demoRequestController.js';

const router = express.Router();

// Public route - anyone can submit a demo request
router.post('/submit', submitDemoRequest);

// Admin routes (can add auth middleware later if needed)
router.get('/all', getAllDemoRequests);
router.put('/update/:id', updateDemoRequestStatus);

export default router;

