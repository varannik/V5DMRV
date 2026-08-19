/**
 * Intelligent Parameter Routes
 * Routes for intelligent dynamic calculation and prediction
 */

import express from 'express';
import { 
  generateIntelligentParameters, 
  saveIntelligentParameters, 
  getIntelligentParameters 
} from '../controllers/intelligentParameterController.js';

const router = express.Router();

// Generate intelligent parameters (dynamic + predicted)
router.post('/intelligent-parameters/generate', generateIntelligentParameters);

// Save intelligent parameters to database
router.post('/intelligent-parameters/save', saveIntelligentParameters);

// Get saved intelligent parameters for a subproject
router.get('/intelligent-parameters/:subprojectId', getIntelligentParameters);

export default router;

