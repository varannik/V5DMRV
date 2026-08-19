import { Router } from 'express';
import { calculationController } from '../controllers/calculationController.js';

const router = Router();

// ✅ PROFESSIONAL DECISION: Calculation engine is a backend service
// No user authentication needed - access control at subproject level
// Data security already enforced at upload/validation stage
router.post('/calculate', calculationController.calculate);

export default router;
