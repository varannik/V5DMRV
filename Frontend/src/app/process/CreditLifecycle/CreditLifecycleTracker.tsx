"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Card, Typography, Timeline, Tag, Spin, Empty, Row, Col, Button, Space, Alert,
} from "antd";
import {
  CloudUploadOutlined, ExperimentOutlined, CheckCircleOutlined, SafetyCertificateOutlined,
  AuditOutlined, TrophyOutlined, SyncOutlined, NodeIndexOutlined,
  DatabaseOutlined, FileTextOutlined, ThunderboltOutlined, FlagOutlined,
} from "@ant-design/icons";
import {
  getLifecycleTimeline,
  listMirroredIssuances,
  listMirroredBatches,
  getSandboxStatus,
  type SandboxStatus,
} from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface LifecycleEvent {
  key: string;
  stage: string;
  icon: React.ReactNode;
  color: string;
  title: string;
  description: string;
  timestamp: string;
  entityId?: string;
  status: "complete" | "active" | "pending";
  source?: "db" | "local";
}

// Map event_type -> visual representation.
const EVENT_META: Record<string, { icon: React.ReactNode; color: string; stage: string; title: (p: any) => string }> = {
  "project.created": { icon: <FlagOutlined />, color: "#3b82f6", stage: "Project Created", title: () => "Project registered on MinRV" },
  "data.ingested":   { icon: <CloudUploadOutlined />, color: "#10b981", stage: "Data Ingestion", title: (p) => `Ingested ${p?.record_count || "monitoring"} records` },
  "lca.completed":   { icon: <ExperimentOutlined />, color: "#10b981", stage: "Carbon Accounting", title: () => "LCA calculation completed" },
  "dqa.passed":      { icon: <AuditOutlined />, color: "#10b981", stage: "Data Quality", title: () => "Data quality checks passed" },
  "sandbox.marked":  { icon: <ThunderboltOutlined />, color: "#f59e0b", stage: "Sandbox", title: () => "Project flagged as sandbox" },
  "sandbox.advance": { icon: <SyncOutlined />, color: "#f59e0b", stage: "Sandbox Advance", title: (p) => `Advanced to ${p?.stage_to || "next stage"}` },
  "stage.advance":   { icon: <SyncOutlined />, color: "#8b5cf6", stage: "Lifecycle", title: (p) => `${p?.stage_from || "?"} → ${p?.stage_to || "?"}` },
  "vvb.self_attested": { icon: <SafetyCertificateOutlined />, color: "#f59e0b", stage: "Verification", title: () => "Self-attested (Sandbox)" },
  "vvb.external":    { icon: <SafetyCertificateOutlined />, color: "#10b981", stage: "Verification", title: (p) => `VVB assigned${p?.vvb_name ? ` — ${p.vvb_name}` : ""}` },
  "ghg.submitted":   { icon: <DatabaseOutlined />, color: "#10b981", stage: "Submission", title: () => "GHG statement submitted to Certify" },
  "credits.issued":  { icon: <TrophyOutlined />, color: "#10b981", stage: "Credit Issuance", title: (p) => `Credits issued: ${p?.tonnes ?? "?"} t` },
};

