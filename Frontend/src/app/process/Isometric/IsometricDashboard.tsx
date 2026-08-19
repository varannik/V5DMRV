"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Card,
  Tabs,
  Table,
  Tag,
  Button,
  Spin,
  Alert,
  Statistic,
  Row,
  Col,
  Badge,
  Typography,
  Space,
  Empty,
  Tooltip,
  Progress,
  Divider,
  Input,
  message,
  Modal,
  Descriptions,
} from "antd";
import {
  ApiOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  SyncOutlined,
  ProjectOutlined,
  DollarOutlined,
  FileProtectOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  HistoryOutlined,
  EyeOutlined,
  ReloadOutlined,
  LinkOutlined,
  ExperimentOutlined,
  GlobalOutlined,
  CloudUploadOutlined,
  LockOutlined,
  UnlockOutlined,
} from "@ant-design/icons";
import {
  EnvironmentOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import {
  getIsometricDashboard,
  getIsometricProjects,
  getIsometricProject,
  getIsometricProjectDocuments,
  getIsometricIssuances,
  getIsometricCreditBalance,
  getIsometricCreditBatches,
  getIsometricOrders,
  getIsometricDeliveries,
  getIsometricRetirements,
  getIsometricConnectionStatus,
  testIsometricConnection,
  getIsometricStorageLocations,
  getIsometricSensors,
  createIsometricStorageLocation,
  createIsometricSensor,
  type IsometricDashboardData,
  type IsometricProject,
  type IsometricIssuance,
  type IsometricCreditBatch,
  type IsometricOrder,
  type IsometricDelivery,
  type IsometricRetirement,
} from "../../services/api/isometricAPI";

const { Title, Text, Paragraph } = Typography;
// TabPane removed — using items prop (recommended in Ant Design 5+)

const IsometricDashboard: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [dashboard, setDashboard] = useState<IsometricDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Connection settings
  const [showConnectionModal, setShowConnectionModal] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectionInfo, setConnectionInfo] = useState<any>(null);

  // Detail modals
  const [selectedProject, setSelectedProject] = useState<any>(null);
  const [projectDetailLoading, setProjectDetailLoading] = useState(false);

  // Tabs
  const [activeTab, setActiveTab] = useState("overview");

  // Environment (SSR-safe)
  const [isometricEnv, setIsometricEnv] = useState("sandbox");
  React.useEffect(() => {
    setIsometricEnv(localStorage.getItem("isometricEnvironment") || "sandbox");
  }, [showConnectionModal]);

  // Individual tab data
  const [projects, setProjects] = useState<IsometricProject[]>([]);
  const [issuances, setIssuances] = useState<IsometricIssuance[]>([]);
  const [creditBatches, setCreditBatches] = useState<IsometricCreditBatch[]>([]);
  const [orders, setOrders] = useState<IsometricOrder[]>([]);
  const [deliveries, setDeliveries] = useState<IsometricDelivery[]>([]);
  const [retirements, setRetirements] = useState<IsometricRetirement[]>([]);
  const [creditBalance, setCreditBalance] = useState<any>(null);
  const [storageLocations, setStorageLocations] = useState<any[]>([]);
  const [sensors, setSensors] = useState<any[]>([]);
  const [showCreateStorage, setShowCreateStorage] = useState(false);
  const [showCreateSensor, setShowCreateSensor] = useState(false);
  const [creatingStorage, setCreatingStorage] = useState(false);
  const [creatingSensor, setCreatingSensor] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getIsometricDashboard();
      if (result.success && result.data) {
        setDashboard(result.data);
        setConnected(result.data.connection?.success === true);
        setConnectionInfo(result.data.connection?.organisation);

        // Extract data for tabs
        setProjects(result.data.projects?.nodes || []);
        setIssuances(result.data.issuances?.nodes || []);
        setCreditBatches(result.data.creditBatches?.nodes || []);
        setCreditBalance(result.data.creditBalance);
        setOrders(result.data.orders?.nodes || []);
        setDeliveries(result.data.deliveries?.nodes || []);
        setRetirements(result.data.retirements?.nodes || []);

        // Load storage locations and sensors if we have projects
        const projectNodes = result.data.projects?.nodes || [];
        if (projectNodes.length > 0) {
          try {
            const slRes = await getIsometricStorageLocations(projectNodes[0].id);
            if (slRes?.success) setStorageLocations(slRes.data?.nodes || slRes.data || []);
          } catch { /* Storage locations not available */ }
          try {
            const sensorRes = await getIsometricSensors();
            if (sensorRes?.success) setSensors(sensorRes.data?.nodes || sensorRes.data || []);
          } catch { /* Sensors not available */ }
        }
      } else {
        setConnected(false);
        setError(result.data?.connection?.message || "Could not connect to Isometric");
      }
    } catch (err: any) {
      setConnected(false);
      setError(err.message || "Failed to load Isometric dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleTestConnection = async () => {
    if (!accessToken || !clientSecret) {
      message.warning("Please enter both Access Token and Client Secret");
      return;
    }
    setConnecting(true);
    try {
      const result = await testIsometricConnection(accessToken, clientSecret);
      if (result.success) {
        message.success(`Connected to Isometric: ${result.organisation?.name || "Success"}`);
        setConnectionInfo(result.organisation);
        setConnected(true);
        setShowConnectionModal(false);
        loadDashboard();
      } else {
        message.error(result.message || "Connection failed");
      }
    } catch (err: any) {
      message.error(err.message || "Connection failed");
    } finally {
      setConnecting(false);
    }
  };

  const handleViewProject = async (projectId: string) => {
    setProjectDetailLoading(true);
    try {
      const [projectResult, docsResult] = await Promise.allSettled([
        getIsometricProject(projectId),
        getIsometricProjectDocuments(projectId),
      ]);
      const project = projectResult.status === "fulfilled" ? projectResult.value?.data : null;
      const docs = docsResult.status === "fulfilled" ? docsResult.value?.data : null;
      if (project) {
        setSelectedProject({ ...project, documents: docs });
      } else {
        message.error("Project data not found");
      }
    } catch (err) {
      message.error("Failed to load project details");
    } finally {
      setProjectDetailLoading(false);
    }
  };

  const getStatusTag = (status: string) => {
    const statusColors: Record<string, string> = {
      active: "green",
      validated: "blue",
      in_verification: "orange",
      credits_issued: "gold",
      draft: "default",
      submitted: "processing",
      under_verification: "orange",
      verified: "green",
      rejected: "red",
      placed: "blue",
      in_progress: "orange",
      completed: "green",
      retired: "red",
      split: "purple",
      fulfilled: "green",
    };
    return (
      <Tag color={statusColors[status] || "default"}>
        {(status || "unknown").replace(/_/g, " ").toUpperCase()}
      </Tag>
    );
  };

  const formatCO2 = (kgs: number) => {
    if (!kgs && kgs !== 0) return "N/A";
    if (kgs >= 1000000) return `${(kgs / 1000000).toFixed(2)} kt CO2`;
    if (kgs >= 1000) return `${(kgs / 1000).toFixed(2)} t CO2`;
    return `${kgs.toFixed(2)} kg CO2`;
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "N/A";
    return new Date(dateStr).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // ====== COLUMNS ======

  const projectColumns = [
    {
      title: "Project",
      dataIndex: "name",
      key: "name",
      render: (name: string, record: any) => (
        <Space direction="vertical" size={0}>
          <Text strong>{name}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>{record.id}</Text>
        </Space>
      ),
    },
    {
      title: "Pathway",
      dataIndex: "pathway",
      key: "pathway",
      render: (p: string) => p ? <Tag>{p.replace(/_/g, " ")}</Tag> : <Text type="secondary">-</Text>,
    },
    {
      title: "Location",
      key: "location",
      render: (_: any, record: any) =>
        record.location ? (
          <Space>
            <GlobalOutlined />
            <Text>{record.location.country_name || record.location.country_code}</Text>
          </Space>
        ) : (
          <Text type="secondary">-</Text>
        ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => getStatusTag(status),
    },
    {
      title: "Actions",
      key: "actions",
      render: (_: any, record: any) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => handleViewProject(record.id)}>
          View
        </Button>
      ),
    },
  ];

  const issuanceColumns = [
    {
      title: "Issuance ID",
      dataIndex: "id",
      key: "id",
      render: (id: string) => <Text code>{id}</Text>,
    },
    {
      title: "Issued At",
      dataIndex: "issued_at",
      key: "issued_at",
      render: (d: string) => formatDate(d),
    },
    {
      title: "Supplier",
      key: "supplier",
      render: (_: any, record: any) => record.supplier?.name || record.supplier?.id || "-",
    },
    {
      title: "Total Credits",
      key: "total",
      render: (_: any, record: any) =>
        record.credit_batch_size_total
          ? formatCO2(record.credit_batch_size_total.credit_kgs)
          : "-",
    },
    {
      title: "Buffer Pool",
      key: "buffer",
      render: (_: any, record: any) =>
        record.buffer_pool_credit_batch_size_total
          ? formatCO2(record.buffer_pool_credit_batch_size_total.credit_kgs)
          : "-",
    },
  ];

  const creditBatchColumns = [
    {
      title: "Serial Number",
      dataIndex: "serial_number",
      key: "serial_number",
      render: (sn: string) => <Text code style={{ fontSize: 11 }}>{sn}</Text>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => getStatusTag(status),
    },
    {
      title: "Size",
      key: "size",
      render: (_: any, record: any) =>
        record.size ? formatCO2(record.size.credit_kgs) : "-",
    },
    {
      title: "Issued At",
      dataIndex: "issued_at",
      key: "issued_at",
      render: (d: string) => formatDate(d),
    },
    {
      title: "Country",
      dataIndex: "country_of_issue",
      key: "country_of_issue",
    },
  ];

  const orderColumns = [
    {
      title: "Order ID",
      dataIndex: "id",
      key: "id",
      render: (id: string) => <Text code>{id}</Text>,
    },
    {
      title: "Buyer",
      key: "buyer",
      render: (_: any, record: any) => record.buyer_organisation?.name || "-",
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => getStatusTag(status),
    },
    {
      title: "Ordered",
      key: "ordered",
      render: (_: any, record: any) =>
        record.credits_ordered ? formatCO2(record.credits_ordered.credit_kgs) : "-",
    },
    {
      title: "Delivered",
      key: "delivered",
      render: (_: any, record: any) =>
        record.credits_delivered ? formatCO2(record.credits_delivered.credit_kgs) : "-",
    },
    {
      title: "Date",
      dataIndex: "effective_contract_date",
      key: "date",
      render: (d: string) => formatDate(d),
    },
  ];

  const deliveryColumns = [
    {
      title: "Delivery ID",
      dataIndex: "id",
      key: "id",
      render: (id: string) => <Text code>{id}</Text>,
    },
    {
      title: "Delivered At",
      dataIndex: "delivered_at",
      key: "delivered_at",
      render: (d: string) => formatDate(d),
    },
    {
      title: "From Supplier",
      key: "from",
      render: (_: any, record: any) => record.from_supplier?.name || "-",
    },
    {
      title: "To Organisation",
      key: "to",
      render: (_: any, record: any) => record.to_organisation?.name || "-",
    },
    {
      title: "Credits",
      key: "credits",
      render: (_: any, record: any) =>
        record.credit_batch_size_total ? formatCO2(record.credit_batch_size_total.credit_kgs) : "-",
    },
  ];

  const retirementColumns = [
    {
      title: "Retirement ID",
      dataIndex: "id",
      key: "id",
      render: (id: string) => <Text code>{id}</Text>,
    },
    {
      title: "Retired At",
      dataIndex: "retired_at",
      key: "retired_at",
      render: (d: string) => formatDate(d),
    },
    {
      title: "Notes",
      dataIndex: "notes",
      key: "notes",
      render: (n: string) => n || <Text type="secondary">-</Text>,
    },
  ];

  // ====== RENDER ======

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 80 }}>
        <Spin size="large" />
        <Paragraph style={{ marginTop: 16 }}>Loading Isometric Dashboard...</Paragraph>
      </div>
    );
  }

  return (
    <div style={{ padding: "0 0 24px" }}>
      {/* Connection Status Banner */}
      <Card
        variant="borderless"
        style={{ marginBottom: 16, borderRadius: 16, background: connected ? "linear-gradient(135deg, #f0fdf4, #ecfdf5)" : "linear-gradient(135deg, #fef2f2, #fff1f2)" }}
      >
        <Row gutter={16} align="middle">
          <Col flex="auto">
            <Space size="middle" align="center">
              {connected ? (
                <Badge status="success" />
              ) : (
                <Badge status="error" />
              )}
              <div>
                <Title level={5} style={{ margin: 0 }}>
                  {connected ? (
                    <>
                      <CheckCircleOutlined style={{ color: "#22c55e", marginRight: 8 }} />
                      Connected to Isometric
                    </>
                  ) : (
                    <>
                      <CloseCircleOutlined style={{ color: "#ef4444", marginRight: 8 }} />
                      Not Connected
                    </>
                  )}
                </Title>
                <Text type="secondary">
                  {connected && connectionInfo
                    ? `Organisation: ${connectionInfo.name} (${connectionInfo.id})`
                    : error || "Configure your Isometric sandbox credentials to connect."}
                </Text>
              </div>
            </Space>
          </Col>
          <Col>
            <Space>
              <Button
                icon={<ApiOutlined />}
                onClick={() => setShowConnectionModal(true)}
              >
                {connected ? "Connection Settings" : "Connect"}
              </Button>
              {connected && (
                <Button icon={<ReloadOutlined />} onClick={loadDashboard}>
                  Refresh
                </Button>
              )}
            </Space>
          </Col>
        </Row>
      </Card>

      {!connected && (
        <Alert
          message="Connect to Isometric to view your registry data"
          description="Enter your Access Token and Client Secret from Isometric Team Settings to start fetching live data from the Isometric sandbox."
          type="info"
          showIcon
          icon={<LockOutlined />}
          style={{ marginBottom: 16, borderRadius: 12 }}
          action={
            <Button type="primary" onClick={() => setShowConnectionModal(true)}>
              Connect Now
            </Button>
          }
        />
      )}

      {connected && (
        <>
          {/* Overview Stats */}
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col xs={24} sm={12} md={6}>
              <Card variant="borderless" style={{ borderRadius: 12 }}>
                <Statistic
                  title="Projects"
                  value={projects.length}
                  prefix={<ProjectOutlined style={{ color: "#3b82f6" }} />}
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Card variant="borderless" style={{ borderRadius: 12 }}>
                <Statistic
                  title="Issuances"
                  value={issuances.length}
                  prefix={<SafetyCertificateOutlined style={{ color: "#22c55e" }} />}
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Card variant="borderless" style={{ borderRadius: 12 }}>
                <Statistic
                  title="Orders"
                  value={orders.length}
                  prefix={<DollarOutlined style={{ color: "#f59e0b" }} />}
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Card variant="borderless" style={{ borderRadius: 12 }}>
                <Statistic
                  title="Deliveries"
                  value={deliveries.length}
                  prefix={<SendOutlined style={{ color: "#8b5cf6" }} />}
                />
              </Card>
            </Col>
          </Row>

          {/* Tabs */}
          <Card variant="borderless" style={{ borderRadius: 16 }}>
            <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
              {
                key: "projects",
                label: <span><ProjectOutlined /> Projects</span>,
                children: (
                  <Table
                    columns={projectColumns}
                    dataSource={projects}
                    rowKey="id"
                    pagination={{ pageSize: 10 }}
                    locale={{ emptyText: <Empty description="No projects found on Isometric" /> }}
                  />
                ),
              },
              {
                key: "issuances",
                label: <span><SafetyCertificateOutlined /> Issuances</span>,
                children: (
                  <Table
                    columns={issuanceColumns}
                    dataSource={issuances}
                    rowKey="id"
                    pagination={{ pageSize: 10 }}
                    locale={{ emptyText: <Empty description="No issuances found" /> }}
                  />
                ),
              },
              {
                key: "credits",
                label: <span><FileProtectOutlined /> Credit Batches</span>,
                children: (
                  <>
                    {creditBalance && (
                      <Row gutter={16} style={{ marginBottom: 16 }}>
                        <Col span={12}>
                          <Statistic
                            title="Active Credits"
                            value={creditBalance.total?.active_credits_total?.credits || 0}
                            suffix="credits"
                            valueStyle={{ color: "#22c55e" }}
                          />
                        </Col>
                        <Col span={12}>
                          <Statistic
                            title="Retired Credits"
                            value={creditBalance.total?.retired_credits_total?.credits || 0}
                            suffix="credits"
                            valueStyle={{ color: "#64748b" }}
                          />
                        </Col>
                      </Row>
                    )}
                    <Table
                      columns={creditBatchColumns}
                      dataSource={creditBatches}
                      rowKey="id"
                      pagination={{ pageSize: 10 }}
                      locale={{ emptyText: <Empty description="No credit batches found" /> }}
                    />
                  </>
                ),
              },
              {
                key: "orders",
                label: <span><DollarOutlined /> Orders</span>,
                children: (
                  <Table
                    columns={orderColumns}
                    dataSource={orders}
                    rowKey="id"
                    pagination={{ pageSize: 10 }}
                    locale={{ emptyText: <Empty description="No orders found" /> }}
                  />
                ),
              },
              {
                key: "deliveries",
                label: <span><SendOutlined /> Deliveries</span>,
                children: (
                  <Table
                    columns={deliveryColumns}
                    dataSource={deliveries}
                    rowKey="id"
                    pagination={{ pageSize: 10 }}
                    locale={{ emptyText: <Empty description="No deliveries found" /> }}
                  />
                ),
              },
              {
                key: "retirements",
                label: <span><HistoryOutlined /> Retirements</span>,
                children: (
                  <Table
                    columns={retirementColumns}
                    dataSource={retirements}
                    rowKey="id"
                    pagination={{ pageSize: 10 }}
                    locale={{ emptyText: <Empty description="No retirements found" /> }}
                  />
                ),
              },
              {
                key: "storage",
                label: <span><EnvironmentOutlined /> Storage Locations</span>,
                children: (
                  <div>
                    <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                      <Button type="primary" icon={<EnvironmentOutlined />} onClick={() => setShowCreateStorage(true)} style={{ borderRadius: 10, background: "#f97316", borderColor: "#f97316" }}>
                        Add Storage Location
                      </Button>
                    </div>
                    <Table
                      dataSource={storageLocations}
                      rowKey="id"
                      pagination={{ pageSize: 10 }}
                      locale={{ emptyText: <Empty description="No storage locations configured yet. Click 'Add Storage Location' to create one." /> }}
                      columns={[
                        { title: "Name", dataIndex: "display_name", key: "name", render: (t: string) => <Text strong>{t || "-"}</Text> },
                        { title: "Type", dataIndex: "type", key: "type", render: (t: string) => <Tag color="green">{t || "N/A"}</Tag> },
                        { title: "Latitude", dataIndex: "latitude", key: "lat" },
                        { title: "Longitude", dataIndex: "longitude", key: "lng" },
                        { title: "Status", dataIndex: "status", key: "status", render: (s: string) => <Tag color={s === "active" ? "success" : "default"}>{(s || "active").toUpperCase()}</Tag> },
                      ]}
                    />
                  </div>
                ),
              },
              {
                key: "sensors",
                label: <span><ThunderboltOutlined /> Sensors</span>,
                children: (
                  <div>
                    <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                      <Button type="primary" icon={<ThunderboltOutlined />} onClick={() => setShowCreateSensor(true)} style={{ borderRadius: 10, background: "#f97316", borderColor: "#f97316" }}>
                        Add Sensor
                      </Button>
                    </div>
                    <Table
                      dataSource={sensors}
                      rowKey="id"
                      pagination={{ pageSize: 10 }}
                      locale={{ emptyText: <Empty description="No sensors configured yet. Click 'Add Sensor' to create one." /> }}
                      columns={[
                        { title: "Name", dataIndex: "display_name", key: "name", render: (t: string) => <Text strong>{t || "-"}</Text> },
                        { title: "Type", dataIndex: "type", key: "type", render: (t: string) => <Tag color="purple">{t || "N/A"}</Tag> },
                        { title: "Status", dataIndex: "status", key: "status", render: (s: string) => <Tag color={s === "active" ? "success" : "default"}>{(s || "unknown").toUpperCase()}</Tag> },
                        { title: "Location", dataIndex: "measurement_location_id", key: "location", render: (id: string) => id ? <Text code style={{ fontSize: 11 }}>{id.slice(0, 12)}...</Text> : "-" },
                      ]}
                    />
                  </div>
                ),
              },
            ]} />
          </Card>
        </>
      )}

      {/* Connection Settings Modal */}
      <Modal
        title={
          <Space>
            <ApiOutlined />
            <span>Isometric Connection Settings</span>
          </Space>
        }
        open={showConnectionModal}
        onCancel={() => setShowConnectionModal(false)}
        footer={[
          <Button key="cancel" onClick={() => setShowConnectionModal(false)}>
            Cancel
          </Button>,
          <Button key="test" type="primary" loading={connecting} onClick={handleTestConnection} icon={<LinkOutlined />}>
            Test Connection
          </Button>,
        ]}
        width={560}
      >
        <Alert
          message="Isometric Sandbox Credentials"
          description="Enter your Access Token and Client Secret from your Isometric Team Settings page. These will be used to authenticate API calls."
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
        />

        <div style={{ marginBottom: 16 }}>
          <Text strong style={{ display: "block", marginBottom: 4 }}>
            <LockOutlined /> Access Token (Bearer Token)
          </Text>
          <Input.Password
            placeholder="Enter your Isometric access token"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            size="large"
          />
        </div>

        <div style={{ marginBottom: 16 }}>
          <Text strong style={{ display: "block", marginBottom: 4 }}>
            <LockOutlined /> Client Secret
          </Text>
          <Input.Password
            placeholder="Enter your Isometric client secret"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            size="large"
          />
        </div>

        <div style={{ marginBottom: 8 }}>
          <Text strong style={{ display: "block", marginBottom: 4 }}>Environment</Text>
          <Tag color={isometricEnv === "production" ? "green" : "blue"}>
            <ExperimentOutlined /> {isometricEnv === "production" ? "Production" : "Sandbox"}
          </Tag>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {" "}({isometricEnv === "production" ? "api.isometric.com" : "api.sandbox.isometric.com"})
          </Text>
        </div>

        {connectionInfo && (
          <Alert
            message={`Connected: ${connectionInfo.name}`}
            description={`Organisation ID: ${connectionInfo.id}`}
            type="success"
            showIcon
            style={{ marginTop: 16 }}
          />
        )}
      </Modal>

      {/* Project Detail Modal */}
      <Modal
        title={
          <Space>
            <ProjectOutlined />
            <span>Project Details</span>
          </Space>
        }
        open={!!selectedProject}
        onCancel={() => setSelectedProject(null)}
        footer={null}
        width={700}
      >
        {projectDetailLoading ? (
          <Spin />
        ) : selectedProject ? (
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Project ID">
              <Text code>{selectedProject.id}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="Name">{selectedProject.name}</Descriptions.Item>
            <Descriptions.Item label="Status">
              {getStatusTag(selectedProject.status)}
            </Descriptions.Item>
            <Descriptions.Item label="Pathway">
              {selectedProject.pathway ? (
                <Tag>{selectedProject.pathway.replace(/_/g, " ")}</Tag>
              ) : (
                "-"
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Location">
              {selectedProject.location
                ? `${selectedProject.location.country_name || ""} (${selectedProject.location.latitude?.toFixed(4)}, ${selectedProject.location.longitude?.toFixed(4)})`
                : "-"}
            </Descriptions.Item>
            <Descriptions.Item label="Supplier">
              {selectedProject.supplier?.name || selectedProject.supplier?.id || "-"}
            </Descriptions.Item>
            {selectedProject.crediting_periods?.length > 0 && (
              <Descriptions.Item label="Crediting Periods">
                {selectedProject.crediting_periods.map((cp: any, i: number) => (
                  <div key={i}>
                    {formatDate(cp.start)} - {formatDate(cp.end)}
                  </div>
                ))}
              </Descriptions.Item>
            )}
            {selectedProject.documents?.nodes?.length > 0 && (
              <Descriptions.Item label="Documents">
                {selectedProject.documents.nodes.map((doc: any, i: number) => (
                  <div key={i}>
                    <a href={doc.url} target="_blank" rel="noopener noreferrer">
                      {doc.name || doc.id}
                    </a>
                  </div>
                ))}
              </Descriptions.Item>
            )}
          </Descriptions>
        ) : null}
      </Modal>

      {/* Create Storage Location Modal */}
      <Modal
        title={<Space><EnvironmentOutlined /> Add Storage Location</Space>}
        open={showCreateStorage}
        onCancel={() => setShowCreateStorage(false)}
        footer={null}
        width={500}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target as HTMLFormElement);
            const body = {
              display_name: fd.get("name") as string,
              type: fd.get("type") as string || "geological_formation",
              latitude: parseFloat(fd.get("latitude") as string) || undefined,
              longitude: parseFloat(fd.get("longitude") as string) || undefined,
            };
            if (!body.display_name) { message.error("Name is required"); return; }
            setCreatingStorage(true);
            try {
              const pid = projects[0]?.id;
              if (!pid) { message.error("No project found to attach storage location to"); return; }
              await createIsometricStorageLocation(pid, body);
              message.success("Storage location created");
              setShowCreateStorage(false);
              loadDashboard();
            } catch (err: any) {
              message.error(err.message || "Failed to create storage location");
            } finally {
              setCreatingStorage(false);
            }
          }}
        >
          <div style={{ marginBottom: 12 }}>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Name *</Text>
            <Input name="name" placeholder="e.g. Injection Well A" size="large" />
          </div>
          <div style={{ marginBottom: 12 }}>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Type</Text>
            <Input name="type" placeholder="geological_formation" defaultValue="geological_formation" />
          </div>
          <Row gutter={12}>
            <Col span={12}>
              <div style={{ marginBottom: 12 }}>
                <Text strong style={{ display: "block", marginBottom: 4 }}>Latitude</Text>
                <Input name="latitude" placeholder="e.g. 51.5074" type="number" step="any" />
              </div>
            </Col>
            <Col span={12}>
              <div style={{ marginBottom: 12 }}>
                <Text strong style={{ display: "block", marginBottom: 4 }}>Longitude</Text>
                <Input name="longitude" placeholder="e.g. -0.1278" type="number" step="any" />
              </div>
            </Col>
          </Row>
          <div style={{ textAlign: "right", marginTop: 16 }}>
            <Button onClick={() => setShowCreateStorage(false)} style={{ marginRight: 8 }}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={creatingStorage} style={{ background: "#f97316", borderColor: "#f97316" }}>Create</Button>
          </div>
        </form>
      </Modal>

      {/* Create Sensor Modal */}
      <Modal
        title={<Space><ThunderboltOutlined /> Add Sensor</Space>}
        open={showCreateSensor}
        onCancel={() => setShowCreateSensor(false)}
        footer={null}
        width={500}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target as HTMLFormElement);
            const body = {
              display_name: fd.get("name") as string,
              type: fd.get("type") as string || "flow_meter",
              measurement_location_id: fd.get("location_id") as string || undefined,
            };
            if (!body.display_name) { message.error("Name is required"); return; }
            setCreatingSensor(true);
            try {
              await createIsometricSensor(body);
              message.success("Sensor created");
              setShowCreateSensor(false);
              loadDashboard();
            } catch (err: any) {
              message.error(err.message || "Failed to create sensor");
            } finally {
              setCreatingSensor(false);
            }
          }}
        >
          <div style={{ marginBottom: 12 }}>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Name *</Text>
            <Input name="name" placeholder="e.g. CO2 Flow Meter #1" size="large" />
          </div>
          <div style={{ marginBottom: 12 }}>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Type</Text>
            <Input name="type" placeholder="flow_meter" defaultValue="flow_meter" />
          </div>
          <div style={{ marginBottom: 12 }}>
            <Text strong style={{ display: "block", marginBottom: 4 }}>Storage Location ID (optional)</Text>
            <Input name="location_id" placeholder="Link to a storage location" />
            {storageLocations.length > 0 && (
              <div style={{ marginTop: 4, fontSize: 11, color: "#94a3b8" }}>
                Available: {storageLocations.map(sl => `${sl.display_name} (${sl.id?.slice(0,8)}...)`).join(", ")}
              </div>
            )}
          </div>
          <div style={{ textAlign: "right", marginTop: 16 }}>
            <Button onClick={() => setShowCreateSensor(false)} style={{ marginRight: 8 }}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={creatingSensor} style={{ background: "#f97316", borderColor: "#f97316" }}>Create</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default IsometricDashboard;
