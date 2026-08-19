import express from "express";
import {
    getRegistries,
    getMethodologiesByRegistry,
    getMethodology,
    verifyApiKey
} from "../controllers/registryController.js";
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.get("/:tenantId/:projectId/:subprojectId/registries", authMiddleware, getRegistries);
router.get("/:tenantId/:projectId/:subprojectId/registries/:registryName/methodologies", authMiddleware, getMethodologiesByRegistry);
router.get("/:tenantId/:projectId/:subprojectId/registries/:registryName/methodologies/:methodologyName",  authMiddleware, getMethodology);
router.get("/verify-apikey", authMiddleware, verifyApiKey);

export default router;
