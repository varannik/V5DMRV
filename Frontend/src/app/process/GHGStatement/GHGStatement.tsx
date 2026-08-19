"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useAppContext } from "../../../context/AppContext";
import {
  Card,
  Table,
  Modal,
  Button,
  Tag,
  Badge,
  Statistic,
  Row,
  Col,
  DatePicker,
  Input,
  Empty,
  Spin,
  message,
  Popconfirm,
  Timeline,
  Typography,
  Space,
  Tooltip,
  Descriptions,
  Divider,
} from "antd";
import {
  FileTextOutlined,
  PlusOutlined,
  ReloadOutlined,
  EyeOutlined,
  SendOutlined,
  DeleteOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  SafetyCertificateOutlined,
  FieldTimeOutlined,
  AuditOutlined,
  FileDoneOutlined,
  CloseCircleOutlined,
} from "@ant-design/icons";
import {
  getIsometricGhgStatements,
  createIsometricGhgStatement,
  submitIsometricGhgStatement,
  getIsometricRemovals,
  createIsometricGhgStatementComponent,
} from "../../services/api/isometricAPI";
import { generateGhgReport, generateAndSubmitGhg, deleteGhgStatement } from "../../services/api/parityAPI";
import dayjs from "dayjs";

const { Title, Text } = Typography;
const { TextArea } = Input;

interface Removal {
  id: string;
  co2e_net_removed_kg: number;
  completed_at: string;
  status: string;
}

interface GHGStatementRecord {
  id: string;
  project_id: string;
  status: "draft" | "submitted" | "in_review" | "verified" | "rejected";
  start_date: string;
  end_date: string;
  co2e_net_removed_kg: number | null;
  removals: Removal[];
  created_at: string;
  submitted_at: string | null;
  version: number;
}

const STATUS_CONFIG: Record<string, { color: string; label: string; icon: React.ReactNode }> = {
  draft: { color: "blue", label: "Draft", icon: <FileTextOutlined /> },
  submitted: { color: "orange", label: "Submitted", icon: <SendOutlined /> },
  in_review: { color: "purple", label: "In Review", icon: <ClockCircleOutlined /> },
  verified: { color: "green", label: "Verified", icon: <CheckCircleOutlined /> },
  rejected: { color: "red", label: "Rejected", icon: <CloseCircleOutlined /> },
};

const sectionHeaderStyle: React.CSSProperties = {
  fontWeight: 800,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: "#94a3b8",
  fontSize: 11,
  marginBottom: 8,
};

const cardStyle: React.CSSProperties = {
  borderRadius: 20,
  boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
};

const orangeGradient: React.CSSProperties = {
  background: "linear-gradient(135deg, #f97316, #fb923c)",
  border: "none",
  color: "#fff",
  fontWeight: 600,
};

