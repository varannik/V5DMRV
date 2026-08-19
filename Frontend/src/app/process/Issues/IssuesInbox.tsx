/**
 * IssuesInbox - Phase 5
 *
 * Mirrors Certify's "Log of issues" inside MinRV. Issues arrive via the
 * webhook + registry_issues table and are also createable locally. Replies
 * post back to Certify when the API exposes it; otherwise the reply is
 * kept in MinRV and the user is offered a Certify deep link.
 */

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Card, List, Tag, Typography, Space, Input, Button, Modal, Form, Select,
  Badge, Empty, message, Avatar, Divider, Alert, Tabs,
} from "antd";
import {
  InboxOutlined, PlusOutlined, SendOutlined, CheckOutlined,
  ExclamationCircleTwoTone, MessageOutlined,
} from "@ant-design/icons";
import {
  listIssues, createIssue, replyToIssue, resolveIssue,
} from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

interface IssueReply {
  id: string;
  author: string;
  body: string;
  created_at: string;
}

interface Issue {
  id: string;
  project_id: string;
  isometric_issue_id?: string | null;
  title: string;
  body?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'pending_reply' | 'resolved' | 'rejected';
  stage?: string | null;
  related_task_key?: string | null;
  author?: string;
  created_at: string;
  updated_at?: string;
  replies?: IssueReply[];
}

const SEVERITY_COLORS: Record<string, string> = {
  low: 'blue',
  medium: 'gold',
  high: 'orange',
  critical: 'red',
};

const STATUS_COLORS: Record<string, string> = {
  open: 'red',
  pending_reply: 'orange',
  resolved: 'green',
  rejected: 'default',
};

