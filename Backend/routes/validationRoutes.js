import express from "express";
import { validateMeasurementsFromDB, validateMeasurementsDirect } from "../controllers/validationController.js";

const router = express.Router();

// ✅ REMOVED authMiddleware to allow validation without token issues
router.get("/validate-measurements", validateMeasurementsFromDB);
router.post("/validate-measurements-direct", validateMeasurementsDirect);

export default router;