const formatLocalFallback = (): LifecycleEvent[] => {
  const now = new Date().toISOString();
  const lifecycle: LifecycleEvent[] = [];
  const fetchedData = localStorage.getItem("fetchedData") === "true";
  const recordCount = localStorage.getItem("fetchedRecordCount") || "0";
  lifecycle.push({
    key: "ingestion", stage: "Data Ingestion",
    icon: <CloudUploadOutlined />, color: fetchedData ? "#10b981" : "#94a3b8",
    title: "Monitoring Data Ingested",
    description: fetchedData ? `${recordCount} records loaded from facility monitoring sensors` : "Pending — upload monitoring data",
    timestamp: fetchedData ? now : "",
    status: fetchedData ? "complete" : "pending",
    source: "local",
  });
  const lcaRaw = localStorage.getItem("liveIntelligentParams");
  const lcaParams = lcaRaw ? (() => { try { return JSON.parse(lcaRaw); } catch { return { rows: [] }; } })() : { rows: [] };
  const hasLCA = (lcaParams.rows || []).some((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION");
  lifecycle.push({
    key: "lca", stage: "Carbon Accounting",
    icon: <ExperimentOutlined />, color: hasLCA ? "#10b981" : "#94a3b8",
    title: "Lifecycle Assessment Completed",
    description: hasLCA ? `${(lcaParams.rows || []).filter((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION").length} LCA parameter(s) calculated` : "Pending — complete Carbon Accounting step",
    timestamp: hasLCA ? lcaParams.updatedAt || now : "",
    status: hasLCA ? "complete" : "pending",
    source: "local",
  });
  const diagRaw = localStorage.getItem("diagnostic_results");
  const diag = diagRaw ? (() => { try { return JSON.parse(diagRaw); } catch { return null; } })() : null;
  lifecycle.push({
    key: "dqr", stage: "Data Quality Review",
    icon: <AuditOutlined />, color: diag?.isEligible ? "#10b981" : diag ? "#f59e0b" : "#94a3b8",
    title: "Data Quality Validated",
    description: diag ? `Net CO2 removal: ${(diag.net_co2_removal || 0).toFixed(4)} tCO2 — ${diag.isEligible ? "Eligible" : "Ineligible"}` : "Pending — complete Data Quality Review",
    timestamp: diag?.timestamp || "",
    status: diag ? "complete" : "pending",
    source: "local",
  });
  return lifecycle;
};

const CreditLifecycleTracker: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<LifecycleEvent[]>([]);
  const [issuances, setIssuances] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [sandbox, setSandbox] = useState<SandboxStatus | null>(null);
  const [projectName, setProjectName] = useState("");
  const [usingFallback, setUsingFallback] = useState(false);

  const loadLifecycle = useCallback(async () => {
    setLoading(true);
    setUsingFallback(false);
    try {
      const pname = localStorage.getItem("isometricProjectName")
        || localStorage.getItem("selectedProjectName")
        || "Current Project";
      setProjectName(pname);
      const projectId = localStorage.getItem("selectedProjectId");

      if (!projectId) {
        // No project selected — show localStorage-only view.
        setEvents(formatLocalFallback());
        setUsingFallback(true);
        return;
      }

      const [tl, iss, bch, sbx] = await Promise.allSettled([
        getLifecycleTimeline(projectId, 200),
        listMirroredIssuances(projectId),
        listMirroredBatches(projectId),
        getSandboxStatus(projectId),
      ]);

      const dbEvents = tl.status === "fulfilled" ? (tl.value?.events || []) : [];
      const dbIssuances = iss.status === "fulfilled" ? (iss.value?.issuances || []) : [];
      const dbBatches = bch.status === "fulfilled" ? (bch.value?.batches || []) : [];
      const sandboxVal = sbx.status === "fulfilled" ? sbx.value : null;

      setIssuances(dbIssuances);
      setBatches(dbBatches);
      setSandbox(sandboxVal);

      const mapped: LifecycleEvent[] = dbEvents.map((ev: any) => {
        const meta = EVENT_META[ev.event_type] || {
          icon: <CheckCircleOutlined />, color: "#64748b",
          stage: String(ev.event_type || "Event").replace(/[._]/g, " "),
          title: () => ev.event_type || "Event",
        };
        const p = ev.payload || {};
        return {
          key: String(ev.id || `${ev.event_type}_${ev.created_at}`),
          stage: meta.stage,
          icon: meta.icon,
          color: meta.color,
          title: meta.title(p),
          description: p.note || p.message || ev.actor ? (`by ${ev.actor || "system"}`) : "",
          timestamp: ev.created_at || "",
          entityId: p.isometric_source_id || p.removal_id || p.statement_id || p.ghs_id || undefined,
          status: "complete",
          source: "db",
        };
      });

      if (mapped.length > 0) {
        // Append a synthetic Credit Issuance event when the mirror shows credits
        if (dbIssuances.length > 0) {
          const totalTonnes = dbIssuances.reduce((s, x) => s + (Number(x.tonnes) || 0), 0);
          mapped.push({
            key: "credits_mirror",
            stage: "Credit Issuance",
            icon: <TrophyOutlined />,
            color: "#10b981",
            title: `${totalTonnes.toLocaleString()} t of credits issued`,
            description: `${dbIssuances.length} issuance(s) mirrored from Certify`,
            timestamp: dbIssuances[0]?.issued_at || new Date().toISOString(),
            entityId: dbIssuances[0]?.certify_issuance_id,
            status: "complete",
            source: "db",
          });
        } else {
          mapped.push({
            key: "credits_pending",
            stage: "Credit Issuance",
            icon: <TrophyOutlined />,
            color: "#94a3b8",
            title: "CORCs Issued",
            description: sandboxVal?.isSandbox
              ? "Pending — Isometric sandbox will issue credits once verification completes on their side"
              : "Carbon removal credits will be issued after successful verification",
            timestamp: "",
            status: "pending",
            source: "db",
          });
        }
        setEvents(mapped);
      } else {
        // DB returned no events (new project) — fall back to localStorage view.
        setEvents(formatLocalFallback());
        setUsingFallback(true);
      }
    } catch (err) {
      console.error("Credit lifecycle load error:", err);
      setEvents(formatLocalFallback());
      setUsingFallback(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadLifecycle(); }, [loadLifecycle]);

  const completedStages = events.filter(e => e.status === "complete").length;
  const totalStages = events.length;

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><Spin size="large" /><Paragraph style={{ marginTop: 16 }}>Loading credit lifecycle...</Paragraph></div>;
  }

  const totalCredits = issuances.reduce((s, x) => s + (Number(x.tonnes) || 0), 0);
  const totalBatchCredits = batches.reduce((s, x) => s + (Number(x.credits) || 0), 0);

  return (
    <div style={{ width: "100%" }}>
      {sandbox?.isSandbox && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16, borderRadius: 12 }}
          message={<span><b>Sandbox project</b> — credits shown below (if any) are from Isometric's sandbox registry and are <b>not tradable</b>.</span>}
        />
      )}
      {usingFallback && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16, borderRadius: 12 }}
          message="No server-side lifecycle events yet for this project — showing local progress only. Events will appear here once you ingest data, advance the lifecycle, or submit to Certify."
        />
      )}

      <div style={{
        background: "linear-gradient(135deg, #1e3a5f 0%, #2563eb 50%, #3b82f6 100%)",
        borderRadius: 20, padding: "28px 32px", marginBottom: 24, color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <Title level={3} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>
              <NodeIndexOutlined style={{ marginRight: 10 }} /> Credit Lifecycle Tracker
            </Title>
            <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
              Full provenance chain from sensor data to carbon credit — {projectName}
            </Text>
          </div>
          <Space>
            <Tag style={{ background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff", fontWeight: 700, borderRadius: 10, padding: "4px 14px" }}>
              {completedStages}/{totalStages} Events
            </Tag>
            {(totalCredits > 0 || totalBatchCredits > 0) && (
              <Tag color="gold" style={{ fontWeight: 800, borderRadius: 10, padding: "4px 14px" }}>
                {(totalCredits || totalBatchCredits).toLocaleString()} credits
              </Tag>
            )}
            <Button icon={<SyncOutlined />} onClick={loadLifecycle} style={{ borderRadius: 10, fontWeight: 600, background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff" }}>
              Refresh
            </Button>
          </Space>
        </div>
      </div>

      <Card style={{ borderRadius: 16, marginBottom: 24 }} bodyStyle={{ padding: "28px 32px" }}>
        {events.length === 0 ? (
          <Empty description="No lifecycle events yet" />
        ) : (
          <Timeline
            mode="left"
            items={events.map((event) => ({
              color: event.color,
              dot: event.status === "active"
                ? <div style={{ width: 28, height: 28, borderRadius: 14, background: `${event.color}20`, display: "flex", alignItems: "center", justifyContent: "center", border: `2px solid ${event.color}` }}>{event.icon}</div>
                : event.status === "complete"
                  ? <div style={{ width: 28, height: 28, borderRadius: 14, background: event.color, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>{event.icon}</div>
                  : undefined,
              children: (
                <Card
                  size="small"
                  style={{
                    borderRadius: 12,
                    border: event.status === "complete" ? `1px solid ${event.color}30` : "1px solid #e2e8f0",
                    background: event.status === "complete" ? `${event.color}05` : event.status === "active" ? "#fffbeb" : "#fafafa",
                    marginBottom: 4,
                  }}
                  bodyStyle={{ padding: "14px 18px" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                        <Text strong style={{ fontSize: 14 }}>{event.title}</Text>
                        <Tag color={event.source === "db" ? "blue" : "default"} style={{ borderRadius: 6, fontSize: 10, fontWeight: 600 }}>
                          {event.source === "db" ? "DB" : "LOCAL"}
                        </Tag>
                        <Tag
                          color={event.status === "complete" ? "green" : event.status === "active" ? "orange" : "default"}
                          style={{ borderRadius: 6, fontWeight: 600, fontSize: 11 }}
                        >
                          {event.status === "complete" ? "Complete" : event.status === "active" ? "In Progress" : "Pending"}
                        </Tag>
                      </div>
                      {event.description && <Text style={{ fontSize: 13, color: "#64748b" }}>{event.description}</Text>}
                      {event.entityId && (
                        <div style={{ marginTop: 4 }}>
                          <Text code style={{ fontSize: 11 }}>{event.entityId}</Text>
                        </div>
                      )}
                    </div>
                    {event.timestamp && (
                      <Text style={{ fontSize: 11, color: "#94a3b8", whiteSpace: "nowrap" }}>
                        {new Date(event.timestamp).toLocaleString()}
                      </Text>
                    )}
                  </div>
                </Card>
              ),
            }))}
          />
        )}
      </Card>

      <Card
        title={<Text strong><FileTextOutlined style={{ marginRight: 6 }} /> Provenance Summary</Text>}
        style={{ borderRadius: 16 }}
      >
        <Row gutter={[16, 16]}>
          <Col xs={12} sm={8}>
            <div style={{ padding: "14px 16px", background: "#f0f9ff", borderRadius: 12, border: "1px solid rgba(59,130,246,0.15)" }}>
              <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block", marginBottom: 4 }}>DATA SOURCE</Text>
              <Text strong>Facility Monitoring Sensors</Text>
            </div>
          </Col>
          <Col xs={12} sm={8}>
            <div style={{ padding: "14px 16px", background: "#f0fdf4", borderRadius: 12, border: "1px solid rgba(16,185,129,0.15)" }}>
              <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block", marginBottom: 4 }}>METHODOLOGY</Text>
              <Text strong>ISO 14064 / ISO000000</Text>
            </div>
          </Col>
          <Col xs={12} sm={8}>
            <div style={{ padding: "14px 16px", background: "#eff6ff", borderRadius: 12, border: "1px solid rgba(59,130,246,0.15)" }}>
              <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block", marginBottom: 4 }}>REGISTRY</Text>
              <Text strong>Isometric Certify</Text>
            </div>
          </Col>
          <Col xs={12} sm={8}>
            <div style={{ padding: "14px 16px", background: "#fefce8", borderRadius: 12, border: "1px solid rgba(234,179,8,0.15)" }}>
              <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block", marginBottom: 4 }}>VERIFICATION</Text>
              <Text strong>{sandbox?.isSandbox ? "Sandbox (self-attested or Isometric ops)" : "Independent VVB (Isometric-assigned)"}</Text>
            </div>
          </Col>
          <Col xs={12} sm={8}>
            <div style={{ padding: "14px 16px", background: "#fdf2f8", borderRadius: 12, border: "1px solid rgba(236,72,153,0.15)" }}>
              <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block", marginBottom: 4 }}>STORAGE TYPE</Text>
              <Text strong>Mineral Carbonation (permanent)</Text>
            </div>
          </Col>
          <Col xs={12} sm={8}>
            <div style={{ padding: "14px 16px", background: "#f5f3ff", borderRadius: 12, border: "1px solid rgba(139,92,246,0.15)" }}>
              <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block", marginBottom: 4 }}>CREDIT TYPE</Text>
              <Text strong>CORC (Carbon Removal Credit)</Text>
            </div>
          </Col>
        </Row>
      </Card>
    </div>
  );
};

export default CreditLifecycleTracker;
