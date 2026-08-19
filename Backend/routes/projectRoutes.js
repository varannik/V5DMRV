import express from 'express';
import { registerProject,getProjectsByTenant, updateProject, deleteProjectController} from '../controllers/projectController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/projects', authMiddleware, registerProject);

router.get('/projects/:tenantId', authMiddleware, getProjectsByTenant);

router.put('/projects/:projectId', authMiddleware, updateProject);

router.delete('/projects/:projectId', authMiddleware, deleteProjectController);


export default router;