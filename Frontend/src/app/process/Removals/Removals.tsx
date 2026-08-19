'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Card, Table, Modal, Button, Tag, Statistic, Row, Col,
  Empty, Spin, message, Popconfirm, Alert,
  Space, Typography, Descriptions, Badge, Tooltip,
} from 'antd';
import {
  DeleteOutlined, EyeOutlined, ReloadOutlined,
  CheckCircleOutlined, ClockCircleOutlined, FileTextOutlined,
  ExperimentOutlined, ArrowRightOutlined, WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  getIsometricRemovals,
  deleteIsometricRemoval,
} from '@/app/services/api/isometricAPI';
import { useAppContext } from '@/context/AppContext';

const { Title, Text } = Typography;

const STATUS_COLOR: Record<string, string> = {
  draft: 'blue',
  submitted: 'orange',
  verified: 'green',
};

function deriveStatus(removal: any): 'draft' | 'submitted' | 'verified' {
  if (!removal.ghg_statement_id) return 'draft';
  return 'submitted';
}

const cardStyle: React.CSSProperties = {
  borderRadius: 20,
  boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
  border: 'none',
};

const headerLabelStyle: React.CSSProperties = {
  fontWeight: 800,
  letterSpacing: '0.06em',
  textTransform: 'uppercase' as const,
  fontSize: 11,
  color: '#64748b',
};

const orangeGradient: React.CSSProperties = {
  background: 'linear-gradient(135deg, #f97316, #fb923c)',
  border: 'none',
  color: '#fff',
  fontWeight: 700,
  borderRadius: 12,
};

