/**
 * FeedstockManager - Phase 2
 *
 * Native MinRV UI for registering feedstock batches. Replicates the Certify
 * "Feedstock" tab by:
 *   - Fetching the authoritative Isometric feedstock type catalog
 *   - Writing batches to MinRV first (`isometric_feedstock_batches`)
 *   - Attempting sync to Isometric via `POST /mrv/v0/feedstock_batches`
 *   - Rolling the lifecycle draft/feedstock task on success
 */

"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Card, Button, Form, Input, InputNumber, Select, Table, Tag, Space,
  Typography, message, Modal, Alert, Tooltip, Divider, Row, Col,
} from "antd";
import {
  PlusOutlined, DeleteOutlined, SyncOutlined, FireOutlined, ReloadOutlined,
  LinkOutlined,
} from "@ant-design/icons";
import {
  getFeedstockTypes,
  listFeedstockBatches,
  createFeedstockBatch,
  deleteFeedstockBatch,
} from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

interface FeedstockType {
  key?: string;
  id?: string;
  name?: string;
  description?: string;
  category?: string;
}

// Built-in catalog used client-side when the Certify endpoint is unreachable
// and the backend hasn't returned its own fallback (e.g. stale dev process).
// Keeps the "Feedstock type" dropdown usable no matter what.
const BUILTIN_FEEDSTOCK_TYPES: FeedstockType[] = [
  { key: 'basalt', name: 'Basalt (silicate rock)', category: 'Enhanced weathering' },
  { key: 'olivine', name: 'Olivine', category: 'Enhanced weathering' },
  { key: 'wollastonite', name: 'Wollastonite', category: 'Enhanced weathering' },
  { key: 'dunite', name: 'Dunite', category: 'Enhanced weathering' },
  { key: 'steel_slag', name: 'Steel slag', category: 'Industrial byproduct' },
  { key: 'biomass_wood', name: 'Wood biomass', category: 'Biochar feedstock' },
  { key: 'biomass_crop_residue', name: 'Crop residue', category: 'Biochar feedstock' },
  { key: 'kelp', name: 'Kelp / macroalgae', category: 'Ocean pathway' },
  { key: 'concrete_fines', name: 'Concrete fines', category: 'Mineralization' },
  { key: 'other', name: 'Other (specify in notes)', category: 'General' },
];

interface Batch {
  id: string;
  local_project_id: string;
  feedstock_type_key: string;
  feedstock_type_name?: string;
  mass_kg?: number;
  moisture_content_pct?: number;
  status: 'draft' | 'synced' | 'rejected';
  sync_error?: string;
  isometric_batch_id?: string;
  created_at: string;
}

