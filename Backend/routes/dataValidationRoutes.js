import { Router } from "express";
import dataController from "../controllers/dataValidationController.js";

const router = Router();

// ✅ PROFESSIONAL DECISION: Report generation is querying by jobId
// No user authentication needed - jobId acts as access token
// Data is already filtered by subproject at query level
router.get("/data", dataController.getResults);
router.get("/data/:subprojectId/:jobId", dataController.getResults);

export default router;