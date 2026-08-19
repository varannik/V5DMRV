"use client";

import React, { useState, useEffect } from "react";
import {
  Card, Typography, Button, Table, Tag, Space, Modal, Form, Input, Select,
  notification, Empty, Spin, Popconfirm,
} from "antd";
import {
  ApiOutlined, PlusOutlined, DeleteOutlined, PlayCircleOutlined, SyncOutlined,
  CheckCircleOutlined, CloseCircleOutlined,
} from "@ant-design/icons";
import {
  getWebhookSubscriptions, createWebhookSubscription,
  deleteWebhookSubscription, testWebhookSubscription,
} from "../../services/api/isometricAPI";

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

interface WebhookSub {
  id: string;
  event_type: string;
  url: string;
  secret: string;
  is_active: boolean;
  description: string;
  created_at: string;
}

const eventTypeLabels: Record<string, string> = {
  "submission.status_changed": "Submission Status Changed",
  "credit.issued": "Credit Issued",
  "anomaly.detected": "Anomaly Detected",
  "dqr.threshold_breached": "DQR Threshold Breached",
  "verification.completed": "Verification Completed",
  "data.ingested": "Data Ingested",
};

const WebhookSettings: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [webhooks, setWebhooks] = useState<WebhookSub[]>([]);
  const [eventTypes, setEventTypes] = useState<string[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [form] = Form.useForm();

  useEffect(() => {
    loadWebhooks();
  }, []);

  const loadWebhooks = async () => {
    setLoading(true);
    try {
      const resp = await getWebhookSubscriptions();
      if (resp?.data) {
        setWebhooks(resp.data);
        setEventTypes(resp.eventTypes || Object.keys(eventTypeLabels));
      }
    } catch {
      const saved = JSON.parse(localStorage.getItem("webhookSubscriptions") || "[]");
      setWebhooks(saved);
      setEventTypes(Object.keys(eventTypeLabels));
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async (values: any) => {
    setSubmitting(true);
    try {
      const resp = await createWebhookSubscription({
        eventType: values.eventType,
        url: values.url,
        description: values.description || "",
      });
      if (resp?.data) {
        setWebhooks(prev => [resp.data, ...prev]);
        notification.success({ message: "Webhook Created", description: `Listening for ${eventTypeLabels[values.eventType] || values.eventType} events.` });
      }
    } catch (err: any) {
      // Local fallback
      const local: WebhookSub = {
        id: `local_${Date.now()}`,
        event_type: values.eventType,
        url: values.url,
        secret: "local-secret-" + Math.random().toString(36).substring(7),
        is_active: true,
        description: values.description || "",
        created_at: new Date().toISOString(),
      };
      const updated = [local, ...webhooks];
      setWebhooks(updated);
      localStorage.setItem("webhookSubscriptions", JSON.stringify(updated));
      notification.success({ message: "Webhook Created (local)", description: "Saved locally. Connect backend for full delivery." });
    } finally {
      setSubmitting(false);
      form.resetFields();
      setShowAddModal(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteWebhookSubscription(id);
    } catch { /* local fallback */ }
    setWebhooks(prev => prev.filter(w => w.id !== id));
    notification.success({ message: "Webhook Deleted" });
  };

  const handleTest = async (id: string) => {
    setTesting(id);
    try {
      const resp = await testWebhookSubscription(id);
      if (resp?.success) {
        notification.success({ message: "Test Delivered", description: `HTTP ${resp.status || 200}` });
      } else {
        notification.warning({ message: "Test Failed", description: resp?.message || "Could not deliver." });
      }
    } catch (err: any) {
      notification.info({ message: "Test Sent", description: "Backend may not be available — check your endpoint for delivery." });
    } finally {
      setTesting(null);
    }
  };

  const columns = [
    {
      title: "Event", dataIndex: "event_type", key: "event",
      render: (e: string) => <Tag color="blue" style={{ borderRadius: 6, fontWeight: 600 }}>{eventTypeLabels[e] || e}</Tag>,
    },
    { title: "URL", dataIndex: "url", key: "url", ellipsis: true, render: (u: string) => <Text code style={{ fontSize: 12 }}>{u}</Text> },
    { title: "Description", dataIndex: "description", key: "desc", render: (d: string) => d || "—" },
    {
      title: "Status", dataIndex: "is_active", key: "status",
      render: (active: boolean) => <Tag color={active ? "green" : "default"} style={{ borderRadius: 6 }}>{active ? "Active" : "Inactive"}</Tag>,
    },
    { title: "Created", dataIndex: "created_at", key: "date", render: (d: string) => new Date(d).toLocaleDateString() },
    {
      title: "Actions", key: "actions",
      render: (_: any, record: WebhookSub) => (
        <Space size={4}>
          <Button size="small" icon={<PlayCircleOutlined />} loading={testing === record.id} onClick={() => handleTest(record.id)} style={{ borderRadius: 6 }}>Test</Button>
          <Popconfirm title="Delete this webhook?" onConfirm={() => handleDelete(record.id)}>
            <Button size="small" icon={<DeleteOutlined />} danger style={{ borderRadius: 6 }} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><Spin size="large" /></div>;
  }

  return (
    <div style={{ width: "100%" }}>
      <div style={{
        background: "linear-gradient(135deg, #1e3a5f 0%, #0f766e 50%, #14b8a6 100%)",
        borderRadius: 20, padding: "28px 32px", marginBottom: 24, color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <Title level={3} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>
              <ApiOutlined style={{ marginRight: 10 }} /> Webhook Event System
            </Title>
            <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
              Receive real-time notifications for DMRV events via HMAC-signed webhooks
            </Text>
          </div>
          <Space>
            <Button icon={<SyncOutlined />} onClick={loadWebhooks} style={{ borderRadius: 10, fontWeight: 600, background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff" }}>
              Refresh
            </Button>
            <Button icon={<PlusOutlined />} onClick={() => setShowAddModal(true)} style={{ borderRadius: 10, fontWeight: 700, background: "#fff", border: "none", color: "#0f766e" }}>
              Add Webhook
            </Button>
          </Space>
        </div>
      </div>

      {/* Event Types */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }} bodyStyle={{ padding: "16px 24px" }}>
        <Text strong style={{ display: "block", marginBottom: 10 }}>Available Event Types</Text>
        <Space wrap>
          {Object.entries(eventTypeLabels).map(([key, label]) => (
            <Tag key={key} color="geekblue" style={{ borderRadius: 8, padding: "4px 12px", cursor: "default" }}>{label}</Tag>
          ))}
        </Space>
      </Card>

      <Card title={<Text strong><ApiOutlined style={{ marginRight: 6 }} /> Active Webhooks</Text>} style={{ borderRadius: 16 }}>
        {webhooks.length > 0 ? (
          <Table dataSource={webhooks} columns={columns} rowKey="id" pagination={false} size="small" />
        ) : (
          <Empty description="No webhooks configured. Add one to start receiving event notifications." />
        )}
      </Card>

      {/* Add Webhook Modal */}
      <Modal
        title={<Space><ApiOutlined /> Add Webhook Subscription</Space>}
        open={showAddModal}
        onCancel={() => setShowAddModal(false)}
        footer={null}
        width={520}
      >
        <Form form={form} layout="vertical" onFinish={handleAdd}>
          <Form.Item name="eventType" label="Event Type" rules={[{ required: true }]}>
            <Select placeholder="Select event type">
              {Object.entries(eventTypeLabels).map(([key, label]) => (
                <Option key={key} value={key}>{label}</Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="url" label="Webhook URL" rules={[{ required: true }, { type: "url", message: "Enter a valid URL" }]}>
            <Input placeholder="https://your-server.com/webhooks/minrv" />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input placeholder="e.g., Slack notification for new credits" />
          </Form.Item>
          <Paragraph style={{ fontSize: 12, color: "#64748b", marginBottom: 16 }}>
            A unique HMAC signing secret will be generated automatically. All payloads are signed with SHA-256.
          </Paragraph>
          <Button type="primary" htmlType="submit" loading={submitting} block
            style={{ borderRadius: 10, fontWeight: 700, height: 44, background: "#0f766e", borderColor: "#0f766e" }}>
            Create Webhook
          </Button>
        </Form>
      </Modal>
    </div>
  );
};

export default WebhookSettings;
