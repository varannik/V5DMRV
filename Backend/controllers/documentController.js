import documentService from '../service/documentService.js';
import logger from '../logger.js';

export const getRequiredDocuments = async (req, res) => {
  try {
    const { projectId } = req.params;
    const methodologyCode = req.query.methodology || 'ISO000000';
    logger.info(`getRequiredDocuments called: projectId=${projectId}, methodology=${methodologyCode}`);
    const docs = await documentService.getRequiredDocuments(methodologyCode);
    logger.info(`getRequiredDocuments result: required=${docs.required_reports.length}, supporting=${docs.supporting_documents.length}`);
    res.json({ success: true, data: docs });
  } catch (error) {
    logger.error('getRequiredDocuments error', { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getProjectDocuments = async (req, res) => {
  try {
    const { projectId } = req.params;
    const tenantId = req.query.tenantId || req.headers['x-tenant-id'];
    if (!tenantId) return res.status(400).json({ success: false, message: 'tenantId is required' });

    const docs = await documentService.getProjectDocuments(tenantId, projectId);
    res.json({ success: true, data: docs });
  } catch (error) {
    logger.error('getProjectDocuments error', { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getDocumentVersions = async (req, res) => {
  try {
    const { projectId, documentType } = req.params;
    const tenantId = req.query.tenantId || req.headers['x-tenant-id'];
    if (!tenantId) return res.status(400).json({ success: false, message: 'tenantId is required' });

    const versions = await documentService.getDocumentVersions(tenantId, projectId, documentType);
    res.json({ success: true, data: versions });
  } catch (error) {
    logger.error('getDocumentVersions error', { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const uploadDocument = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { documentType, category, uploadedBy } = req.body;
    const tenantId = req.body.tenantId || req.headers['x-tenant-id'];

    if (!tenantId || !documentType || !category) {
      return res.status(400).json({ success: false, message: 'tenantId, documentType, and category are required' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file provided' });
    }

    const doc = await documentService.uploadDocument(tenantId, projectId, documentType, category, req.file, uploadedBy || 'system');
    res.json({ success: true, data: doc });
  } catch (error) {
    logger.error('uploadDocument error', { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const syncToIsometric = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { isometricProjectId } = req.body;
    const tenantId = req.body.tenantId || req.headers['x-tenant-id'];

    if (!tenantId || !isometricProjectId) {
      return res.status(400).json({ success: false, message: 'tenantId and isometricProjectId are required' });
    }

    const results = await documentService.syncAllDocumentsToIsometric(tenantId, projectId, isometricProjectId);
    res.json({ success: true, data: results });
  } catch (error) {
    logger.error('syncToIsometric error', { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getDownloadUrl = async (req, res) => {
  try {
    const { documentId } = req.params;
    const result = await documentService.getDownloadUrl(req.query.s3Key);
    res.json({ success: true, data: { url: result } });
  } catch (error) {
    logger.error('getDownloadUrl error', { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteDocument = async (req, res) => {
  try {
    const { documentId } = req.params;
    const result = await documentService.deleteDocument(documentId);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error('deleteDocument error', { error: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
};