const GHGStatement: React.FC = () => {
  const { setCurrent } = useAppContext();

  const [loading, setLoading] = useState(true);
  const [statements, setStatements] = useState<GHGStatementRecord[]>([]);
  const [removals, setRemovals] = useState<Removal[]>([]);
  const [projectId, setProjectId] = useState<string>("");

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createEndDate, setCreateEndDate] = useState<dayjs.Dayjs | null>(null);
  const [createNotes, setCreateNotes] = useState("");

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedStatement, setSelectedStatement] = useState<GHGStatementRecord | null>(null);

  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitReportUrl, setSubmitReportUrl] = useState("");
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitTargetId, setSubmitTargetId] = useState<string>("");
  const [generatingReport, setGeneratingReport] = useState(false);
  const [oneClickSubmitting, setOneClickSubmitting] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("isometricProjectId");
    if (stored) setProjectId(stored);
  }, []);

  const fetchStatements = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getIsometricGhgStatements();
      const data = res?.data?.nodes ?? res?.data ?? res?.nodes ?? [];
      setStatements(Array.isArray(data) ? data : []);
    } catch (err: any) {
      message.error(err?.message || "Failed to load GHG statements");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRemovals = useCallback(async () => {
    try {
      const res = await getIsometricRemovals();
      const data = res?.data?.nodes ?? res?.data ?? res?.nodes ?? [];
      setRemovals(Array.isArray(data) ? data : []);
    } catch {
      /* non-blocking */
    }
  }, []);

  useEffect(() => {
    fetchStatements();
    fetchRemovals();
  }, [fetchStatements, fetchRemovals]);

  const handleCreate = async () => {
    if (!projectId) {
      message.warning("Project ID is required");
      return;
    }
    if (!createEndDate) {
      message.warning("End date is required");
      return;
    }
    setCreateLoading(true);
    try {
      await createIsometricGhgStatement({
        project_id: projectId,
        end_date: createEndDate.format("YYYY-MM-DD"),
      });
      message.success("GHG Statement created successfully");
      setCreateModalOpen(false);
      setCreateEndDate(null);
      setCreateNotes("");
      fetchStatements();
    } catch (err: any) {
      message.error(err?.message || "Failed to create GHG statement");
    } finally {
      setCreateLoading(false);
    }
  };

  const openDetail = (record: GHGStatementRecord) => {
    setSelectedStatement(record);
    setDetailModalOpen(true);
  };

  const openSubmitModal = (statementId: string) => {
    setSubmitTargetId(statementId);
    setSubmitReportUrl("");
    setSubmitModalOpen(true);
    setDetailModalOpen(false);
  };

  const handleAutoGenerate = async () => {
    if (!submitTargetId) return;
    setGeneratingReport(true);
    try {
      const res = await generateGhgReport(submitTargetId);
      if (res?.report?.url) {
        setSubmitReportUrl(res.report.url);
        message.success("Report generated — URL auto-filled");
      } else {
        message.warning("Generated, but no URL returned");
      }
    } catch (err: any) {
      message.error(err?.message || "Could not generate report");
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleOneClickSubmit = async () => {
    if (!submitTargetId) return;
    setOneClickSubmitting(true);
    try {
      const res = await generateAndSubmitGhg(submitTargetId, { projectId });
      message.success("Report generated and statement submitted for verification");
      setSubmitModalOpen(false);
      setSubmitReportUrl("");
      fetchStatements();
      if (res?.report?.url) {
        message.info(`Public report URL: ${res.report.url}`, 6);
      }
    } catch (err: any) {
      message.error(err?.message || "Submission failed");
    } finally {
      setOneClickSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (!submitReportUrl.trim()) {
      message.warning("Report URL is required by Isometric");
      return;
    }
    setSubmitLoading(true);
    try {
      await submitIsometricGhgStatement(submitTargetId, {
        report_url: submitReportUrl.trim(),
      });
      message.success("Statement submitted for verification");
      setSubmitModalOpen(false);
      fetchStatements();
    } catch (err: any) {
      message.error(err?.message || "Failed to submit statement");
    } finally {
      setSubmitLoading(false);
    }
  };

  // ── Delete / cleanup ───────────────────────────────────────────────────
  // Only `draft` statements can be deleted on Certify; submitted/verified
  // statements are immutable. The backend endpoint swallows 404 as success
  // so repeated deletes stay idempotent.
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const handleDeleteOne = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteGhgStatement(id);
      message.success("Statement deleted");
      setStatements((prev) => prev.filter((s) => s.id !== id));
      if (selectedStatement?.id === id) setDetailModalOpen(false);
    } catch (err: any) {
      message.error(err?.message || "Failed to delete statement");
    } finally {
      setDeletingId(null);
    }
  };

  const handleBulkCleanupEmptyDrafts = async () => {
    // Empty draft = status `draft` AND either 0 removals AND (co2e_net_removed_kg
    // is null or 0). This matches the Certify UI's definition of an abandoned
    // statement that has no attached data and no submission history.
    const candidates = statements.filter((s) => {
      if (s.status !== "draft") return false;
      const removalsCount = s.removals?.length ?? 0;
      const net = Number(s.co2e_net_removed_kg || 0);
      return removalsCount === 0 && !net;
    });
    if (candidates.length === 0) {
      message.info("No empty draft statements to clean up.");
      return;
    }
    setBulkDeleting(true);
    let ok = 0; let failed = 0;
    await Promise.allSettled(
      candidates.map(async (s) => {
        try {
          await deleteGhgStatement(s.id);
          ok += 1;
        } catch {
          failed += 1;
        }
      }),
    );
    setBulkDeleting(false);
    if (ok > 0) {
      message.success(`Deleted ${ok} empty draft statement${ok === 1 ? "" : "s"}${failed ? ` (${failed} failed)` : ""}`);
      fetchStatements();
    } else {
      message.warning("No statements could be deleted.");
    }
  };

  const formatCO2 = (kg: number | null | undefined): string => {
    if (kg == null) return "—";
    if (Math.abs(kg) >= 1000) return `${(kg / 1000).toFixed(2)} t`;
    return `${kg.toFixed(2)} kg`;
  };

  const truncateId = (id: string) => (id?.length > 12 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id);

  const draftCount = statements.filter((s) => s.status === "draft").length;
  const submittedCount = statements.filter((s) => ["submitted", "in_review"].includes(s.status)).length;
  const verifiedCount = statements.filter((s) => s.status === "verified").length;

  const columns = [
    {
      title: "ID",
      dataIndex: "id",
      key: "id",
      width: 130,
      render: (id: string) => (
        <Tooltip title={id}>
          <Text code style={{ fontSize: 12 }}>{truncateId(id)}</Text>
        </Tooltip>
      ),
    },
    {
      title: "Period",
      key: "period",
      width: 200,
      render: (_: any, record: GHGStatementRecord) => (
        <Space size={4}>
          <FieldTimeOutlined style={{ color: "#f97316" }} />
          <Text style={{ fontSize: 13 }}>
            {record.start_date ? dayjs(record.start_date).format("MMM D, YYYY") : "Auto"}
            {" → "}
            {record.end_date ? dayjs(record.end_date).format("MMM D, YYYY") : "—"}
          </Text>
        </Space>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 140,
      render: (status: string) => {
        const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.draft;
        return (
          <Tag
            color={cfg.color}
            icon={cfg.icon}
            style={{ borderRadius: 12, fontWeight: 600, fontSize: 12 }}
          >
            {cfg.label}
          </Tag>
        );
      },
    },
    {
      title: "Removals",
      key: "removals",
      width: 100,
      align: "center" as const,
      render: (_: any, record: GHGStatementRecord) => (
        <Badge
          count={record.removals?.length ?? 0}
          style={{ backgroundColor: "#6366f1" }}
          showZero
        />
      ),
    },
    {
      title: "Net CO₂e",
      dataIndex: "co2e_net_removed_kg",
      key: "co2e",
      width: 140,
      render: (val: number | null) => (
        <Text strong style={{ color: val && val > 0 ? "#16a34a" : "#64748b" }}>
          {formatCO2(val)}
        </Text>
      ),
    },
    {
      title: "Created",
      dataIndex: "created_at",
      key: "created_at",
      width: 150,
      render: (d: string) => (d ? dayjs(d).format("MMM D, YYYY") : "—"),
    },
    {
      title: "Actions",
      key: "actions",
      width: 200,
      render: (_: any, record: GHGStatementRecord) => (
        <Space>
          <Tooltip title="View Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => openDetail(record)}
              style={{ borderRadius: 8 }}
            />
          </Tooltip>
          {record.status === "draft" && (
            <Tooltip title="Submit for Verification">
              <Button
                size="small"
                type="primary"
                icon={<SendOutlined />}
                onClick={() => openSubmitModal(record.id)}
                style={{ borderRadius: 8, ...orangeGradient }}
              />
            </Tooltip>
          )}
          {record.status === "draft" && (
            <Popconfirm
              title="Delete this draft statement?"
              description="Only draft statements can be deleted on Certify. This action is irreversible."
              okText="Delete"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleDeleteOne(record.id)}
            >
              <Tooltip title="Delete draft">
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  loading={deletingId === record.id}
                  style={{ borderRadius: 8 }}
                />
              </Tooltip>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const emptyDraftCount = statements.filter((s) => {
    if (s.status !== "draft") return false;
    const removalsCount = s.removals?.length ?? 0;
    const net = Number(s.co2e_net_removed_kg || 0);
    return removalsCount === 0 && !net;
  }).length;

  return (
    <div style={{ padding: "0 4px", fontFamily: "'Space Grotesk', sans-serif" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
        <div>
          <Title level={3} style={{ margin: 0, fontWeight: 800, letterSpacing: "-0.02em" }}>
            <SafetyCertificateOutlined style={{ color: "#f97316", marginRight: 10 }} />
            GHG Statements
          </Title>
          <Text type="secondary" style={{ fontSize: 14, marginTop: 4, display: "block" }}>
            Define reporting periods, bundle removals, and submit for verification
          </Text>
        </div>
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => { fetchStatements(); fetchRemovals(); }}
            style={{ borderRadius: 10 }}
          >
            Refresh
          </Button>
          {emptyDraftCount > 0 && (
            <Popconfirm
              title={`Delete ${emptyDraftCount} empty draft statement${emptyDraftCount === 1 ? "" : "s"}?`}
              description="Only drafts with no removals and no net CO2e will be removed. Submitted / verified statements are unaffected."
              okText={`Delete ${emptyDraftCount}`}
              okButtonProps={{ danger: true }}
              onConfirm={handleBulkCleanupEmptyDrafts}
            >
              <Button
                icon={<DeleteOutlined />}
                loading={bulkDeleting}
                style={{ borderRadius: 10 }}
                danger
              >
                Clean up {emptyDraftCount} empty draft{emptyDraftCount === 1 ? "" : "s"}
              </Button>
            </Popconfirm>
          )}
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setCreateModalOpen(true)}
            style={{ borderRadius: 10, ...orangeGradient }}
          >
            New Statement
          </Button>
        </Space>
      </div>

      {/* Stats */}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        {[
          { title: "Total Statements", value: statements.length, icon: <FileDoneOutlined />, color: "#6366f1" },
          { title: "Draft", value: draftCount, icon: <FileTextOutlined />, color: "#3b82f6" },
          { title: "Submitted / In Review", value: submittedCount, icon: <ClockCircleOutlined />, color: "#f97316" },
          { title: "Verified", value: verifiedCount, icon: <CheckCircleOutlined />, color: "#16a34a" },
        ].map((stat) => (
          <Col xs={12} sm={6} key={stat.title}>
            <Card style={cardStyle} bodyStyle={{ padding: "16px 20px" }}>
              <Statistic
                title={
                  <span style={sectionHeaderStyle}>
                    {stat.title}
                  </span>
                }
                value={stat.value}
                prefix={React.cloneElement(stat.icon as React.ReactElement<any>, {
                  style: { color: stat.color, fontSize: 18 },
                })}
                valueStyle={{ fontWeight: 700, fontSize: 28, color: stat.color }}
              />
            </Card>
          </Col>
        ))}
      </Row>

      {/* Table */}
      <Card style={cardStyle} bodyStyle={{ padding: 0 }}>
        <div style={{ padding: "16px 20px 8px" }}>
          <span style={sectionHeaderStyle}>GHG Statements</span>
        </div>
        {loading ? (
          <div style={{ textAlign: "center", padding: 60 }}>
            <Spin size="large" tip="Loading statements…" />
          </div>
        ) : statements.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No GHG statements found"
            style={{ padding: 60 }}
          >
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setCreateModalOpen(true)}
              style={{ borderRadius: 10, ...orangeGradient }}
            >
              Create First Statement
            </Button>
          </Empty>
        ) : (
          <Table
            dataSource={statements}
            columns={columns}
            rowKey="id"
            pagination={{ pageSize: 8, showSizeChanger: false }}
            style={{ borderRadius: 20, overflow: "hidden" }}
            size="middle"
          />
        )}
      </Card>

      {/* Navigation */}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 32 }}>
        <Button
          size="large"
          icon={<ArrowLeftOutlined />}
          onClick={() => setCurrent(6)}
          style={{ borderRadius: 12, fontWeight: 600 }}
        >
          Back to Removals
        </Button>
        <Button
          size="large"
          type="primary"
          icon={<ArrowRightOutlined />}
          onClick={() => setCurrent(8)}
          style={{ borderRadius: 12, ...orangeGradient }}
        >
          Continue to Verification
        </Button>
      </div>

      {/* ─── Create Statement Modal ─── */}
      <Modal
        title={
          <Space>
            <PlusOutlined style={{ color: "#f97316" }} />
            <span style={{ fontWeight: 700 }}>Create GHG Statement</span>
          </Space>
        }
        open={createModalOpen}
        onCancel={() => setCreateModalOpen(false)}
        footer={null}
        width={520}
        styles={{ body: { padding: "24px 28px" } }}
      >
        <div style={{ marginBottom: 20 }}>
          <div style={sectionHeaderStyle}>Project ID</div>
          <Input
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            placeholder="Isometric Certify Project ID"
            style={{ borderRadius: 10 }}
          />
          <Text type="secondary" style={{ fontSize: 11, marginTop: 4, display: "block" }}>
            Pre-filled from your mapped project. The start date is auto-inferred by Isometric from the previous statement.
          </Text>
        </div>
        <div style={{ marginBottom: 20 }}>
          <div style={sectionHeaderStyle}>End Date</div>
          <DatePicker
            value={createEndDate}
            onChange={(val) => setCreateEndDate(val)}
            style={{ width: "100%", borderRadius: 10 }}
            format="YYYY-MM-DD"
          />
        </div>
        <div style={{ marginBottom: 24 }}>
          <div style={sectionHeaderStyle}>Notes (optional)</div>
          <TextArea
            value={createNotes}
            onChange={(e) => setCreateNotes(e.target.value)}
            rows={3}
            placeholder="Internal notes or description…"
            style={{ borderRadius: 10 }}
          />
        </div>
        <Button
          type="primary"
          block
          size="large"
          loading={createLoading}
          onClick={handleCreate}
          style={{ borderRadius: 12, height: 48, ...orangeGradient }}
        >
          Create Statement
        </Button>
      </Modal>

      {/* ─── Statement Detail Modal ─── */}
      <Modal
        title={
          <Space>
            <AuditOutlined style={{ color: "#f97316" }} />
            <span style={{ fontWeight: 700 }}>Statement Details</span>
          </Space>
        }
        open={detailModalOpen}
        onCancel={() => setDetailModalOpen(false)}
        footer={null}
        width={680}
        styles={{ body: { padding: "24px 28px" } }}
      >
        {selectedStatement && (
          <>
            <Descriptions
              column={2}
              size="small"
              bordered
              style={{ marginBottom: 20 }}
              labelStyle={{ fontWeight: 600, background: "#f8fafc" }}
            >
              <Descriptions.Item label="Statement ID">
                <Text copyable={{ text: selectedStatement.id }} code style={{ fontSize: 12 }}>
                  {truncateId(selectedStatement.id)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                {(() => {
                  const cfg = STATUS_CONFIG[selectedStatement.status] || STATUS_CONFIG.draft;
                  return <Tag color={cfg.color} icon={cfg.icon} style={{ borderRadius: 12, fontWeight: 600 }}>{cfg.label}</Tag>;
                })()}
              </Descriptions.Item>
              <Descriptions.Item label="Period Start">
                {selectedStatement.start_date ? dayjs(selectedStatement.start_date).format("MMM D, YYYY") : "Auto-inferred"}
              </Descriptions.Item>
              <Descriptions.Item label="Period End">
                {selectedStatement.end_date ? dayjs(selectedStatement.end_date).format("MMM D, YYYY") : "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Net CO₂e Removed">
                <Text strong style={{ color: "#16a34a" }}>{formatCO2(selectedStatement.co2e_net_removed_kg)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Version">
                v{selectedStatement.version ?? 1}
              </Descriptions.Item>
              {selectedStatement.submitted_at && (
                <Descriptions.Item label="Submitted At" span={2}>
                  {dayjs(selectedStatement.submitted_at).format("MMM D, YYYY h:mm A")}
                </Descriptions.Item>
              )}
            </Descriptions>

            <Divider style={{ margin: "16px 0" }} />

            <div style={sectionHeaderStyle}>Removals in This Statement</div>
            {selectedStatement.removals?.length ? (
              <Timeline
                style={{ marginTop: 12, maxHeight: 300, overflowY: "auto" }}
                items={selectedStatement.removals.map((r) => ({
                  color: r.status === "verified" ? "green" : r.status === "rejected" ? "red" : "blue",
                  children: (
                    <div>
                      <Text code style={{ fontSize: 11 }}>{truncateId(r.id)}</Text>
                      <div style={{ marginTop: 2 }}>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {formatCO2(r.co2e_net_removed_kg)} · Completed {r.completed_at ? dayjs(r.completed_at).format("MMM D, YYYY") : "—"}
                        </Text>
                      </div>
                    </div>
                  ),
                }))}
              />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No removals attached yet"
                style={{ padding: "16px 0" }}
              />
            )}

            {selectedStatement.status === "draft" && (
              <Button
                type="primary"
                block
                size="large"
                icon={<SendOutlined />}
                onClick={() => openSubmitModal(selectedStatement.id)}
                style={{ marginTop: 20, borderRadius: 12, height: 48, ...orangeGradient }}
              >
                Submit for Verification
              </Button>
            )}
          </>
        )}
      </Modal>

      {/* ─── Submit Confirmation Modal ─── */}
      <Modal
        title={
          <Space>
            <ExclamationCircleOutlined style={{ color: "#f97316" }} />
            <span style={{ fontWeight: 700 }}>Confirm Submission</span>
          </Space>
        }
        open={submitModalOpen}
        onCancel={() => setSubmitModalOpen(false)}
        footer={null}
        width={500}
        styles={{ body: { padding: "24px 28px" } }}
      >
        <Text type="secondary" style={{ display: "block", marginBottom: 16 }}>
          Isometric requires a publicly accessible report URL to review this GHG statement.
          Once submitted, the statement enters the verification pipeline and cannot be edited.
        </Text>
        <div style={{ marginBottom: 20 }}>
          <div style={sectionHeaderStyle}>Report URL (required)</div>
          <Space.Compact style={{ width: "100%" }}>
            <Input
              value={submitReportUrl}
              onChange={(e) => setSubmitReportUrl(e.target.value)}
              placeholder="https://example.com/ghg-report.pdf"
              style={{ borderRadius: 10 }}
            />
            <Button
              loading={generatingReport}
              onClick={handleAutoGenerate}
              icon={<FileDoneOutlined />}
              style={{ borderRadius: 10 }}
            >
              Auto-generate
            </Button>
          </Space.Compact>
          <Text type="secondary" style={{ fontSize: 11, marginTop: 6, display: "block" }}>
            MinRV can build the report from this statement's removals and components and publish it
            at a public URL that Isometric can verify.
          </Text>
        </div>
        <Space style={{ width: "100%", justifyContent: "space-between" }}>
          <Button
            onClick={() => setSubmitModalOpen(false)}
            style={{ borderRadius: 10 }}
          >
            Cancel
          </Button>
          <Space>
            <Button
              type="primary"
              ghost
              loading={oneClickSubmitting}
              onClick={handleOneClickSubmit}
              icon={<SafetyCertificateOutlined />}
              style={{ borderRadius: 10 }}
            >
              One-click generate & submit
            </Button>
            <Button
              type="primary"
              loading={submitLoading}
              onClick={handleSubmit}
              icon={<SendOutlined />}
              style={{ borderRadius: 10, ...orangeGradient }}
            >
              Confirm & Submit
            </Button>
          </Space>
        </Space>
      </Modal>
    </div>
  );
};

export default GHGStatement;
