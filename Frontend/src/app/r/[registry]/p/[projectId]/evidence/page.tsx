"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Progress,
  Segmented,
  Spin,
  Table,
  Tag,
  Upload,
  message,
} from "antd";
import { UploadOutlined, CloudSyncOutlined } from "@ant-design/icons";
import {
  getProjectDocuments,
  getRequiredDocuments,
  syncDocumentsToIsometric,
  uploadDocument,
  type DocumentRequirement,
  type ProjectDocument,
} from "@/app/services/api/documentAPI";
import {
  getIsometricDatapoints,
  getIsometricSources,
} from "@/app/services/api/isometricAPI";
import { getTenantId } from "@/app/utils/localStorage";
import { useProjectWorkspace } from "@/app/shell/ProjectWorkspaceProvider";
import { registryProjectPath } from "@/app/shell/types";
import { getRegistryManifest } from "@/app/shell/registry/manifests";
import { useRouter, useSearchParams } from "next/navigation";
import { parseApiNodes } from "@/app/v3/utils/parseApi";
import styles from "@/app/projects/projects.module.css";
import ws from "@/app/shell/workspace.module.css";
import PuroEvidencePage from "@/app/shell/puro/PuroEvidencePage";
import WorkspaceGate from "@/app/shell/WorkspaceGate";

type RowStatus = "valid" | "missing";
type EvidenceView = "documents" | "library";

interface DocRow {
  requirement: DocumentRequirement;
  document?: ProjectDocument;
  status: RowStatus;
  syncStatus: "synced" | "pending" | "failed" | "not_synced" | "n/a";
  linkedDatapointCount: number;
}

