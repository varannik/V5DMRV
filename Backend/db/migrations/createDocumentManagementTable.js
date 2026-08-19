import { query } from '../../config/dbConnection.js';

export const createDocumentManagementTable = async () => {
  console.log('Creating document management table...');

  await query(`
    CREATE TABLE IF NOT EXISTS project_documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
      project_id UUID NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
      document_type TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('required_report', 'supporting_document')),
      display_name TEXT NOT NULL,
      filename TEXT NOT NULL,
      s3_key TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      file_size BIGINT,
      content_type TEXT,
      isometric_source_id TEXT,
      isometric_upload_status TEXT DEFAULT 'pending' CHECK (isometric_upload_status IN ('pending', 'uploaded', 'failed', 'not_applicable')),
      uploaded_by TEXT,
      notes TEXT,
      is_deleted BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const indexes = [
    `CREATE INDEX IF NOT EXISTS idx_project_documents_project ON project_documents(project_id)`,
    `CREATE INDEX IF NOT EXISTS idx_project_documents_tenant ON project_documents(tenant_id)`,
    `CREATE INDEX IF NOT EXISTS idx_project_documents_type ON project_documents(project_id, document_type)`,
    `CREATE INDEX IF NOT EXISTS idx_project_documents_latest ON project_documents(project_id, document_type, version DESC)`,
  ];

  for (const idx of indexes) {
    try { await query(idx); } catch (e) {
      console.warn(`Warning creating index: ${e.message}`);
    }
  }

  console.log('project_documents table ready');
};
