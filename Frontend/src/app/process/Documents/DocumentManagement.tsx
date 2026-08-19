"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Button, Upload, Progress, Tag, Tooltip, Spin, message, Collapse, Empty } from "antd";
import {
  FileProtectOutlined,
  UploadOutlined,
  CloudSyncOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  ClockCircleFilled,
  HistoryOutlined,
  DownloadOutlined,
  DeleteOutlined,
  RightOutlined,
  SyncOutlined,
  FileTextOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { useAppContext } from "../../../context/AppContext";
import {
  getRequiredDocuments,
  getProjectDocuments,
  uploadDocument,
  syncDocumentsToIsometric,
  getDocumentDownloadUrl,
  deleteDocument as deleteDocumentAPI,
  getDocumentVersions,
  type DocumentRequirement,
  type ProjectDocument,
} from "../../services/api/documentAPI";
import styles from "./DocumentManagement.module.css";

const DocumentManagement: React.FC = () => {
  const { setCurrent } = useAppContext();
  const [messageApi, contextHolder] = message.useMessage();

  const [loading, setLoading] = useState(true);
  const [requirements, setRequirements] = useState<{
    required_reports: DocumentRequirement[];
    supporting_documents: DocumentRequirement[];
  }>({ required_reports: [], supporting_documents: [] });
  const [uploadedDocs, setUploadedDocs] = useState<ProjectDocument[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [expandedVersions, setExpandedVersions] = useState<Record<string, ProjectDocument[]>>({});
  const [loadingVersions, setLoadingVersions] = useState<string | null>(null);

  const registry = typeof window !== "undefined" ? localStorage.getItem("selectedRegistry")?.toLowerCase() : "";
  const isIsometric = registry === "isometric";
  const projectId = typeof window !== "undefined" ? localStorage.getItem("selectedProjectId") || "" : "";
  const methodology = typeof window !== "undefined" ? localStorage.getItem("selectedMethodology") || "ISO000000" : "ISO000000";

  const getTenantId = (): string => {
    if (typeof window === "undefined") return "";
    const direct = localStorage.getItem("tenantId");
    if (direct) return direct;
    try {
      const auth = JSON.parse(localStorage.getItem("auth") || "{}");
      return auth.tenantId || "";
    } catch { return ""; }
  };
  const tenantId = getTenantId();

  const loadData = useCallback(async () => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const reqRes = await getRequiredDocuments(projectId, methodology).catch((e: any) => {
        console.error("Failed to load document requirements:", e);
        return null;
      });
      const docsRes = tenantId
        ? await getProjectDocuments(projectId, tenantId).catch((e: any) => {
            console.error("Failed to load uploaded documents:", e);
            return null;
          })
        : null;
      if (reqRes?.success) {
        setRequirements(reqRes.data);
        const totalRequired = (reqRes.data.required_reports?.length || 0) + (reqRes.data.supporting_documents?.length || 0);
        localStorage.setItem("requiredDocumentCount", String(totalRequired));
      }
      if (docsRes?.success) {
        setUploadedDocs(docsRes.data || []);
        const uniqueTypes = new Set((docsRes.data || []).map((d: ProjectDocument) => d.document_type));
        localStorage.setItem("uploadedDocumentCount", String(uniqueTypes.size));
      }
      window.dispatchEvent(new Event("readinessRefresh"));
    } catch (err: any) {
      console.error("Failed to load document data:", err);
    } finally {
      setLoading(false);
    }
  }, [projectId, tenantId, methodology]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getLatestForType = (docType: string): ProjectDocument | undefined => {
    return uploadedDocs.find((d) => d.document_type === docType);
  };

  const totalRequired = requirements.required_reports.length;
  const uploadedRequired = requirements.required_reports.filter((r) => getLatestForType(r.document_type)).length;
  const progressPercent = totalRequired > 0 ? Math.round((uploadedRequired / totalRequired) * 100) : 0;

  const handleUpload = async (file: File, docType: string, category: string) => {
    if (!tenantId || !projectId) {
      messageApi.error("Project or tenant not selected");
      return;
    }
    setUploadingType(docType);
    try {
      const userName = typeof window !== "undefined" ? JSON.parse(localStorage.getItem("auth") || "{}").name || "user" : "user";
      const res = await uploadDocument(projectId, file, docType, category, tenantId, userName);
      if (res?.success) {
        messageApi.success(`${res.data.display_name} v${res.data.version} uploaded`);
        await loadData();
      } else {
        messageApi.error("Upload failed");
      }
    } catch (err: any) {
      messageApi.error(err.message || "Upload failed");
    } finally {
      setUploadingType(null);
    }
  };

  const handleSyncToIsometric = async () => {
    const isoProjectId = typeof window !== "undefined" ? localStorage.getItem("isometricProjectId") || "" : "";
    if (!isoProjectId) {
      messageApi.warning("No Isometric project linked. Please connect via the Verification step first.");
      return;
    }
    setSyncing(true);
    try {
      const res = await syncDocumentsToIsometric(projectId, isoProjectId, tenantId);
      if (res?.success) {
        const { synced, failed, skipped } = res.data;
        messageApi.success(`Synced: ${synced.length}, Skipped: ${skipped.length}, Failed: ${failed.length}`);
        await loadData();
      }
    } catch (err: any) {
      messageApi.error(err.message || "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const handleDownload = async (doc: ProjectDocument) => {
    try {
      const res = await getDocumentDownloadUrl(doc.id, doc.s3_key);
      if (res?.success && res.data.url) {
        window.open(res.data.url, "_blank");
      }
    } catch {
      messageApi.error("Could not generate download link");
    }
  };

  const handleDelete = async (docId: string) => {
    try {
      await deleteDocumentAPI(docId);
      messageApi.success("Document removed");
      await loadData();
    } catch {
      messageApi.error("Delete failed");
    }
  };

  const toggleVersionHistory = async (docType: string) => {
    if (expandedVersions[docType]) {
      const copy = { ...expandedVersions };
      delete copy[docType];
      setExpandedVersions(copy);
      return;
    }
    setLoadingVersions(docType);
    try {
      const res = await getDocumentVersions(projectId, docType, tenantId);
      if (res?.success) {
        setExpandedVersions((prev) => ({ ...prev, [docType]: res.data }));
      }
    } catch {
      messageApi.error("Could not load version history");
    } finally {
      setLoadingVersions(null);
    }
  };

  const getStatusBadge = (doc: ProjectDocument | undefined) => {
    if (!doc) return <span className={`${styles.statusBadge} ${styles.statusMissing}`}><CloseCircleFilled /> Missing</span>;
    if (doc.isometric_upload_status === "uploaded") return <span className={`${styles.statusBadge} ${styles.statusSynced}`}><CheckCircleFilled /> Synced</span>;
    return <span className={`${styles.statusBadge} ${styles.statusUploaded}`}><CheckCircleFilled /> Uploaded</span>;
  };

  const formatSize = (bytes: number) => {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch {
      return dateStr;
    }
  };

  const nextStep = isIsometric ? 7 : 8;

  const renderDocCard = (req: DocumentRequirement) => {
    const latest = getLatestForType(req.document_type);
    const isUploading = uploadingType === req.document_type;
    const versions = expandedVersions[req.document_type];
    const isLoadingVer = loadingVersions === req.document_type;

    return (
      <div key={req.document_type} className={styles.docCard}>
        <div className={styles.docCardHeader}>
          <div>
            <h4 className={styles.docName}>{req.label}</h4>
            <p className={styles.docDescription}>{req.description}</p>
          </div>
          {getStatusBadge(latest)}
        </div>

        {latest && (
          <div className={styles.versionInfo}>
            <span className={styles.versionTag}>v{latest.version}</span>
            <span className={styles.fileName}>{latest.filename}</span>
            <span>{formatSize(latest.file_size)}</span>
            <Tooltip title="Download">
              <DownloadOutlined style={{ cursor: "pointer", color: "#3b82f6" }} onClick={() => handleDownload(latest)} />
            </Tooltip>
            <Tooltip title="Delete">
              <DeleteOutlined style={{ cursor: "pointer", color: "#ef4444" }} onClick={() => handleDelete(latest.id)} />
            </Tooltip>
          </div>
        )}

        <div className={styles.uploadArea}>
          <Upload.Dragger
            accept=".pdf,.csv,.xlsx,.xls,.doc,.docx,.png,.jpg,.jpeg"
            showUploadList={false}
            beforeUpload={(file) => {
              handleUpload(file as unknown as File, req.document_type, req.category);
              return false;
            }}
            disabled={isUploading}
            style={{ borderRadius: 10, padding: "12px 16px" }}
          >
            {isUploading ? (
              <Spin size="small" />
            ) : (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <UploadOutlined style={{ color: "#f97316" }} />
                <span style={{ fontSize: 13, fontWeight: 600, color: "#64748b" }}>
                  {latest ? "Upload New Version" : "Upload Document"}
                </span>
              </div>
            )}
          </Upload.Dragger>
        </div>

        {latest && (
          <div className={styles.versionHistory}>
            <Button
              type="text"
              size="small"
              icon={<HistoryOutlined />}
              loading={isLoadingVer}
              onClick={() => toggleVersionHistory(req.document_type)}
              style={{ fontSize: 12, color: "#64748b", fontWeight: 600, padding: "4px 8px" }}
            >
              {versions ? "Hide History" : "Version History"}
            </Button>

            {versions && versions.length > 0 && (
              <div style={{ marginTop: 8 }}>
                {versions.map((v) => (
                  <div key={v.id} className={styles.versionRow}>
                    <span className={styles.versionTag}>v{v.version}</span>
                    <span style={{ flex: 1, marginLeft: 8, fontWeight: 500 }}>{v.filename}</span>
                    <span style={{ marginRight: 8 }}>{formatDate(v.created_at)}</span>
                    <span style={{ marginRight: 8 }}>{formatSize(v.file_size)}</span>
                    <Tooltip title="Download">
                      <DownloadOutlined style={{ cursor: "pointer", color: "#3b82f6", fontSize: 13 }} onClick={() => handleDownload(v)} />
                    </Tooltip>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 80 }}>
        <Spin size="large" />
        <p style={{ color: "#64748b", marginTop: 16, fontWeight: 500 }}>Loading document requirements...</p>
      </div>
    );
  }

  if (!projectId) {
    return (
      <Empty
        description="Please select a project first"
        style={{ padding: 60 }}
      />
    );
  }

  return (
    <div className={styles.container}>
      {contextHolder}

      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerTop}>
          <div className={styles.headerLeft}>
            <div className={styles.headerIcon}>
              <FileProtectOutlined style={{ fontSize: 24, color: "#fff" }} />
            </div>
            <div>
              <h2 className={styles.headerTitle}>Document Management</h2>
              <p className={styles.headerSubtitle}>
                Upload and manage registry-required documents with version tracking
              </p>
            </div>
          </div>
          <Button
            icon={<SyncOutlined />}
            onClick={loadData}
            style={{ borderRadius: 10, fontWeight: 600 }}
          >
            Refresh
          </Button>
        </div>

        <div className={styles.progressBar}>
          <div className={styles.progressLabel}>
            <span className={styles.progressText}>Required Documents Completion</span>
            <span className={styles.progressCount}>
              {uploadedRequired} of {totalRequired} uploaded
            </span>
          </div>
          <Progress
            percent={progressPercent}
            strokeColor={{ "0%": "#f97316", "100%": progressPercent === 100 ? "#10b981" : "#fb923c" }}
            trailColor="rgba(0,0,0,0.06)"
            showInfo={false}
            size={["100%", 10]}
          />
        </div>
      </div>

      {/* Required Reports */}
      {requirements.required_reports.length > 0 && (
        <>
          <div className={styles.sectionTitle}>
            <SafetyCertificateOutlined style={{ color: "#ef4444" }} />
            Required Reports
            <span className={`${styles.sectionBadge} ${styles.requiredBadge}`}>Required</span>
          </div>
          <div className={styles.docGrid}>
            {requirements.required_reports.map(renderDocCard)}
          </div>
        </>
      )}

      {/* Supporting Documents */}
      {requirements.supporting_documents.length > 0 && (
        <>
          <div className={styles.sectionTitle}>
            <FileTextOutlined style={{ color: "#3b82f6" }} />
            Supporting Documents
            <span className={`${styles.sectionBadge} ${styles.optionalBadge}`}>Optional</span>
          </div>
          <div className={styles.docGrid}>
            {requirements.supporting_documents.map(renderDocCard)}
          </div>
        </>
      )}

      {/* Sync to Isometric */}
      {isIsometric && uploadedDocs.length > 0 && (
        <div className={styles.syncSection}>
          <CloudSyncOutlined style={{ fontSize: 28, color: "#0ea5e9", marginBottom: 8 }} />
          <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 700, color: "#0c4a6e" }}>
            Sync Documents to Isometric
          </h3>
          <p style={{ margin: "0 0 16px", fontSize: 13, color: "#64748b" }}>
            Upload all pending documents as evidence sources to your Isometric Certify project.
          </p>
          <Button
            type="primary"
            icon={<CloudSyncOutlined />}
            loading={syncing}
            onClick={handleSyncToIsometric}
            style={{
              borderRadius: 10,
              fontWeight: 700,
              height: 44,
              padding: "0 32px",
              background: "linear-gradient(135deg, #0ea5e9 0%, #38bdf8 100%)",
              border: "none",
            }}
          >
            Sync All to Isometric
          </Button>
        </div>
      )}

      {/* Proceed Button */}
      <div className={styles.proceedSection}>
        <Button
          type="primary"
          size="large"
          icon={<RightOutlined />}
          onClick={() => setCurrent(nextStep)}
          style={{
            borderRadius: 12,
            padding: "0 48px",
            height: 56,
            background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
            border: "none",
            fontWeight: 700,
            fontSize: 16,
            minWidth: 300,
          }}
        >
          {isIsometric ? "Proceed to Verification" : "Proceed to Data Flow"}
        </Button>
      </div>
    </div>
  );
};

export default DocumentManagement;
