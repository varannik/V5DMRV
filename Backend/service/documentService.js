import { query } from '../config/dbConnection.js';
import s3Client, { BUCKET_NAME } from '../config/s3Config.js';
import { loadMethodologySchema } from './methodologyLoader.js';
import isometricClient from './isometricApiClient.js';
import logger from '../logger.js';

const DOCUMENT_TYPE_LABELS = {
  project_design_document: { label: 'Project Design Document', description: 'Core project methodology and design documentation' },
  monitoring_report: { label: 'Monitoring Report', description: 'Periodic monitoring data and observations' },
  verification_report: { label: 'Verification Report', description: 'Third-party verification findings' },
  mineralization_characterization: { label: 'Mineralization Characterization', description: 'Rock/mineral analysis reports' },
  emissions_inventory: { label: 'Emissions Inventory', description: 'Complete GHG emissions accounting' },
  baseline_scenario_assessment: { label: 'Baseline Scenario Assessment', description: 'Pre-project baseline documentation' },
  leakage_assessment_plan: { label: 'Leakage Assessment Plan', description: 'Assessment of potential carbon leakage' },
  permit_documentation: { label: 'Permit Documentation', description: 'Regulatory permits and approvals' },
  instrument_calibration_certificates: { label: 'Calibration Certificates', description: 'Sensor and instrument calibration records' },
  site_description_document: { label: 'Site Description', description: 'Physical site details and maps' },
  geological_assessment: { label: 'Geological Assessment', description: 'Subsurface characterization reports' },
  mineralization_verification_report: { label: 'Mineralization Verification', description: 'Independent mineralization confirmation' },
  biomass_sustainability_documentation: { label: 'Biomass Sustainability', description: 'Sustainable sourcing documentation' },
};

class DocumentService {