const FeedstockManager: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const effective = useMemo(() =>
    projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : '')
  , [projectId]);

  const isoProjectId = typeof window !== 'undefined'
    ? localStorage.getItem('isometricProjectId') || ''
    : '';

  const [types, setTypes] = useState<FeedstockType[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [catalogWarning, setCatalogWarning] = useState<string | null>(null);
  const [form] = Form.useForm();

  const loadAll = async () => {
    if (!effective) return;
    setLoading(true);
    // Load types and batches independently so a Certify outage on the
    // catalog side never blocks the batch list or pops a red toast.
    const [typesOutcome, batchOutcome] = await Promise.allSettled([
      getFeedstockTypes(),
      listFeedstockBatches(effective),
    ]);

    if (typesOutcome.status === 'fulfilled') {
      const res: any = typesOutcome.value;
      const nodes: FeedstockType[] = Array.isArray(res?.nodes) ? res.nodes : [];
      if (nodes.length === 0) {
        // Backend returned success with an empty list — most likely the
        // Certify catalog is empty or the backend hot-reload hasn't picked
        // up the fallback yet. Use the built-in list so the UI keeps working.
        setTypes(BUILTIN_FEEDSTOCK_TYPES);
        setCatalogWarning('Using MinRV built-in feedstock catalog (Certify catalog returned no items).');
      } else {
        setTypes(nodes);
        if (res?.source === 'fallback' && res?.warning) {
          setCatalogWarning(res.warning);
        } else {
          setCatalogWarning(null);
        }
      }
    } else {
      setTypes(BUILTIN_FEEDSTOCK_TYPES);
      setCatalogWarning('Could not reach the Certify feedstock catalog. Using MinRV built-in list. Batches still save locally and will replicate when the connection is restored.');
    }

    if (batchOutcome.status === 'fulfilled') {
      setBatches(batchOutcome.value?.batches || []);
    } else {
      setBatches([]);
      message.warning('Could not load feedstock batches — check your connection and retry.');
    }

    setLoading(false);
  };

  useEffect(() => { loadAll(); /* eslint-disable-next-line */ }, [effective]);

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      // `feedstockTypeKey` comes from a `mode="tags"` Select, so it's always
      // an array. Collapse to a single value (last entry wins) and use that
      // as both the key and (when not in the catalog) the display name.
      const rawKey = Array.isArray(values.feedstockTypeKey)
        ? values.feedstockTypeKey[values.feedstockTypeKey.length - 1]
        : values.feedstockTypeKey;
      if (!rawKey) { message.error('Please pick or type a feedstock type'); setSaving(false); return; }
      const selected = types.find(t => (t.key || t.id) === rawKey);
      const res = await createFeedstockBatch({
        projectId: effective,
        isometricProjectId: isoProjectId || undefined,
        feedstockTypeKey: rawKey,
        feedstockTypeName: selected?.name || rawKey,
        massKg: values.massKg,
        moistureContentPct: values.moistureContentPct,
        chainOfCustodySourceIds: values.cocSources ? values.cocSources.split(',').map((s: string) => s.trim()).filter(Boolean) : [],
        provenance: {
          origin: values.origin,
          supplier: values.supplier,
          harvest_date: values.harvestDate,
          notes: values.notes,
        },
        syncNow: !!isoProjectId,
      });
      if (res?.success) {
        message.success('Feedstock batch recorded' + (res?.batch?.status === 'synced' ? ' and synced to Isometric' : ''));
        setShowModal(false);
        form.resetFields();
        loadAll();
      } else {
        message.error(res?.message || 'Failed to save batch');
      }
    } catch (e: any) {
      if (e?.errorFields) return; // form validation
      message.error(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: string) => {
    Modal.confirm({
      title: 'Delete this feedstock batch?',
      onOk: async () => {
        try {
          await deleteFeedstockBatch(id);
          message.success('Deleted');
          loadAll();
        } catch (e: any) {
          message.error(e?.message || 'Delete failed');
        }
      },
    });
  };

  return (
    <Card
      title={
        <Space>
          <FireOutlined style={{ color: '#ff9a44' }} />
          <Title level={4} style={{ margin: 0 }}>Feedstock Registration</Title>
          <Tag color="orange">{batches.length} batch{batches.length === 1 ? '' : 'es'}</Tag>
        </Space>
      }
      extra={
        <Space>
          <Button icon={<ReloadOutlined />} onClick={loadAll}>Refresh</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setShowModal(true)}>Add batch</Button>
        </Space>
      }
    >
      <Paragraph>
        Register every feedstock batch that enters this project. Each batch is stored in MinRV first and then
        replicated to the Isometric Certify registry. This satisfies the ISO000000 methodology chain-of-custody
        requirement and unblocks the <Tag color="orange">Pre-screen</Tag> stage.
      </Paragraph>

      {!isoProjectId && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="No mapped Isometric project"
          description="Map this MinRV project to an Isometric project to enable automatic replication of feedstock batches. MinRV will still record batches locally."
        />
      )}

      {catalogWarning && (
        <Alert
          type="warning"
          showIcon
          closable
          onClose={() => setCatalogWarning(null)}
          style={{ marginBottom: 12 }}
          message="Using built-in feedstock catalog"
          description={catalogWarning}
        />
      )}

      <Table
        dataSource={batches}
        rowKey="id"
        loading={loading}
        size="middle"
        pagination={{ pageSize: 10 }}
        columns={[
          { title: 'Type', dataIndex: 'feedstock_type_name', render: (v, r) => v || r.feedstock_type_key },
          { title: 'Mass (kg)', dataIndex: 'mass_kg', render: (v) => v != null ? Number(v).toLocaleString() : '—' },
          { title: 'Moisture %', dataIndex: 'moisture_content_pct', render: (v) => v != null ? `${v}` : '—' },
          {
            title: 'Status',
            dataIndex: 'status',
            render: (s: Batch['status'], r) => {
              if (s === 'synced') return <Tag color="green" icon={<LinkOutlined />}>Synced{r.isometric_batch_id ? ` (${r.isometric_batch_id.slice(0, 10)}...)` : ''}</Tag>;
              if (s === 'rejected') return <Tooltip title={r.sync_error}><Tag color="red">Rejected</Tag></Tooltip>;
              return <Tag color="default">Draft</Tag>;
            }
          },
          { title: 'Created', dataIndex: 'created_at', render: (v) => v ? new Date(v).toLocaleString() : '—' },
          {
            title: '',
            dataIndex: 'id',
            render: (id: string) => (
              <Button danger type="text" icon={<DeleteOutlined />} onClick={() => handleDelete(id)} />
            ),
          },
        ]}
      />

      <Modal
        title="Register feedstock batch"
        open={showModal}
        onCancel={() => setShowModal(false)}
        onOk={handleSave}
        confirmLoading={saving}
        width={640}
      >
        <Form form={form} layout="vertical">
          <Row gutter={16}>
            <Col span={16}>
              <Form.Item
                name="feedstockTypeKey"
                label="Feedstock type"
                rules={[{ required: true, message: 'Pick a type or type your own and press Enter' }]}
                extra={types.length === 0
                  ? 'No Certify catalog loaded — type a custom value and press Enter.'
                  : 'Pick from the catalog or type a custom value and press Enter.'}
              >
                <Select
                  showSearch
                  mode="tags"
                  maxTagCount={1}
                  tokenSeparators={[',']}
                  placeholder={types.length === 0
                    ? 'Type a feedstock type (e.g. basalt) and press Enter'
                    : 'Select or type a feedstock type'}
                  optionFilterProp="label"
                  options={types.map(t => ({
                    value: t.key || t.id,
                    label: t.name || t.key || t.id,
                  }))}
                  onChange={(val: string[] | string) => {
                    // Behave like a single-select even though we're using
                    // `tags` mode to allow free-text entries.
                    if (Array.isArray(val) && val.length > 1) {
                      form.setFieldValue('feedstockTypeKey', [val[val.length - 1]]);
                    }
                  }}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="massKg" label="Mass (kg)" rules={[{ required: true }]}>
                <InputNumber style={{ width: '100%' }} min={0} step={10} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="moistureContentPct" label="Moisture content (%)">
                <InputNumber style={{ width: '100%' }} min={0} max={100} />
              </Form.Item>
            </Col>
            <Col span={16}>
              <Form.Item name="supplier" label="Supplier">
                <Input placeholder="Supplier legal name" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="origin" label="Origin / geo">
                <Input placeholder="e.g. Gulf of Oman, Site B" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="harvestDate" label="Harvest / delivery date">
                <Input type="date" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="cocSources" label="Chain-of-custody source IDs (comma-separated)">
            <Input placeholder="src_abc, src_def" />
          </Form.Item>
          <Form.Item name="notes" label="Notes">
            <TextArea rows={2} />
          </Form.Item>
          <Alert
            type="info"
            showIcon
            message="On save, this batch is persisted in MinRV and (if an Isometric project is mapped) replicated to Isometric Certify."
          />
        </Form>
      </Modal>
    </Card>
  );
};

export default FeedstockManager;