export default function EvidencePage() {
  const { registry, loading: ctxLoading } = useProjectWorkspace();
  if (ctxLoading) {
    return (
      <div className={ws.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }
  if (registry === "puro") {
    return (
      <WorkspaceGate>
        {({ registryProjectId }) => <PuroEvidencePage facilityId={registryProjectId} />}
      </WorkspaceGate>
    );
  }
  return (
    <Suspense
      fallback={
        <div className={ws.loadingWrap}>
          <Spin size="large" />
        </div>
      }
    >
      <IsometricEvidencePage />
    </Suspense>
  );
}

function syncChip(doc?: ProjectDocument): DocRow["syncStatus"] {
  if (!doc) return "n/a";
  if (doc.isometric_source_id && doc.isometric_upload_status === "uploaded") return "synced";
  if (doc.isometric_upload_status === "failed") return "failed";
  if (doc.isometric_source_id || doc.isometric_upload_status === "pending") return "pending";
  return "not_synced";
}

function IsometricEvidencePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    localProjectId,
    registryProjectId,
    registry,
    isometricProjectId,
    projectName,
    loading: ctxLoading,
  } = useProjectWorkspace();
  const manifest = getRegistryManifest("isometric");
  const viewParam = searchParams.get("view");
  const [view, setView] = useState<EvidenceView>(
    viewParam === "library" ? "library" : "documents",
  );
  const [rows, setRows] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [librarySources, setLibrarySources] = useState<
    Array<{ id: string; name: string; linkedCount: number }>
  >([]);
  const [libraryDatapoints, setLibraryDatapoints] = useState<
    Array<{ id: string; name: string; value: string; sourceCount: number }>
  >([]);
  const [messageApi, contextHolder] = message.useMessage();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tenantId = getTenantId() || "";
      const [required, docs, sourcesRes, datapointsRes] = await Promise.all([
        getRequiredDocuments(localProjectId),
        getProjectDocuments(localProjectId, tenantId),
        isometricProjectId
          ? getIsometricSources({ project_id: isometricProjectId }).catch(() => null)
          : Promise.resolve(null),
        isometricProjectId
          ? getIsometricDatapoints({ project_id: isometricProjectId }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const sourceNodes = parseApiNodes<Record<string, unknown>>(sourcesRes);
      const datapointNodes = parseApiNodes<Record<string, unknown>>(datapointsRes);

      const linkedCountBySource = new Map<string, number>();
      for (const dp of datapointNodes) {
        const ids = Array.isArray(dp.source_ids) ? dp.source_ids.map(String) : [];
        for (const sid of ids) {
          linkedCountBySource.set(sid, (linkedCountBySource.get(sid) || 0) + 1);
        }
      }

      setLibrarySources(
        sourceNodes.map((n) => ({
          id: String(n.id || ""),
          name: String(n.display_name || n.original_filename || n.filename || n.id || ""),
          linkedCount: linkedCountBySource.get(String(n.id || "")) || 0,
        })).filter((s) => s.id),
      );

      setLibraryDatapoints(
        datapointNodes.map((n) => {
          const q =
            n.quantity && typeof n.quantity === "object"
              ? (n.quantity as Record<string, unknown>)
              : null;
          const mag = q?.magnitude ?? n.value ?? n.magnitude;
          const unit = q?.unit || n.unit || "";
          const sourceIds = Array.isArray(n.source_ids) ? n.source_ids : [];
          return {
            id: String(n.id || ""),
            name: String(n.display_name || n.name || n.id || ""),
            value: mag != null ? `${mag} ${unit}`.trim() : "—",
            sourceCount: sourceIds.length,
          };
        }).filter((d) => d.id),
      );

      const requirements = [
        ...(required?.data?.required_reports || []),
        ...(required?.data?.supporting_documents || []),
      ];
      const byType = new Map<string, ProjectDocument>();
      for (const d of docs?.data || []) {
        byType.set(d.document_type, d);
      }
      setRows(
        requirements.map((requirement) => {
          const document = byType.get(requirement.document_type);
          const sourceId = document?.isometric_source_id || null;
          return {
            requirement,
            document,
            status: document ? "valid" : "missing",
            syncStatus: syncChip(document),
            linkedDatapointCount: sourceId
              ? linkedCountBySource.get(sourceId) || 0
              : 0,
          };
        }),
      );
    } catch (err) {
      console.error(err);
      messageApi.error("Could not load evidence checklist");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId, localProjectId, messageApi]);

  useEffect(() => {
    if (!ctxLoading) load();
  }, [ctxLoading, load]);

  useEffect(() => {
    setView(viewParam === "library" ? "library" : "documents");
  }, [viewParam]);

  const missing = useMemo(() => rows.filter((r) => r.status === "missing").length, [rows]);
  const notSynced = useMemo(
    () => rows.filter((r) => r.document && r.syncStatus !== "synced").length,
    [rows],
  );
  const unusedSynced = useMemo(
    () => rows.filter((r) => r.syncStatus === "synced" && r.linkedDatapointCount === 0).length,
    [rows],
  );
  const readiness = rows.length === 0 ? 100 : Math.round(((rows.length - missing) / rows.length) * 100);

  const handleUpload = async (file: File, requirement: DocumentRequirement) => {
    setUploadingType(requirement.document_type);
    try {
      const tenantId = getTenantId() || "";
      await uploadDocument(
        localProjectId,
        file,
        requirement.document_type,
        requirement.category,
        tenantId,
      );
      messageApi.success(`Uploaded ${requirement.label}`);
      await load();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingType(null);
    }
    return false;
  };

  const handleSync = async () => {
    if (!isometricProjectId) {
      messageApi.warning("Map an Isometric project before syncing documents");
      router.push("/settings/registries");
      return;
    }
    setSyncing(true);
    try {
      const tenantId = getTenantId() || "";
      const res = await syncDocumentsToIsometric(
        localProjectId,
        isometricProjectId,
        tenantId,
      );
      const synced = res?.data?.synced?.length || 0;
      const failed = res?.data?.failed?.length || 0;
      if (failed > 0) messageApi.warning(`Synced ${synced}, failed ${failed}`);
      else messageApi.success(`Synced ${synced} document(s) to Isometric`);
      await load();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const setEvidenceView = (next: EvidenceView) => {
    setView(next);
    const base = registryProjectPath(registry, registryProjectId, "evidence");
    router.replace(next === "library" ? `${base}?view=library` : base);
  };

  if (ctxLoading || loading) {
    return (
      <div className={ws.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {contextHolder}
      <div className={styles.heroRow}>
        <div className={styles.hero}>
          <h1 className={styles.heroTitle}>Evidence & Documents</h1>
          <p className={styles.heroSub}>
            {projectName} · Required evidence for protocol readiness before submission.
          </p>
        </div>
        {manifest.supports.documentSync ? (
          <Button
            icon={<CloudSyncOutlined />}
            loading={syncing}
            onClick={handleSync}
            disabled={!isometricProjectId}
          >
            Sync to Isometric
          </Button>
        ) : null}
      </div>

      <Segmented
        style={{ marginBottom: 16 }}
        value={view}
        onChange={(v) => setEvidenceView(v as EvidenceView)}
        options={[
          { label: "Documents", value: "documents" },
          { label: "Library", value: "library" },
        ]}
      />

      {view === "library" ? (
        <div>
          <h3 style={{ marginBottom: 8 }}>Sources</h3>
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            style={{ marginBottom: 24 }}
            dataSource={librarySources}
            locale={{ emptyText: "No Certify sources yet — sync documents first." }}
            columns={[
              { title: "ID", dataIndex: "id", render: (id) => <code>{id}</code> },
              { title: "Name", dataIndex: "name" },
              {
                title: "Linked datapoints",
                dataIndex: "linkedCount",
                render: (n: number) =>
                  n > 0 ? n : <Tag color="warning">Unused</Tag>,
              },
            ]}
          />
          <h3 style={{ marginBottom: 8 }}>Datapoints</h3>
          <Table
            size="small"
            rowKey="id"
            pagination={{ pageSize: 20 }}
            dataSource={libraryDatapoints}
            locale={{ emptyText: "No datapoints for this project yet." }}
            columns={[
              { title: "ID", dataIndex: "id", render: (id) => <code>{id}</code> },
              { title: "Name", dataIndex: "name" },
              { title: "Value", dataIndex: "value" },
              {
                title: "Sources",
                dataIndex: "sourceCount",
                render: (n: number) =>
                  n > 0 ? n : <Tag color="warning">None</Tag>,
              },
            ]}
          />
          <Button
            type="link"
            style={{ paddingLeft: 0, marginTop: 8 }}
            onClick={() =>
              router.push(registryProjectPath(registry, registryProjectId, "monitoring"))
            }
          >
            Attach sources when adding inputs in Monitoring →
          </Button>
        </div>
      ) : (
        <>
          <div className={styles.kpi} style={{ marginBottom: 20, maxWidth: 320 }}>
            <div className={styles.kpiLabel}>Readiness</div>
            <div className={styles.kpiValue} style={{ fontSize: 22 }}>
              {rows.length - missing}/{rows.length || 0}
            </div>
            <Progress percent={readiness} showInfo={false} strokeColor="#f97316" />
          </div>

          {missing > 0 && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message={`Submit soft-blocked: ${missing} required document${missing === 1 ? "" : "s"} missing`}
              action={
                <Button
                  size="small"
                  onClick={() =>
                    router.push(
                      registryProjectPath(registry, registryProjectId, "submissions"),
                    )
                  }
                >
                  View submissions
                </Button>
              }
            />
          )}

          {notSynced > 0 && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message={`${notSynced} uploaded document${notSynced === 1 ? "" : "s"} not synced to Certify sources yet.`}
              action={
                manifest.supports.documentSync ? (
                  <Button size="small" loading={syncing} onClick={handleSync}>
                    Sync now
                  </Button>
                ) : undefined
              }
            />
          )}

          {unusedSynced > 0 && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message={`${unusedSynced} synced source${unusedSynced === 1 ? "" : "s"} not linked to any datapoint.`}
              action={
                <Button
                  size="small"
                  onClick={() =>
                    router.push(
                      registryProjectPath(registry, registryProjectId, "monitoring"),
                    )
                  }
                >
                  Open Monitoring
                </Button>
              }
            />
          )}

          <div className={styles.attentionList}>
            {rows.length === 0 ? (
              <div className={styles.empty}>No required documents configured for this project.</div>
            ) : (
              rows.map((row) => (
                <div
                  key={row.requirement.document_type}
                  className={styles.attentionItem}
                  style={{ cursor: "default" }}
                >
                  <Tag color={row.status === "valid" ? "success" : "warning"}>
                    {row.status === "valid" ? "Valid" : "Missing"}
                  </Tag>
                  {row.document ? (
                    <Tag
                      color={
                        row.syncStatus === "synced"
                          ? "blue"
                          : row.syncStatus === "failed"
                            ? "error"
                            : "default"
                      }
                    >
                      {row.syncStatus === "synced"
                        ? "Synced"
                        : row.syncStatus === "failed"
                          ? "Sync failed"
                          : row.syncStatus === "pending"
                            ? "Sync pending"
                            : "Not synced"}
                    </Tag>
                  ) : null}
                  {row.syncStatus === "synced" ? (
                    <Tag color={row.linkedDatapointCount > 0 ? "success" : "warning"}>
                      {row.linkedDatapointCount > 0
                        ? `${row.linkedDatapointCount} datapoint${row.linkedDatapointCount === 1 ? "" : "s"}`
                        : "Unused"}
                    </Tag>
                  ) : null}
                  <div className={styles.attentionBody}>
                    <div className={styles.attentionName}>{row.requirement.label}</div>
                    <div className={styles.attentionMeta}>
                      {row.requirement.description || row.requirement.document_type}
                      {row.document ? ` · ${row.document.filename}` : ""}
                      {row.document?.isometric_source_id
                        ? ` · ${row.document.isometric_source_id}`
                        : ""}
                    </div>
                  </div>
                  <Upload
                    showUploadList={false}
                    beforeUpload={(file) => {
                      void handleUpload(file, row.requirement);
                      return false;
                    }}
                  >
                    <Button
                      size="small"
                      icon={<UploadOutlined />}
                      loading={uploadingType === row.requirement.document_type}
                    >
                      {row.status === "valid" ? "Replace" : "Upload"}
                    </Button>
                  </Upload>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
