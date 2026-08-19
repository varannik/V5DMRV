import apiClient from '../schema';

export interface DocumentRequirement {
  document_type: string;
  category: 'required_report' | 'supporting_document';
  label: string;
  description: string;
}

export interface RequiredDocumentsResponse {
  required_reports: DocumentRequirement[];
  supporting_documents: DocumentRequirement[];
}

export interface ProjectDocument {
  id: string;
  tenant_id: string;
  project_id: string;
  document_type: string;
  category: string;
  display_name: string;
  filename: string;
  s3_key: string;
  version: number;
  file_size: number;
  content_type: string;
  isometric_source_id: string | null;
  isometric_upload_status: 'pending' | 'uploaded' | 'failed' | 'not_applicable';
  uploaded_by: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SyncResult {
  synced: Array<{ id: string; document_type: string; isometric_source_id: string }>;
  failed: Array<{ id: string; document_type: string; error: string }>;
  skipped: Array<{ id: string; document_type: string; reason: string }>;
}

export const getRequiredDocuments = (projectId: string, methodology?: string): Promise<{ success: boolean; data: RequiredDocumentsResponse }> => {
  const params = methodology ? `?methodology=${methodology}` : '';
  return apiClient(`documents/${projectId}/required${params}`, { method: 'GET' });
};

export const getProjectDocuments = (projectId: string, tenantId: string): Promise<{ success: boolean; data: ProjectDocument[] }> => {
  return apiClient(`documents/${projectId}?tenantId=${tenantId}`, { method: 'GET' });
};

export const getDocumentVersions = (projectId: string, documentType: string, tenantId: string): Promise<{ success: boolean; data: ProjectDocument[] }> => {
  return apiClient(`documents/${projectId}/${documentType}/versions?tenantId=${tenantId}`, { method: 'GET' });
};

export const uploadDocument = (
  projectId: string,
  file: File,
  documentType: string,
  category: string,
  tenantId: string,
  uploadedBy?: string
): Promise<{ success: boolean; data: ProjectDocument }> => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('documentType', documentType);
  formData.append('category', category);
  formData.append('tenantId', tenantId);
  if (uploadedBy) formData.append('uploadedBy', uploadedBy);

  return apiClient(`documents/${projectId}/upload`, {
    method: 'POST',
    body: formData,
  });
};

export const syncDocumentsToIsometric = (
  projectId: string,
  isometricProjectId: string,
  tenantId: string
): Promise<{ success: boolean; data: SyncResult }> => {
  return apiClient(`documents/${projectId}/sync-isometric`, {
    method: 'POST',
    body: JSON.stringify({ isometricProjectId, tenantId }),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const getDocumentDownloadUrl = (documentId: string, s3Key: string): Promise<{ success: boolean; data: { url: string } }> => {
  return apiClient(`documents/download/${documentId}?s3Key=${encodeURIComponent(s3Key)}`, { method: 'GET' });
};

export const deleteDocument = (documentId: string): Promise<{ success: boolean; data: { deleted: boolean } }> => {
  return apiClient(`documents/${documentId}`, { method: 'DELETE' });
};