  getDocumentMeta(docType) {
    return DOCUMENT_TYPE_LABELS[docType] || { label: docType.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), description: '' };
  }

  async getRequiredDocuments(methodologyCode) {
    let requiredReports = [];
    let supportingDocuments = [];

    try {
      const schema = await loadMethodologySchema(methodologyCode);
      if (schema?.reporting_requirements?.documentation) {
        const doc = schema.reporting_requirements.documentation;
        requiredReports = doc.required_reports || [];
        supportingDocuments = doc.supporting_documents || [];
      }
    } catch (err) {
      logger.warn('Could not load methodology schema for document requirements', { methodologyCode, error: err.message });
    }

    if (requiredReports.length === 0 && supportingDocuments.length === 0) {
      const allKeys = Object.keys(DOCUMENT_TYPE_LABELS);
      requiredReports = allKeys.slice(0, 7);
      supportingDocuments = allKeys.slice(7);
    }

    return {
      required_reports: requiredReports.map(dt => ({
        document_type: dt,
        category: 'required_report',
        ...this.getDocumentMeta(dt),
      })),
      supporting_documents: supportingDocuments.map(dt => ({
        document_type: dt,
        category: 'supporting_document',
        ...this.getDocumentMeta(dt),
      })),
    };
  }

  async getProjectDocuments(tenantId, projectId) {
    const result = await query(
      `SELECT * FROM project_documents
       WHERE tenant_id = $1 AND project_id = $2 AND is_deleted = FALSE
       ORDER BY document_type, version DESC`,
      [tenantId, projectId]
    );
    return result.rows;
  }

  async getLatestDocuments(tenantId, projectId) {
    const result = await query(
      `SELECT DISTINCT ON (document_type) *
       FROM project_documents
       WHERE tenant_id = $1 AND project_id = $2 AND is_deleted = FALSE
       ORDER BY document_type, version DESC`,
      [tenantId, projectId]
    );
    return result.rows;
  }

  async getDocumentVersions(tenantId, projectId, documentType) {
    const result = await query(
      `SELECT * FROM project_documents
       WHERE tenant_id = $1 AND project_id = $2 AND document_type = $3 AND is_deleted = FALSE
       ORDER BY version DESC`,
      [tenantId, projectId, documentType]
    );
    return result.rows;
  }

  async uploadDocument(tenantId, projectId, documentType, category, file, uploadedBy) {
    const versionResult = await query(
      `SELECT COALESCE(MAX(version), 0) as max_version FROM project_documents
       WHERE project_id = $1 AND document_type = $2 AND is_deleted = FALSE`,
      [projectId, documentType]
    );
    const nextVersion = versionResult.rows[0].max_version + 1;

    const timestamp = Date.now();
    const s3Key = `documents/${tenantId}/${projectId}/${documentType}/v${nextVersion}_${timestamp}_${file.originalname}`;

    await s3Client.upload({
      Bucket: BUCKET_NAME,
      Key: s3Key,
      Body: file.buffer,
      ContentType: file.mimetype,
    }).promise();

    const meta = this.getDocumentMeta(documentType);

    const insertResult = await query(
      `INSERT INTO project_documents
       (tenant_id, project_id, document_type, category, display_name, filename, s3_key, version, file_size, content_type, uploaded_by, isometric_upload_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending')
       RETURNING *`,
      [tenantId, projectId, documentType, category, meta.label, file.originalname, s3Key, nextVersion, file.size, file.mimetype, uploadedBy]
    );

    logger.info('Document uploaded', { projectId, documentType, version: nextVersion, s3Key });
    return insertResult.rows[0];
  }

  async getDocumentBuffer(s3Key) {
    const obj = await s3Client.getObject({ Bucket: BUCKET_NAME, Key: s3Key }).promise();
    return obj.Body;
  }

  async getDownloadUrl(s3Key) {
    return s3Client.getSignedUrl('getObject', {
      Bucket: BUCKET_NAME,
      Key: s3Key,
      Expires: 3600,
    });
  }

  async syncDocumentToIsometric(documentId, isometricProjectId) {
    const docResult = await query('SELECT * FROM project_documents WHERE id = $1', [documentId]);
    if (docResult.rows.length === 0) throw new Error('Document not found');
    const doc = docResult.rows[0];

    if (doc.isometric_source_id && doc.isometric_upload_status === 'uploaded') {
      return { already_synced: true, isometric_source_id: doc.isometric_source_id };
    }

    try {
      const isoSource = await isometricClient.createSource({
        kind: doc.document_type,
        filename: doc.filename,
        content_type: doc.content_type,
      });

      const sourceId = isoSource.id;

      await query(
        `UPDATE project_documents SET isometric_source_id = $1, updated_at = NOW() WHERE id = $2`,
        [sourceId, documentId]
      );

      const uploadInfo = await isometricClient.getSignedUploadUrl(sourceId);
      const presignedUrl = uploadInfo.url || uploadInfo.upload_url;

      if (presignedUrl) {
        const fileBuffer = await this.getDocumentBuffer(doc.s3_key);
        await isometricClient._uploadToPresignedUrl(presignedUrl, fileBuffer, doc.content_type);

        await query(
          `UPDATE project_documents SET isometric_upload_status = 'uploaded', updated_at = NOW() WHERE id = $1`,
          [documentId]
        );

        logger.info('Document synced to Isometric', { documentId, sourceId });
        return { synced: true, isometric_source_id: sourceId };
      } else {
        throw new Error('No presigned URL returned from Isometric');
      }
    } catch (err) {
      await query(
        `UPDATE project_documents SET isometric_upload_status = 'failed', updated_at = NOW() WHERE id = $1`,
        [documentId]
      );
      logger.error('Failed to sync document to Isometric', { documentId, error: err.message });
      throw err;
    }
  }

  async syncAllDocumentsToIsometric(tenantId, projectId, isometricProjectId) {
    const latestDocs = await this.getLatestDocuments(tenantId, projectId);
    const results = { synced: [], failed: [], skipped: [] };

    for (const doc of latestDocs) {
      if (doc.isometric_upload_status === 'uploaded') {
        results.skipped.push({ id: doc.id, document_type: doc.document_type, reason: 'already_synced' });
        continue;
      }
      try {
        const syncResult = await this.syncDocumentToIsometric(doc.id, isometricProjectId);
        results.synced.push({ id: doc.id, document_type: doc.document_type, ...syncResult });
      } catch (err) {
        results.failed.push({ id: doc.id, document_type: doc.document_type, error: err.message });
      }
    }

    return results;
  }

  async deleteDocument(documentId) {
    await query(
      `UPDATE project_documents SET is_deleted = TRUE, updated_at = NOW() WHERE id = $1`,
      [documentId]
    );
    logger.info('Document soft-deleted', { documentId });
    return { deleted: true };
  }
}

export default new DocumentService();
