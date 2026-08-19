import express from 'express';
import {
  generateMethodologyTemplate,
  getAvailableMethodologies,
  getMethodologyDetails
} from '../controllers/csvTemplateController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/methodologies', authMiddleware,getAvailableMethodologies);

router.get('/methodologies/:methodologyCode', authMiddleware,getMethodologyDetails);

router.get('/download/:tenantId/:subprojectId/:methodologyCode', authMiddleware,generateMethodologyTemplate);

export default router;