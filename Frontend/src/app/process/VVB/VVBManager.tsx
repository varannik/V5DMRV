/**
 * VVBManager - Phase 4
 *
 * Native VVB directory + engagement lifecycle. Lets the user pick an
 * accredited VVB, record engagement status, attach the signed contract
 * (deep link to MinRV Documents), and drive the `vvb_engagement` and
 * `validation_report` lifecycle tasks.
 */

"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Card, Table, Tag, Button, Modal, Form, Input, Select, Typography, Space,
  message, Empty, Tooltip, Avatar, Timeline, Alert,
} from "antd";
import {
  TeamOutlined, PlusOutlined, MailOutlined, FileProtectOutlined,
  CheckCircleTwoTone, ClockCircleOutlined, SafetyCertificateOutlined,
  CloudSyncOutlined,
} from "@ant-design/icons";
import {
  getVVBDirectory, listVVBEngagements, requestVVBEngagement, updateVVBEngagement,
  selfAttestVVBEngagement, pushVVBEngagementToCertify,
} from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;

interface VVB {
  id: string;
  name: string;
  specialties: string[];
  contact_email?: string;
  region?: string;
  website?: string;
}

interface Engagement {
  id: string;
  vvb_name: string;
  vvb_id?: string;
  status: 'requested' | 'accepted' | 'in_progress' | 'completed' | 'declined';
  contract_document_id?: string | null;
  report_document_id?: string | null;
  contact_email?: string;
  created_at: string;
  updated_at?: string;
  isometric_engagement_id?: string | null;
  metadata?: {
    self_attested?: boolean;
    sandbox?: boolean;
    isometric_source_id?: string;
    certify_sync?: {
      synced?: boolean;
      reason?: string;
      error?: string;
      details?: any;
      uploadFailed?: boolean;
      uploadError?: string;
      isometricSourceId?: string | null;
      isometricProjectId?: string | null;
    };
  } | null;
}

const STATUS_COLORS: Record<string, string> = {
  requested: 'blue',
  accepted: 'cyan',
  in_progress: 'orange',
  completed: 'green',
  declined: 'red',
};

