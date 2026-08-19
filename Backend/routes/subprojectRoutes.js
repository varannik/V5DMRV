import express from 'express';
import {
  registerSubproject,
  getSubprojectsByTenantAndProject,
  updateSubprojectController,
  deleteSubprojectController
} from '../controllers/subprojectController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/subprojects', authMiddleware, registerSubproject);
router.get('/subprojects/:tenantId/:projectId', authMiddleware, getSubprojectsByTenantAndProject);
router.put('/subprojects/:subprojectId', authMiddleware, updateSubprojectController);
router.delete('/subprojects/:subprojectId', authMiddleware, deleteSubprojectController);

export default router;
