"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Card,
  Table,
  Tag,
  Button,
  Spin,
  Typography,
  Space,
  Empty,
  Timeline,
  Descriptions,
  Row,
  Col,
  Statistic,
  Alert,
  Badge,
  Modal,
  Divider,
} from "antd";
import {
  SafetyCertificateOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  SyncOutlined,
  EyeOutlined,
  FileTextOutlined,
  ProjectOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import {
  getIsometricGhgStatements,
  getIsometricProjects,
  getIsometricProject,
  getIsometricProjectDocuments,
} from "../../services/api/isometricAPI";
import { notification } from "antd";

const { Title, Text, Paragraph } = Typography;

interface GHGStatement {
  id: string;
  project_id: string;
  status: string;
  reporting_period_start?: string;
  reporting_period_end?: string;
  submitted_at?: string;
  created_at?: string;
  removals?: any[];
}

const statusFlow = [
  { key: "draft", label: "Draft", icon: <FileTextOutlined />, color: "#94a3b8" },
  { key: "awaiting_verification", label: "Awaiting Verification", icon: <SyncOutlined />, color: "#3b82f6" },
  { key: "verified", label: "Verified", icon: <CheckCircleOutlined />, color: "#22c55e" },
  { key: "credits_issued", label: "Credits Issued", icon: <SafetyCertificateOutlined />, color: "#8b5cf6" },
];

/** Normalize status from Isometric (uppercase) or legacy MinRV (lowercase) to a consistent lowercase key */
const normalizeGhgStatus = (raw: string): string => {
  const s = (raw || "draft").toLowerCase();
  if (s === "submitted" || s === "awaiting_verification") return "awaiting_verification";
  if (s === "under_verification") return "awaiting_verification";
  if (s === "rejected" || s === "failed_verification") return "failed_verification";
  return s;
};

const VerificationStatus: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [statements, setStatements] = useState<GHGStatement[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedStatement, setSelectedStatement] = useState<GHGStatement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [projectDetails, setProjectDetails] = useState<Record<string, any>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [statementsResult, projectsResult] = await Promise.allSettled([
        getIsometricGhgStatements(),
        getIsometricProjects({ first: "50" }),
      ]);

      if (statementsResult.status === "fulfilled" && statementsResult.value.success) {
        setStatements(statementsResult.value.data?.nodes || []);
      } else if (statementsResult.status === "rejected") {
        setLoadError(statementsResult.reason?.message || "Failed to load GHG statements");
      }
      if (projectsResult.status === "fulfilled" && projectsResult.value.success) {
        setProjects(projectsResult.value.data?.nodes || []);
      }
    } catch (err: any) {
      setLoadError(err.message || "Failed to load verification data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Poll for status changes every 60 seconds
  const previousStatuses = React.useRef<Record<string, string>>({});
  useEffect(() => {
    if (statements.length === 0) return;
    // Detect status changes
    const current: Record<string, string> = {};
    for (const s of statements) {
      current[s.id] = normalizeGhgStatus(s.status);
      const prev = previousStatuses.current[s.id];
      if (prev && prev !== current[s.id]) {
        notification.info({
          message: "Verification Status Updated",
          description: `GHG Statement ${s.id.slice(0, 12)}... changed from "${prev.replace(/_/g, " ")}" to "${current[s.id].replace(/_/g, " ")}"`,
          duration: 10,
          placement: "topRight",
        });
      }
    }
    previousStatuses.current = current;
  }, [statements]);

  useEffect(() => {
    const hasActiveStatements = statements.some(s => {
      const ns = normalizeGhgStatus(s.status);
      return ns === "awaiting_verification" || ns === "under_verification";
    });
    if (!hasActiveStatements) return;
    const interval = setInterval(() => { loadData(); }, 60000);
    return () => clearInterval(interval);
  }, [statements, loadData]);

  // Fetch project detail (for verifier info) when a statement is selected
  useEffect(() => {
    if (!selectedStatement?.project_id) return;
    const pid = selectedStatement.project_id;
    if (projectDetails[pid]) return;
    getIsometricProject(pid).then(res => {
      if (res?.success && res.data) {
        setProjectDetails(prev => ({ ...prev, [pid]: res.data }));
      }
    }).catch(() => {});
  }, [selectedStatement]);

  const getStatusIndex = (status: string) => {
    return statusFlow.findIndex((s) => s.key === normalizeGhgStatus(status));
  };

  const getProjectName = (projectId: string) => {
    const p = projects.find((proj) => proj.id === projectId);
    return p?.name || projectId;
  };

  const getStatusColor = (status: string) => {
    const ns = normalizeGhgStatus(status);
    const colors: Record<string, string> = {
      draft: "default",
      awaiting_verification: "processing",
      verified: "success",
      credits_issued: "success",
      failed_verification: "error",
    };
    return colors[ns] || "default";
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const columns = [
    {
      title: "GHG Statement",
      dataIndex: "id",
      key: "id",
      render: (id: string) => <Text code style={{ fontSize: 11 }}>{id}</Text>,
    },
    {
      title: "Project",
      dataIndex: "project_id",
      key: "project_id",
      render: (pid: string) => (
        <Space>
          <ProjectOutlined />
          <Text>{getProjectName(pid)}</Text>
        </Space>
      ),
    },
    {
      title: "Reporting Period",
      key: "period",
      render: (_: any, record: GHGStatement) =>
        record.reporting_period_start
          ? `${record.reporting_period_start} to ${record.reporting_period_end}`
          : "-",
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => (
        <Badge status={getStatusColor(status) as any} text={
          <Tag color={getStatusColor(status)}>
            {(status || "unknown").replace(/_/g, " ").toUpperCase()}
          </Tag>
        } />
      ),
    },
    {
      title: "Submitted",
      dataIndex: "submitted_at",
      key: "submitted_at",
      render: (d: string) => (d ? formatDate(d) : <Text type="secondary">Not submitted</Text>),
    },
    {
      title: "Actions",
      key: "actions",
      render: (_: any, record: GHGStatement) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => setSelectedStatement(record)}>
          Details
        </Button>
      ),
    },
  ];

  // Project status columns
  const projectStatusColumns = [
    {
      title: "Project",
      dataIndex: "name",
      key: "name",
      render: (name: string, record: any) => (
        <Space direction="vertical" size={0}>
          <Text strong>{name}</Text>
          <Text type="secondary" style={{ fontSize: 11 }}>{record.id}</Text>
        </Space>
      ),
    },
    {
      title: "Pathway",
      dataIndex: "pathway",
      key: "pathway",
      render: (p: string) => p ? <Tag color="blue">{p.replace(/_/g, " ")}</Tag> : "-",
    },
    {
      title: "Verification Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => {
        const statusConfig: Record<string, { color: string; icon: React.ReactNode }> = {
          draft: { color: "default", icon: <FileTextOutlined /> },
          validated: { color: "blue", icon: <CheckCircleOutlined /> },
          in_verification: { color: "orange", icon: <SyncOutlined spin /> },
          credits_issued: { color: "green", icon: <SafetyCertificateOutlined /> },
        };
        const config = statusConfig[status] || { color: "default", icon: null };
        return (
          <Tag icon={config.icon} color={config.color}>
            {(status || "unknown").replace(/_/g, " ").toUpperCase()}
          </Tag>
        );
      },
    },
    {
      title: "Statements",
      key: "statements",
      render: (_: any, record: any) => {
        const count = statements.filter((s) => s.project_id === record.id).length;
        return count > 0 ? <Badge count={count} style={{ backgroundColor: "#3b82f6" }} /> : "-";
      },
    },
  ];

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 80 }}>
        <Spin size="large" />
        <Paragraph style={{ marginTop: 16 }}>Loading verification status...</Paragraph>
      </div>
    );
  }

  return (
    <div style={{ padding: "0 0 24px" }}>
      {loadError && (
        <Alert
          message="Failed to load verification data"
          description={loadError}
          type="error"
          showIcon
          closable
          style={{ marginBottom: 16, borderRadius: 10 }}
        />
      )}
      {/* Summary Stats */}
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={6}>
          <Card variant="borderless" style={{ borderRadius: 12 }}>
            <Statistic
              title="Total Statements"
              value={statements.length}
              prefix={<FileTextOutlined style={{ color: "#3b82f6" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card variant="borderless" style={{ borderRadius: 12 }}>
            <Statistic
              title="Submitted"
              value={statements.filter((s) => normalizeGhgStatus(s.status) === "awaiting_verification").length}
              prefix={<SyncOutlined style={{ color: "#f59e0b" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card variant="borderless" style={{ borderRadius: 12 }}>
            <Statistic
              title="Verified"
              value={statements.filter((s) => s.status === "verified").length}
              prefix={<CheckCircleOutlined style={{ color: "#22c55e" }} />}
              valueStyle={{ color: "#22c55e" }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={6}>
          <Card variant="borderless" style={{ borderRadius: 12 }}>
            <Statistic
              title="Credits Issued"
              value={statements.filter((s) => s.status === "credits_issued").length}
              prefix={<SafetyCertificateOutlined style={{ color: "#8b5cf6" }} />}
              valueStyle={{ color: "#8b5cf6" }}
            />
          </Card>
        </Col>
      </Row>

      {/* Project Verification Status */}
      <Card
        title={
          <Space>
            <ProjectOutlined style={{ color: "#3b82f6" }} />
            <span>Project Verification Status</span>
          </Space>
        }
        variant="borderless"
        style={{ borderRadius: 16, marginBottom: 16 }}
        extra={
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            Refresh
          </Button>
        }
      >
        {projects.length > 0 ? (
          <Table
            columns={projectStatusColumns}
            dataSource={projects}
            rowKey="id"
            pagination={{ pageSize: 10 }}
          />
        ) : (
          <Empty description="No projects found on Isometric" />
        )}
      </Card>

      {/* GHG Statement Tracking */}
      <Card
        title={
          <Space>
            <SafetyCertificateOutlined style={{ color: "#22c55e" }} />
            <span>GHG Statement Tracker</span>
          </Space>
        }
        variant="borderless"
        style={{ borderRadius: 16 }}
      >
        {statements.length > 0 ? (
          <Table
            columns={columns}
            dataSource={statements}
            rowKey="id"
            pagination={{ pageSize: 10 }}
          />
        ) : (
          <Empty description="No GHG statements found. Submit your data using the Submission workflow." />
        )}
      </Card>

      {/* Statement Detail Modal */}
      <Modal
        title={
          <Space>
            <SafetyCertificateOutlined />
            <span>GHG Statement Details</span>
          </Space>
        }
        open={!!selectedStatement}
        onCancel={() => setSelectedStatement(null)}
        footer={null}
        width={700}
      >
        {selectedStatement && (
          <>
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Statement ID">
                <Text code>{selectedStatement.id}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Project">
                {getProjectName(selectedStatement.project_id)}
              </Descriptions.Item>
              <Descriptions.Item label="Current Status">
                <Tag color={getStatusColor(selectedStatement.status)}>
                  {(selectedStatement.status || "").replace(/_/g, " ").toUpperCase()}
                </Tag>
              </Descriptions.Item>
              {selectedStatement.reporting_period_start && (
                <Descriptions.Item label="Reporting Period">
                  {selectedStatement.reporting_period_start} to {selectedStatement.reporting_period_end}
                </Descriptions.Item>
              )}
              {selectedStatement.submitted_at && (
                <Descriptions.Item label="Submitted At">
                  {formatDate(selectedStatement.submitted_at)}
                </Descriptions.Item>
              )}
              {/* Verifier Details from project */}
              {(() => {
                const pd = projectDetails[selectedStatement.project_id];
                const verifier = pd?.verifier || pd?.vvb || pd?.verification_body;
                if (verifier) {
                  return (
                    <Descriptions.Item label="Verifier (VVB)">
                      <Text strong>{verifier.name || verifier.display_name || verifier.id}</Text>
                      {verifier.email && <Text type="secondary" style={{ marginLeft: 8 }}>({verifier.email})</Text>}
                    </Descriptions.Item>
                  );
                }
                return (
                  <Descriptions.Item label="Verifier (VVB)">
                    <Text type="secondary">Not yet assigned</Text>
                  </Descriptions.Item>
                );
              })()}
              {/* Issuance link for credits_issued */}
              {normalizeGhgStatus(selectedStatement.status) === "credits_issued" && (
                <Descriptions.Item label="Credits Issued">
                  <Tag color="green" style={{ fontWeight: 700 }}>Credits have been issued for this statement</Tag>
                  {(selectedStatement as any).issuance_id && (
                    <Text code style={{ marginLeft: 8 }}>Issuance: {(selectedStatement as any).issuance_id}</Text>
                  )}
                </Descriptions.Item>
              )}
              {/* Net CO2e if available */}
              {((selectedStatement as any).net_co2e_kg || (selectedStatement as any).net_carbon_removed_kg) && (
                <Descriptions.Item label="Net Carbon Removed">
                  <Text strong style={{ color: "#10b981", fontSize: 14 }}>
                    {Number((selectedStatement as any).net_co2e_kg || (selectedStatement as any).net_carbon_removed_kg).toLocaleString()} kg CO₂e
                  </Text>
                </Descriptions.Item>
              )}
            </Descriptions>

            <Divider>Verification Timeline</Divider>
            <Timeline
              items={statusFlow.map((step, i) => {
                const currentIdx = getStatusIndex(selectedStatement.status);
                const isPast = i <= currentIdx;
                const isCurrent = i === currentIdx;
                return {
                  color: isPast ? step.color : "#d1d5db",
                  dot: isCurrent ? (
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: step.color,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "white",
                        fontSize: 12,
                      }}
                    >
                      {step.icon}
                    </div>
                  ) : undefined,
                  children: (
                    <div>
                      <Text strong={isCurrent} style={{ color: isPast ? step.color : "#94a3b8" }}>
                        {step.label}
                      </Text>
                      {isCurrent && (
                        <Tag color="blue" style={{ marginLeft: 8 }}>
                          Current
                        </Tag>
                      )}
                    </div>
                  ),
                };
              })}
            />
          </>
        )}
      </Modal>
    </div>
  );
};

export default VerificationStatus;
