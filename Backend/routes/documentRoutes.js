import express from 'express';
import multer from 'multer';
import authMiddleware from '../middleware/authMiddleware.js';
import {
  getRequiredDocuments,
  getProjectDocuments,
  getDocumentVersions,
  uploadDocument,
  syncToIsometric,
  getDownloadUrl,
  deleteDocument,
} from '../controllers/documentController.js';

const router = express.Router();
const upload = multer({ limits: { fileSize: 50 * 1024 * 1024 } });

router.get('/:projectId/required', authMiddleware, getRequiredDocuments);
router.get('/:projectId', authMiddleware, getProjectDocuments);
router.get('/:projectId/:documentType/versions', authMiddleware, getDocumentVersions);
router.post('/:projectId/upload', authMiddleware, upload.single('file'), uploadDocument);
router.post('/:projectId/sync-isometric', authMiddleware, syncToIsometric);
router.get('/download/:documentId', authMiddleware, getDownloadUrl);
router.delete('/:documentId', authMiddleware, deleteDocument);

export default router;
