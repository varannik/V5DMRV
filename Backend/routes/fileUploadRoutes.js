import express from "express";
import * as fileUploadController from "../controllers/fileUploadController.js";

const router = express.Router();

/**
 * File Upload Routes
 * Separate API endpoints for file upload measurements
 */

// Save bulk measurements
router.post("/measurements", fileUploadController.saveFileUploadMeasurements);

// Get all measurements for a subproject
router.get("/measurements/:subprojectId", fileUploadController.getFileUploadMeasurements);

// Delete all measurements for a subproject
router.delete("/measurements/:subprojectId", fileUploadController.deleteFileUploadMeasurements);

// Update a single measurement
router.patch("/measurements/:uploadId", fileUploadController.updateFileUploadMeasurement);

// Validate measurements for a subproject (NO AUTH - using subproject_id for security)
router.get("/validate/:subprojectId", fileUploadController.validateFileUploadMeasurements);

export default router;


