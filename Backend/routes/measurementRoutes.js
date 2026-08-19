import express from "express";
import fetchMeasurementsFlat from "../controllers/measurementController.js";
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.get("/measurements/flat",authMiddleware,fetchMeasurementsFlat);

export default router;
