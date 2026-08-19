import express from 'express';
import lcaController from '../controllers/lcaController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

// All LCA routes expose tenant-scoped data and MUST be authenticated.
router.use(authMiddleware);

router.get('/emission-parameters', lcaController.getEmissionParameters);
router.get('/emission-factors-for-project', lcaController.getEmissionFactorsForProject);
router.post('/save', lcaController.saveLCAData);
router.get('/data/:subprojectId', lcaController.getLCAData);
router.post('/config', lcaController.saveProjectConfig);
router.get('/config/:subprojectId', lcaController.getProjectConfig);
router.get('/reference-data', lcaController.getReferenceData);

export default router;