export default function Removals() {
  const { setCurrent } = useAppContext();
  const [messageApi, contextHolder] = message.useMessage();

  const [removals, setRemovals] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedRemoval, setSelectedRemoval] = useState<any>(null);

  // ---------------------------------------------------------------------------
  // Sync to localStorage so DQR and downstream pages can read removal data
  // ---------------------------------------------------------------------------
  const syncRemovalsToLocalStorage = useCallback((nodes: any[]) => {
    try {
      const pid = localStorage.getItem('isometricProjectId') || '';
      if (!pid) return;
      localStorage.setItem(`removals:${pid}`, JSON.stringify(nodes));
      const totalNetKg = nodes.reduce((sum: number, r: any) => sum + (Number(r.co2e_net_removed_kg) || 0), 0);
      localStorage.setItem(`removals:totalNetKg:${pid}`, String(totalNetKg));
    } catch { /* localStorage full or unavailable */ }
  }, []);

  // ---------------------------------------------------------------------------
  // Load removals from Isometric
  // ---------------------------------------------------------------------------
  const loadRemovals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getIsometricRemovals();
      const nodes = res?.data?.nodes ?? res?.nodes ?? (Array.isArray(res?.data) ? res.data : []);
      setRemovals(nodes);
      syncRemovalsToLocalStorage(nodes);
    } catch (err: any) {
      messageApi.error(err?.message || 'Failed to load removals');
    } finally {
      setLoading(false);
    }
  }, [messageApi, syncRemovalsToLocalStorage]);

  useEffect(() => {
    loadRemovals();
  }, [loadRemovals]);

  // ---------------------------------------------------------------------------
  // Delete a draft removal
  // ---------------------------------------------------------------------------
  const handleDelete = async (removalId: string) => {
    try {
      await deleteIsometricRemoval(removalId);
      messageApi.success('Removal deleted');
      loadRemovals();
    } catch (err: any) {
      messageApi.error(err?.message || 'Failed to delete removal');
    }
  };

  // ---------------------------------------------------------------------------
  // Stats
  // ---------------------------------------------------------------------------
  const stats = {
    total: removals.length,
    draft: removals.filter(r => deriveStatus(r) === 'draft').length,
    submitted: removals.filter(r => deriveStatus(r) === 'submitted').length,
    withCo2e: removals.filter(r => r.co2e_net_removed_kg != null && r.co2e_net_removed_kg > 0).length,
  };

  const totalNetKg = removals.reduce((s, r) => s + (Number(r.co2e_net_removed_kg) || 0), 0);
  const totalGrossKg = removals.reduce((s, r) => s + (Number(r.co2e_net_removed_without_discount_kg) || 0), 0);

  // ---------------------------------------------------------------------------
  // Table columns — Isometric API compliant field names
  // ---------------------------------------------------------------------------
  const columns = [
    {
      title: <span style={headerLabelStyle}>ID</span>,
      dataIndex: 'id',
      key: 'id',
      width: 140,
      render: (id: string) => (
        <Tooltip title={id}>
          <Text copyable={{ text: id }} style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {id?.slice(0, 12)}...
          </Text>
        </Tooltip>
      ),
    },
    {
      title: <span style={headerLabelStyle}>Status</span>,
      key: 'status',
      width: 110,
      render: (_: any, record: any) => {
        const status = deriveStatus(record);
        return (
          <Badge
            color={STATUS_COLOR[status] || 'default'}
            text={
              <Tag
                color={STATUS_COLOR[status] || 'default'}
                style={{ borderRadius: 8, textTransform: 'capitalize', fontWeight: 600 }}
              >
                {status}
              </Tag>
            }
          />
        );
      },
    },
    {
      title: <span style={headerLabelStyle}>Period</span>,
      key: 'period',
      width: 200,
      render: (_: any, record: any) => (
        <Text style={{ fontSize: 12 }}>
          {record.started_on ? dayjs(record.started_on).format('MMM D, YYYY') : '—'}
          {' → '}
          {record.completed_on ? dayjs(record.completed_on).format('MMM D, YYYY') : '—'}
        </Text>
      ),
    },
    {
      title: <span style={headerLabelStyle}>Net CO₂e (kg)</span>,
      key: 'net_co2e',
      width: 150,
      align: 'right' as const,
      render: (_: any, record: any) => {
        const val = record.co2e_net_removed_kg;
        return val != null ? (
          <Text strong style={{ color: '#16a34a' }}>
            {Number(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </Text>
        ) : (
          <Text type="secondary">Pending</Text>
        );
      },
    },
    {
      title: <span style={headerLabelStyle}>Gross CO₂e (kg)</span>,
      key: 'gross_co2e',
      width: 150,
      align: 'right' as const,
      render: (_: any, record: any) => {
        const val = record.co2e_net_removed_without_discount_kg;
        return val != null ? (
          <Text strong style={{ color: '#3b82f6' }}>
            {Number(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </Text>
        ) : (
          <Text type="secondary">—</Text>
        );
      },
    },
    {
      title: <span style={headerLabelStyle}>Ref</span>,
      dataIndex: 'supplier_reference_id',
      key: 'ref',
      width: 140,
      render: (ref: string) => ref ? (
        <Tooltip title={ref}>
          <Text style={{ fontFamily: 'monospace', fontSize: 11 }}>{ref.slice(0, 18)}...</Text>
        </Tooltip>
      ) : '—',
    },
    {
      title: <span style={headerLabelStyle}>Actions</span>,
      key: 'actions',
      width: 120,
      render: (_: any, record: any) => (
        <Space>
          <Tooltip title="View details">
            <Button
              type="text"
              icon={<EyeOutlined />}
              onClick={() => { setSelectedRemoval(record); setDetailOpen(true); }}
            />
          </Tooltip>
          {deriveStatus(record) === 'draft' && (
            <Popconfirm
              title="Delete this draft removal?"
              onConfirm={() => handleDelete(record.id)}
              okText="Delete"
              okButtonProps={{ danger: true }}
            >
              <Tooltip title="Delete">
                <Button type="text" danger icon={<DeleteOutlined />} />
              </Tooltip>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1400, margin: '0 auto' }}>
      {contextHolder}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 28 }}>
        <div>
          <Title level={3} style={{ margin: 0, fontWeight: 800, letterSpacing: '-0.02em' }}>
            <ExperimentOutlined style={{ marginRight: 10, color: '#f97316' }} />
            Removals
          </Title>
          <Text type="secondary" style={{ fontSize: 14, marginTop: 4, display: 'block' }}>
            View and manage carbon removal entries synced from the Carbon Accounting page via Isometric Certify.
          </Text>
        </div>
        <Button
          icon={<ReloadOutlined />}
          onClick={loadRemovals}
          style={{ borderRadius: 12 }}
        >
          Refresh
        </Button>
      </div>

      {/* Info banner */}
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 20, borderRadius: 12 }}
        message="Removals are created automatically when you push data from the Carbon Accounting page."
      />

      {/* Stats Row */}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        {[
          { label: 'Total Removals', value: stats.total, icon: <FileTextOutlined />, color: '#6366f1' },
          { label: 'Draft', value: stats.draft, icon: <ClockCircleOutlined />, color: '#3b82f6' },
          { label: 'In GHG Statement', value: stats.submitted, icon: <WarningOutlined />, color: '#f97316' },
          { label: 'With CO₂e', value: stats.withCo2e, icon: <CheckCircleOutlined />, color: '#16a34a' },
        ].map(s => (
          <Col xs={12} sm={6} key={s.label}>
            <Card style={cardStyle} bodyStyle={{ padding: '16px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 40, height: 40, borderRadius: 12,
                    background: `${s.color}14`, display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    fontSize: 18, color: s.color,
                  }}
                >
                  {s.icon}
                </div>
                <Statistic
                  title={<span style={headerLabelStyle}>{s.label}</span>}
                  value={s.value}
                  valueStyle={{ fontWeight: 800, fontSize: 22, lineHeight: 1 }}
                />
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      {/* Totals summary */}
      {removals.length > 0 && (
        <Card style={{ ...cardStyle, marginBottom: 24 }} bodyStyle={{ padding: '16px 24px' }}>
          <Row gutter={32}>
            <Col>
              <Text type="secondary" style={{ fontSize: 12 }}>Total Net CO₂e Removed</Text>
              <div style={{ fontWeight: 800, fontSize: 20, color: '#16a34a' }}>
                {totalNetKg.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg
              </div>
            </Col>
            <Col>
              <Text type="secondary" style={{ fontSize: 12 }}>Total Gross CO₂e (no discount)</Text>
              <div style={{ fontWeight: 800, fontSize: 20, color: '#3b82f6' }}>
                {totalGrossKg.toLocaleString(undefined, { maximumFractionDigits: 2 })} kg
              </div>
            </Col>
          </Row>
        </Card>
      )}

      {/* Removals Table */}
      <Card
        style={cardStyle}
        title={
          <span style={{ ...headerLabelStyle, fontSize: 13 }}>
            Removal Entries
          </span>
        }
      >
        <Table
          dataSource={removals}
          columns={columns}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (t) => `${t} removals` }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No removals yet. Push removal data from the Carbon Accounting page to create entries."
              />
            ),
          }}
          scroll={{ x: 900 }}
          style={{ borderRadius: 16, overflow: 'hidden' }}
        />
      </Card>

      {/* Continue Button */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 24 }}>
        <Button
          type="primary"
          size="large"
          icon={<ArrowRightOutlined />}
          style={{ ...orangeGradient, height: 48, paddingInline: 32, fontSize: 15 }}
          onClick={() => setCurrent(7)}
        >
          Continue to Verification
        </Button>
      </div>

      {/* ================================================================== */}
      {/* Removal Detail Modal                                               */}
      {/* ================================================================== */}
      <Modal
        open={detailOpen}
        title={
          <span style={{ fontWeight: 800, fontSize: 18 }}>
            <EyeOutlined style={{ marginRight: 8, color: '#f97316' }} />
            Removal Detail
          </span>
        }
        onCancel={() => { setDetailOpen(false); setSelectedRemoval(null); }}
        footer={
          <Button onClick={() => setDetailOpen(false)} style={{ borderRadius: 12 }}>
            Close
          </Button>
        }
        width={700}
        destroyOnClose
      >
        {selectedRemoval ? (() => {
          const status = deriveStatus(selectedRemoval);
          return (
            <div>
              <Descriptions bordered column={1} size="small" style={{ marginBottom: 20 }}>
                <Descriptions.Item label={<span style={headerLabelStyle}>ID</span>}>
                  <Text copyable style={{ fontFamily: 'monospace', fontSize: 12 }}>
                    {selectedRemoval.id}
                  </Text>
                </Descriptions.Item>
                <Descriptions.Item label={<span style={headerLabelStyle}>Status</span>}>
                  <Tag
                    color={STATUS_COLOR[status] || 'default'}
                    style={{ borderRadius: 8, fontWeight: 600, textTransform: 'capitalize' }}
                  >
                    {status}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label={<span style={headerLabelStyle}>Supplier Ref</span>}>
                  <Text copyable style={{ fontFamily: 'monospace', fontSize: 12 }}>
                    {selectedRemoval.supplier_reference_id || '—'}
                  </Text>
                </Descriptions.Item>
                <Descriptions.Item label={<span style={headerLabelStyle}>Period</span>}>
                  {selectedRemoval.started_on
                    ? dayjs(selectedRemoval.started_on).format('MMM D, YYYY')
                    : '—'}
                  {' → '}
                  {selectedRemoval.completed_on
                    ? dayjs(selectedRemoval.completed_on).format('MMM D, YYYY')
                    : '—'}
                </Descriptions.Item>
                <Descriptions.Item label={<span style={headerLabelStyle}>Net CO₂e Removed (kg)</span>}>
                  <Text strong style={{ color: '#16a34a', fontSize: 16 }}>
                    {selectedRemoval.co2e_net_removed_kg != null
                      ? Number(selectedRemoval.co2e_net_removed_kg).toLocaleString(undefined, { maximumFractionDigits: 2 })
                      : 'Pending computation'}
                  </Text>
                </Descriptions.Item>
                <Descriptions.Item label={<span style={headerLabelStyle}>Gross CO₂e (no discount)</span>}>
                  <Text strong style={{ color: '#3b82f6', fontSize: 14 }}>
                    {selectedRemoval.co2e_net_removed_without_discount_kg != null
                      ? Number(selectedRemoval.co2e_net_removed_without_discount_kg).toLocaleString(undefined, { maximumFractionDigits: 2 })
                      : '—'}
                  </Text>
                </Descriptions.Item>
                {selectedRemoval.co2e_net_removed_standard_deviation_kg != null && (
                  <Descriptions.Item label={<span style={headerLabelStyle}>Std Deviation (kg)</span>}>
                    <Text style={{ fontSize: 13 }}>
                      {Number(selectedRemoval.co2e_net_removed_standard_deviation_kg).toLocaleString(undefined, { maximumFractionDigits: 4 })}
                    </Text>
                  </Descriptions.Item>
                )}
                {selectedRemoval.ghg_statement_id && (
                  <Descriptions.Item label={<span style={headerLabelStyle}>GHG Statement</span>}>
                    <Text copyable style={{ fontFamily: 'monospace', fontSize: 12 }}>
                      {selectedRemoval.ghg_statement_id}
                    </Text>
                  </Descriptions.Item>
                )}
                {selectedRemoval.feedstock_type_id && (
                  <Descriptions.Item label={<span style={headerLabelStyle}>Feedstock Type</span>}>
                    <Text copyable style={{ fontFamily: 'monospace', fontSize: 12 }}>
                      {selectedRemoval.feedstock_type_id}
                    </Text>
                  </Descriptions.Item>
                )}
                {selectedRemoval.label_ids?.length > 0 && (
                  <Descriptions.Item label={<span style={headerLabelStyle}>Labels</span>}>
                    {selectedRemoval.label_ids.map((lbl: string) => (
                      <Tag key={lbl} color="purple" style={{ borderRadius: 8, marginBottom: 2 }}>{lbl}</Tag>
                    ))}
                  </Descriptions.Item>
                )}
              </Descriptions>
            </div>
          );
        })() : (
          <Spin />
        )}
      </Modal>
    </div>
  );
}
