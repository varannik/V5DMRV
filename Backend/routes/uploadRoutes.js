import express from 'express';
import multer from 'multer';
import { handleCSVUpload, handleJSONUpload, deleteMeasurements, deleteParameter } from '../controllers/uploadController.js';
import { generateManualInputTemplate} from '../controllers/uploadController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();
const upload = multer(); 

router.post('/measurements/upload-csv', authMiddleware, upload.single('file'), handleCSVUpload);

router.post('/measurements/upload-json',  authMiddleware,  handleJSONUpload);

router.get("/manual-input/:tenantId/:methodologyCode/:subProjectId",  authMiddleware, generateManualInputTemplate);

// Delete all measurements for a subproject (to regenerate with corrected values).
// Destructive operation — always require a valid auth token.
router.delete("/measurements/:subprojectId", authMiddleware, deleteMeasurements);

// Delete a specific parameter from a subproject (when LCA entry is deleted).
router.delete(
  "/measurements/:subprojectId/parameter/:parameter",
  authMiddleware,
  deleteParameter,
);

export default router;