/**
 * Compliance Routes
 * Routes for Puro/Isometric compliance features
 */

import express from 'express';
import { checkLock } from '../middleware/lockMiddleware.js';
import authMiddleware from '../middleware/authMiddleware.js';
import {
  // Reversal Events
  getReversalEvents,
  createReversalEvent,
  updateReversalEvent,
  deleteReversalEvent,
  
  // Storage Permits
  getStoragePermits,
  createStoragePermit,
  updateStoragePermit,
  deleteStoragePermit,
  
  // Biomass Sustainability
  getBiomassSustainability,
  createBiomassSustainability,
  deleteBiomassSustainability,
  
  // Radiocarbon Analysis
  getRadiocarbonAnalysis,
  createRadiocarbonAnalysis,
  deleteRadiocarbonAnalysis,
  
  // Uncertainty Assessments
  getUncertaintyAssessments,
  createUncertaintyAssessment,
  deleteUncertaintyAssessment,
  runMonteCarloSimulation,
  
  // Embodied Emissions
  getEmbodiedEmissions,
  createEmbodiedEmission,
    deleteEmbodiedEmission,
    
    // Locking
    lockSubprojectData,
    
    // Dashboard

  getComplianceDashboard
} from '../controllers/complianceController.js';

const router = express.Router();

// All compliance endpoints operate on tenant-owned subprojects and must be
// authenticated. checkLock remains per-route to gate destructive updates.
router.use(authMiddleware);

// ============================================================================
// REVERSAL EVENTS (Per Puro GSC2024 Section 4.7)
// ============================================================================
router.get('/subprojects/:subprojectId/reversals', getReversalEvents);
router.post('/subprojects/:subprojectId/reversals', createReversalEvent);
router.put('/reversals/:eventId', checkLock('reversal_events', 'eventId', 'event_id'), updateReversalEvent);
router.delete('/reversals/:eventId', checkLock('reversal_events', 'eventId', 'event_id'), deleteReversalEvent);

// ============================================================================
// STORAGE PERMITS (Per Puro GSC2024 Section 3.2)
// ============================================================================
router.get('/subprojects/:subprojectId/permits', getStoragePermits);
router.post('/subprojects/:subprojectId/permits', createStoragePermit);
router.put('/permits/:permitId', checkLock('storage_permits', 'permitId'), updateStoragePermit);
router.delete('/permits/:permitId', checkLock('storage_permits', 'permitId'), deleteStoragePermit);

// ============================================================================
// BIOMASS SUSTAINABILITY (Per Puro GSC2024 Section 3.7)
// ============================================================================
router.get('/subprojects/:subprojectId/biomass', getBiomassSustainability);
router.post('/subprojects/:subprojectId/biomass', createBiomassSustainability);
router.delete('/biomass/:recordId', checkLock('biomass_sustainability', 'recordId'), deleteBiomassSustainability);

// ============================================================================
// RADIOCARBON ANALYSIS (Per Rule 4.4.5(c))
// ============================================================================
router.get('/subprojects/:subprojectId/radiocarbon', getRadiocarbonAnalysis);
router.post('/subprojects/:subprojectId/radiocarbon', createRadiocarbonAnalysis);
router.delete('/radiocarbon/:recordId', checkLock('radiocarbon_analysis', 'recordId'), deleteRadiocarbonAnalysis);

// ============================================================================
// UNCERTAINTY ASSESSMENTS (Per Section 4.8)
// ============================================================================
router.get('/subprojects/:subprojectId/uncertainty', getUncertaintyAssessments);
router.post('/subprojects/:subprojectId/uncertainty', createUncertaintyAssessment);
router.delete('/uncertainty/:recordId', checkLock('uncertainty_assessments', 'recordId'), deleteUncertaintyAssessment);
router.post('/subprojects/:subprojectId/uncertainty/monte-carlo', runMonteCarloSimulation);

// ============================================================================
// EMBODIED EMISSIONS (Per Section 5.2.6)
// ============================================================================
router.get('/subprojects/:subprojectId/embodied', getEmbodiedEmissions);
router.post('/subprojects/:subprojectId/embodied', createEmbodiedEmission);
router.delete('/embodied/:recordId', checkLock('embodied_emissions', 'recordId'), deleteEmbodiedEmission);

// ============================================================================
// DATA LOCKING (Verification Immutable State)
// ============================================================================
router.post('/subprojects/:subprojectId/lock', lockSubprojectData);

// ============================================================================
// COMPLIANCE DASHBOARD
// ============================================================================
router.get('/subprojects/:subprojectId/compliance', getComplianceDashboard);

export default router;