const VVBManager: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const effective = useMemo(
    () => projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : ''),
    [projectId],
  );

  const [directory, setDirectory] = useState<VVB[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedVVB, setSelectedVVB] = useState<VVB | null>(null);
  const [selfAttestOpen, setSelfAttestOpen] = useState(false);
  const [selfAttestSaving, setSelfAttestSaving] = useState(false);
  const [selfAttestNotes, setSelfAttestNotes] = useState('');
  const [form] = Form.useForm();

  const alreadyVerified = engagements.some(
    e => (e.status as any) === 'verified' || (e.status as any) === 'validated' || e.status === 'completed',
  );
  const hasSelfAttestation = engagements.some(e => (e.vvb_id as any) === 'vvb_minrv_self');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [dirRes, engRes] = await Promise.all([
        getVVBDirectory(),
        effective ? listVVBEngagements(effective) : Promise.resolve({ engagements: [] }),
      ]);
      setDirectory(dirRes?.vvbs || dirRes?.directory || []);
      setEngagements(engRes?.engagements || []);
    } catch (e: any) {
      message.error(e?.message || 'Failed to load VVB info');
    } finally {
      setLoading(false);
    }
  }, [effective]);

  useEffect(() => { load(); }, [load]);

  const openRequest = (vvb: VVB) => {
    setSelectedVVB(vvb);
    form.setFieldsValue({
      vvbName: vvb.name,
      contactEmail: vvb.contact_email,
      notes: '',
    });
    setModalOpen(true);
  };

  const submit = async () => {
    if (!effective) { message.warning('Select a project first'); return; }
    try {
      const values = await form.validateFields();
      await requestVVBEngagement({
        projectId: effective,
        vvbId: selectedVVB?.id,
        vvbName: values.vvbName,
        contactEmail: values.contactEmail,
        contactName: values.contactName,
        notes: values.notes,
      });
      message.success('Engagement request sent');
      setModalOpen(false);
      form.resetFields();
      load();
    } catch (e: any) {
      if (e?.errorFields) return;
      message.error(e?.message || 'Request failed');
    }
  };

  const setStatus = async (id: string, status: Engagement['status']) => {
    try {
      await updateVVBEngagement(id, { status });
      message.success(`Updated to ${status}`);
      load();
    } catch (e: any) {
      message.error(e?.message || 'Update failed');
    }
  };

  const [pushingId, setPushingId] = useState<string | null>(null);
  const retryCertifyPush = async (engagementId: string) => {
    setPushingId(engagementId);
    try {
      const res = await pushVVBEngagementToCertify(engagementId);
      if (res?.certifySync?.synced) {
        message.success(`Pushed to Isometric Certify (source ${String(res.certifySync.isometricSourceId || '').slice(0, 10)}…).`);
      } else if (res?.certifySync?.reason === 'no_isometric_mapping') {
        message.warning('This project is not mapped to an Isometric project. Map it in Project Setup → Registry Mapping, then retry.');
      } else {
        message.warning(res?.message || `Certify push failed (${res?.certifySync?.reason || 'unknown'}).`);
      }
      load();
    } catch (e: any) {
      message.error(e?.message || 'Push to Certify failed');
    } finally {
      setPushingId(null);
    }
  };

  const submitSelfAttest = async () => {
    if (!effective) { message.warning('Select a project first'); return; }
    setSelfAttestSaving(true);
    try {
      const res = await selfAttestVVBEngagement({
        projectId: effective,
        notes: selfAttestNotes || undefined,
        isSandbox: true,
      });
      if (res?.success) {
        const sync = res?.certifySync;
        if (sync?.synced) {
          message.success({
            content: `Self-attested and pushed to Isometric Certify (source ${String(sync.isometricSourceId || '').slice(0, 10)}…). VVB Review stage unblocked.`,
            duration: 6,
          });
        } else if (sync?.reason === 'no_isometric_mapping') {
          message.warning({
            content: 'Self-attested locally. Map this project to an Isometric project (Project Setup → Registry Mapping) to push the attestation to the Certify dashboard.',
            duration: 8,
          });
        } else {
          message.warning({
            content: `Self-attested locally. Certify push deferred (${sync?.reason || 'unknown'}) — will retry automatically.`,
            duration: 7,
          });
        }
        setSelfAttestOpen(false);
        setSelfAttestNotes('');
        load();
      } else {
        message.error(res?.message || 'Self-attestation failed');
      }
    } catch (e: any) {
      message.error(e?.message || 'Self-attestation failed');
    } finally {
      setSelfAttestSaving(false);
    }
  };

  const activeEngagement = engagements.find(
    e => e.status !== 'declined' && e.status !== 'completed',
  ) || engagements[0];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {/* Self-attest path — sandbox / admin-led verification without an
          external VVB. Only surfaced when the project is not already
          verified, to keep the real-world VVB path as the default. */}
      {!alreadyVerified && (
        <Card
          style={{
            background: 'linear-gradient(135deg, #fff7ed 0%, #ffe8d6 100%)',
            border: '1px solid #ff9a44',
          }}
        >
          <Space align="start" size={16} style={{ width: '100%' }}>
            <SafetyCertificateOutlined style={{ fontSize: 32, color: '#ff6b35', marginTop: 4 }} />
            <div style={{ flex: 1 }}>
              <Title level={5} style={{ marginTop: 0, marginBottom: 4 }}>
                Self-attest (admin / sandbox)
              </Title>
              <Paragraph style={{ marginBottom: 8, color: '#5b3a1a' }}>
                For sandbox or test projects — or when you hold direct Certify admin
                access and are performing an internal verification — you can
                self-attest this project without engaging an external VVB.
                MinRV will record a verified engagement under your name and unblock
                the VVB Review stage so you can proceed to GHG Statement and
                Submission.
              </Paragraph>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Do <strong>not</strong> use this for real production issuance — registries
                require an independent accredited VVB. The self-attestation is clearly
                labelled in the audit trail.
              </Text>
              <div style={{ marginTop: 12 }}>
                <Button
                  type="primary"
                  icon={<SafetyCertificateOutlined />}
                  onClick={() => setSelfAttestOpen(true)}
                  disabled={!effective || hasSelfAttestation}
                  style={{
                    background: 'linear-gradient(135deg, #ff9a44, #ff6b35)',
                    border: 'none',
                  }}
                >
                  {hasSelfAttestation ? 'Already self-attested' : 'Self-attest this project'}
                </Button>
              </div>
            </div>
          </Space>
        </Card>
      )}

      <Card
        title={<Space><TeamOutlined /><Title level={4} style={{ margin: 0 }}>VVB Directory</Title></Space>}
        loading={loading && directory.length === 0}
      >
        <Paragraph>
          Choose an accredited Validation & Verification Body (VVB) from the directory. A single request sends
          the engagement details to the VVB and starts MinRV's VVB Review stage. The engagement is tracked
          locally because Isometric's Certify API does not expose a public VVB engagement endpoint today.
        </Paragraph>
        <Table
          rowKey="id"
          size="middle"
          dataSource={directory}
          pagination={{ pageSize: 6 }}
          columns={[
            {
              title: 'VVB',
              dataIndex: 'name',
              render: (name: string) => (
                <Space>
                  <Avatar style={{ backgroundColor: '#ff9a44' }}>{(name || '?')[0]}</Avatar>
                  <strong>{name}</strong>
                </Space>
              ),
            },
            {
              title: 'Specialties',
              dataIndex: 'specialties',
              render: (s: string[]) => (
                <Space wrap>
                  {(s || []).slice(0, 4).map(t => <Tag key={t}>{t}</Tag>)}
                </Space>
              ),
            },
            { title: 'Region', dataIndex: 'region' },
            {
              title: 'Contact',
              dataIndex: 'contact_email',
              render: (e: string) => e ? <a href={`mailto:${e}`}><MailOutlined /> {e}</a> : '—',
            },
            {
              title: 'Action',
              render: (_: any, row: VVB) => (
                <Button type="primary" icon={<PlusOutlined />} onClick={() => openRequest(row)}>
                  Request engagement
                </Button>
              ),
            },
          ]}
          locale={{ emptyText: <Empty description="No VVBs in directory yet" /> }}
        />
      </Card>

      <Card
        title={<Space><FileProtectOutlined /><Title level={4} style={{ margin: 0 }}>Engagements for this project</Title></Space>}
      >
        {!effective && <Alert type="warning" message="Select a project to see engagements" />}
        {effective && engagements.length === 0 && (
          <Empty description="No engagements yet. Request a VVB above to begin VVB Review." />
        )}
        {engagements.map(eng => {
          const sync = eng.metadata?.certify_sync;
          const isoSourceId = eng.metadata?.isometric_source_id || eng.isometric_engagement_id;
          const selfAttested = eng.metadata?.self_attested || (eng.vvb_id as any) === 'vvb_minrv_self';
          const certifyTag = selfAttested
            ? (sync?.synced
                ? <Tag color="green">Synced to Certify</Tag>
                : sync?.reason === 'no_isometric_mapping'
                  ? <Tag color="gold">Not mapped to Isometric</Tag>
                  : <Tag color="orange">Certify push deferred</Tag>)
            : null;
          return (
          <Card key={eng.id} type="inner" style={{ marginBottom: 12 }}
            title={
              <Space wrap>
                <strong>{eng.vvb_name}</strong>
                <Tag color={STATUS_COLORS[eng.status]}>{eng.status.replace('_', ' ')}</Tag>
                {selfAttested && <Tag color="purple">Self-attested</Tag>}
                {certifyTag}
              </Space>
            }
            extra={
              <Space>
                {selfAttested && !sync?.synced && (
                  <Tooltip title={sync?.reason === 'no_isometric_mapping'
                    ? 'Map this project to an Isometric project first, then retry.'
                    : 'Retry pushing this attestation to the Isometric Certify dashboard.'}>
                    <Button
                      icon={<CloudSyncOutlined />}
                      loading={pushingId === eng.id}
                      onClick={() => retryCertifyPush(eng.id)}
                    >
                      Push to Certify
                    </Button>
                  </Tooltip>
                )}
                {eng.status === 'requested' && (
                  <Button onClick={() => setStatus(eng.id, 'accepted')}>Mark accepted</Button>
                )}
                {eng.status === 'accepted' && (
                  <Button onClick={() => setStatus(eng.id, 'in_progress')}>Start review</Button>
                )}
                {eng.status === 'in_progress' && (
                  <Button type="primary" icon={<CheckCircleTwoTone twoToneColor="#52c41a" />} onClick={() => setStatus(eng.id, 'completed')}>
                    Complete validation
                  </Button>
                )}
              </Space>
            }
          >
            <Space direction="vertical" style={{ width: '100%' }}>
              <Text type="secondary">Contact: {eng.contact_email || '—'}</Text>
              <Timeline
                items={[
                  { color: 'blue', children: <span>Requested <Text type="secondary">{new Date(eng.created_at).toLocaleString()}</Text></span> },
                  { color: eng.status === 'accepted' || eng.status === 'in_progress' || eng.status === 'completed' ? 'cyan' : 'gray',
                    children: 'VVB accepted' },
                  { color: eng.status === 'in_progress' || eng.status === 'completed' ? 'orange' : 'gray',
                    children: 'Validation in progress', dot: eng.status === 'in_progress' ? <ClockCircleOutlined /> : undefined },
                  { color: eng.status === 'completed' ? 'green' : 'gray',
                    children: 'Validation report issued' },
                ]}
              />

              {selfAttested && (
                <div
                  style={{
                    marginTop: 8, padding: 10, borderRadius: 6,
                    background: sync?.synced ? '#f6ffed' : '#fffbe6',
                    border: `1px solid ${sync?.synced ? '#b7eb8f' : '#ffe58f'}`,
                  }}
                >
                  <Space direction="vertical" size={4} style={{ width: '100%' }}>
                    <Space>
                      <strong>Isometric Certify sync:</strong>
                      {sync?.synced
                        ? <Tag color="green">Synced</Tag>
                        : sync?.reason === 'no_isometric_mapping'
                          ? <Tag color="gold">Project not mapped</Tag>
                          : <Tag color="orange">Deferred</Tag>}
                    </Space>
                    {sync?.synced && isoSourceId && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        Certify source ID: <code>{isoSourceId}</code>
                        {sync?.isometricProjectId && <> · Isometric project: <code>{sync.isometricProjectId}</code></>}
                      </Text>
                    )}
                    {!sync?.synced && sync?.reason === 'no_isometric_mapping' && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        Map this MinRV project to an Isometric project (Project Setup → Registry Mapping) and re-run the sync to push this attestation to the Certify dashboard.
                      </Text>
                    )}
                    {!sync?.synced && sync?.reason && sync?.reason !== 'no_isometric_mapping' && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        Reason: {sync.reason}{sync?.error ? ` — ${sync.error}` : ''}.
                        MinRV will retry on the next sync cycle.
                      </Text>
                    )}
                  </Space>
                </div>
              )}
            </Space>
          </Card>
          );
        })}
      </Card>

      <Modal
        open={modalOpen}
        title={`Request engagement: ${selectedVVB?.name || ''}`}
        onCancel={() => { setModalOpen(false); form.resetFields(); }}
        onOk={submit}
        okText="Send request"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="vvbName" label="VVB" rules={[{ required: true }]}>
            <Input disabled />
          </Form.Item>
          <Form.Item name="contactName" label="Your primary contact">
            <Input placeholder="VVB contact person" />
          </Form.Item>
          <Form.Item name="contactEmail" label="Contact email" rules={[{ type: 'email' }]}>
            <Input placeholder="partner@vvb.com" />
          </Form.Item>
          <Form.Item name="notes" label="Notes for the VVB">
            <Input.TextArea rows={4} placeholder="Scope, methodology version, monitoring period, etc." />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={selfAttestOpen}
        title={<Space><SafetyCertificateOutlined style={{ color: '#ff6b35' }} /> Self-attest this project</Space>}
        onCancel={() => setSelfAttestOpen(false)}
        onOk={submitSelfAttest}
        okText="Yes, self-attest"
        okButtonProps={{
          loading: selfAttestSaving,
          style: { background: 'linear-gradient(135deg, #ff9a44, #ff6b35)', border: 'none' },
        }}
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Alert
            type="warning"
            showIcon
            message="Only for sandbox / admin-led verifications"
            description={
              <div>
                This creates a <strong>verified</strong> engagement record under
                “MinRV Admin – Self-Attestation” and marks the VVB Review stage
                complete. Real production issuance to a registry will still
                require an independent accredited VVB. The attestation is kept
                in the audit trail with your email and the current timestamp.
              </div>
            }
          />
          <div>
            <Text strong>Optional reviewer note</Text>
            <Input.TextArea
              rows={3}
              value={selfAttestNotes}
              onChange={(e) => setSelfAttestNotes(e.target.value)}
              placeholder="e.g. Sandbox run-through — credits eligibility check by admin, no external VVB required."
              style={{ marginTop: 6 }}
            />
          </div>
        </Space>
      </Modal>
    </Space>
  );
};

export default VVBManager;