const IssuesInbox: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const effective = useMemo(
    () => projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : ''),
    [projectId],
  );

  const [issues, setIssues] = useState<Issue[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Issue | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    if (!effective) { setLoading(false); return; }
    setLoading(true);
    try {
      const res = await listIssues(effective, filter === 'all' ? undefined : filter);
      setIssues(res?.issues || []);
    } catch (e: any) {
      message.error(e?.message || 'Failed to load issues');
    } finally {
      setLoading(false);
    }
  }, [effective, filter]);

  useEffect(() => { load(); }, [load]);

  const openCounts = useMemo(() => {
    const open = issues.filter(i => i.status === 'open' || i.status === 'pending_reply').length;
    const critical = issues.filter(i => i.severity === 'critical' && i.status !== 'resolved').length;
    return { open, critical, total: issues.length };
  }, [issues]);

  const doCreate = async () => {
    if (!effective) return;
    try {
      const values = await form.validateFields();
      await createIssue({ projectId: effective, ...values });
      message.success('Issue created');
      setModalOpen(false);
      form.resetFields();
      load();
    } catch (e: any) {
      if (e?.errorFields) return;
      message.error(e?.message || 'Create failed');
    }
  };

  const doReply = async () => {
    if (!selected || !replyBody.trim()) return;
    try {
      await replyToIssue(selected.id, replyBody.trim());
      message.success('Reply sent');
      setReplyBody('');
      await load();
      setSelected(s => s ? { ...s, status: 'pending_reply' } : null);
    } catch (e: any) {
      message.error(e?.message || 'Reply failed');
    }
  };

  const doResolve = async (id: string) => {
    try {
      await resolveIssue(id);
      message.success('Issue resolved');
      load();
    } catch (e: any) {
      message.error(e?.message || 'Resolve failed');
    }
  };

  if (!effective) return <Alert type="warning" message="Select a project to view its issues log." />;

  return (
    <Card
      title={
        <Space>
          <InboxOutlined />
          <Title level={4} style={{ margin: 0 }}>Issues log</Title>
          <Badge count={openCounts.open} style={{ backgroundColor: '#ff4d4f' }} />
          {openCounts.critical > 0 && <Tag color="red" icon={<ExclamationCircleTwoTone twoToneColor="#ff4d4f" />}>{openCounts.critical} critical</Tag>}
        </Space>
      }
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
          Raise issue
        </Button>
      }
      loading={loading && issues.length === 0}
    >
      <Tabs
        activeKey={filter}
        onChange={setFilter}
        items={[
          { key: 'all', label: `All (${issues.length})` },
          { key: 'open', label: `Open (${openCounts.open})` },
          { key: 'pending_reply', label: 'Pending reply' },
          { key: 'resolved', label: 'Resolved' },
        ]}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 16, marginTop: 12 }}>
        <List
          size="small"
          dataSource={issues}
          locale={{ emptyText: <Empty description="No issues" /> }}
          renderItem={issue => (
            <List.Item
              onClick={() => setSelected(issue)}
              style={{
                cursor: 'pointer',
                background: selected?.id === issue.id ? 'rgba(255,154,68,0.08)' : undefined,
                padding: 12, borderRadius: 8,
              }}
            >
              <List.Item.Meta
                avatar={<Avatar style={{ backgroundColor: '#ff9a44' }}>{(issue.author || '?')[0]}</Avatar>}
                title={
                  <Space size={6} wrap>
                    <strong>{issue.title}</strong>
                    <Tag color={SEVERITY_COLORS[issue.severity]}>{issue.severity}</Tag>
                    <Tag color={STATUS_COLORS[issue.status]}>{issue.status.replace('_', ' ')}</Tag>
                  </Space>
                }
                description={
                  <Space size={6}>
                    {issue.stage && <Tag>{issue.stage}</Tag>}
                    <Text type="secondary">{new Date(issue.created_at).toLocaleString()}</Text>
                  </Space>
                }
              />
            </List.Item>
          )}
        />

        <Card type="inner" style={{ minHeight: 300 }}>
          {!selected && <Empty description="Select an issue to view the thread" />}
          {selected && (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Space size={6} wrap>
                <Title level={5} style={{ margin: 0 }}>{selected.title}</Title>
                <Tag color={SEVERITY_COLORS[selected.severity]}>{selected.severity}</Tag>
                <Tag color={STATUS_COLORS[selected.status]}>{selected.status}</Tag>
                {selected.isometric_issue_id && <Tag color="blue">Certify #{selected.isometric_issue_id.slice(0, 6)}</Tag>}
              </Space>
              <Paragraph style={{ whiteSpace: 'pre-wrap' }}>{selected.body || <Text type="secondary">(no body)</Text>}</Paragraph>
              <Divider style={{ margin: '8px 0' }} />
              <Title level={5} style={{ margin: 0 }}><MessageOutlined /> Thread</Title>
              {(selected.replies || []).length === 0 && <Text type="secondary">No replies yet.</Text>}
              {(selected.replies || []).map(r => (
                <Card key={r.id} size="small" style={{ background: 'rgba(0,0,0,0.02)' }}>
                  <Space direction="vertical" size={2} style={{ width: '100%' }}>
                    <Space>
                      <strong>{r.author}</strong>
                      <Text type="secondary">{new Date(r.created_at).toLocaleString()}</Text>
                    </Space>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{r.body}</div>
                  </Space>
                </Card>
              ))}

              {selected.status !== 'resolved' && (
                <>
                  <TextArea
                    rows={3}
                    placeholder="Write a reply…"
                    value={replyBody}
                    onChange={e => setReplyBody(e.target.value)}
                  />
                  <Space>
                    <Button type="primary" icon={<SendOutlined />} onClick={doReply} disabled={!replyBody.trim()}>
                      Send reply
                    </Button>
                    <Button icon={<CheckOutlined />} onClick={() => doResolve(selected.id)}>
                      Mark resolved
                    </Button>
                  </Space>
                </>
              )}
            </Space>
          )}
        </Card>
      </div>

      <Modal
        open={modalOpen}
        title="Raise a new issue"
        onCancel={() => { setModalOpen(false); form.resetFields(); }}
        onOk={doCreate}
        okText="Create"
      >
        <Form form={form} layout="vertical" initialValues={{ severity: 'medium' }}>
          <Form.Item name="title" label="Title" rules={[{ required: true }]}>
            <Input placeholder="Brief summary" />
          </Form.Item>
          <Form.Item name="body" label="Details">
            <TextArea rows={4} placeholder="Describe the issue and any evidence" />
          </Form.Item>
          <Form.Item name="severity" label="Severity">
            <Select options={['low', 'medium', 'high', 'critical'].map(v => ({ value: v, label: v }))} />
          </Form.Item>
          <Form.Item name="stage" label="Related stage">
            <Select
              allowClear
              options={['draft', 'pre_screen', 'vvb_review', 'validated', 'awaiting_verification', 'verified', 'issued']
                .map(v => ({ value: v, label: v.replace('_', ' ') }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
};

export default IssuesInbox;
