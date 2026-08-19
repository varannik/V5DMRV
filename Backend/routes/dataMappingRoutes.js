import express from 'express';
import dataMappingController from '../controllers/dataMappingController.js';

const router = express.Router();

router.post('/save', dataMappingController.saveMapping);
router.get('/:subprojectId', dataMappingController.getMapping);

export default router;
