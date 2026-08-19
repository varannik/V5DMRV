/**
 * IssuanceLedger - Phase 9
 *
 * Single surface for registry-side actions: create transfers, retire
 * from oldest credits, and inspect credit-batch composition for any
 * delivery, retirement, or transfer. Backed by /api/parity/registry/*.
 */

"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Card, Tabs, Form, InputNumber, Input, Button, Table, Typography, Space,
  Tag, message, Empty, Alert, Drawer, Descriptions,
} from "antd";
import {
  SwapOutlined, FireOutlined, LinkOutlined, SearchOutlined, DollarOutlined,
} from "@ant-design/icons";
import {
  createTransfer, retireFromOldest,
  getDeliveryBatches, getRetirementBatches, getTransferBatches,
  listMirroredIssuances, listMirroredBatches,
} from "../../services/api/parityAPI";
import {
  getIsometricCreditBatches, getIsometricRetirements, getIsometricDeliveries,
} from "../../services/api/isometricAPI";

const { Title, Text, Paragraph } = Typography;

interface CreditBatch {
  id: string;
  project_id?: string;
  monitoring_period_start?: string;
  monitoring_period_end?: string;
  vintage?: string;
  credits_available?: number;
  credits_total?: number;
}

interface LedgerItem {
  id: string;
  created_at?: string;
  [k: string]: any;
}

const IssuanceLedger: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const router = useRouter();
  const effective = useMemo(
    () => projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : ''),
    [projectId],
  );

  const [batches, setBatches] = useState<CreditBatch[]>([]);
  const [transfers, setTransfers] = useState<LedgerItem[]>([]);
  const [retirements, setRetirements] = useState<LedgerItem[]>([]);
  const [deliveries, setDeliveries] = useState<LedgerItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [transferForm] = Form.useForm();
  const [retireForm] = Form.useForm();
  const [transferBusy, setTransferBusy] = useState(false);
  const [retireBusy, setRetireBusy] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState('');
  const [drawerBatches, setDrawerBatches] = useState<CreditBatch[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bR, rR, dR, mirBR, mirIR] = await Promise.allSettled([
        getIsometricCreditBatches({}),
        getIsometricRetirements(),
        getIsometricDeliveries(),
        effective ? listMirroredBatches(effective) : Promise.resolve({ batches: [] }),
        effective ? listMirroredIssuances(effective) : Promise.resolve({ issuances: [] }),
      ]);
      const take = (r: any) => {
        if (r.status !== 'fulfilled') return [];
        const v = r.value;
        return v?.data?.nodes || v?.nodes || v?.data || [];
      };

      // Direct Certify batches (available to supplier accounts that expose them)
      const certifyBatches = take(bR) as CreditBatch[];
      // DB mirror batches — populated by the issuance poller. These exist for
      // sandbox projects whose issuances are visible only to ops/supplier but
      // the poller has mirrored them locally so MinRV can render them without
      // polling Certify on every pageview.
      const mirrorRaw = mirBR.status === 'fulfilled' ? (mirBR.value?.batches || []) : [];
      const mirrorBatches: CreditBatch[] = mirrorRaw.map((b: any) => ({
        id: b.certify_batch_id || b.id,
        project_id: b.project_id,
        vintage: b.vintage_year != null ? String(b.vintage_year) : undefined,
        credits_available: Number(b.credits) || 0,
        credits_total: Number(b.credits) || 0,
        monitoring_period_start: b.raw?.monitoring_period_start,
        monitoring_period_end: b.raw?.monitoring_period_end,
      }));

      // Merge unique batches (mirror first — more authoritative for sandbox).
      const seen = new Set<string>();
      const merged: CreditBatch[] = [];
      for (const b of [...mirrorBatches, ...certifyBatches]) {
        if (!b?.id || seen.has(b.id)) continue;
        seen.add(b.id);
        merged.push(b);
      }
      setBatches(merged);

      // If no direct Certify batches but the mirror has issuances, surface
      // them as synthetic batch entries so sandbox projects still show credits.
      if (merged.length === 0 && mirIR.status === 'fulfilled') {
        const synthetic = (mirIR.value?.issuances || []).map((i: any) => ({
          id: i.certify_issuance_id,
          project_id: i.project_id,
          vintage: i.vintage_year != null ? String(i.vintage_year) : undefined,
          credits_total: Number(i.tonnes) || 0,
          credits_available: Number(i.tonnes) || 0,
          monitoring_period_end: i.issued_at?.slice(0, 10),
        }));
        setBatches(synthetic);
      }

      setTransfers([]);
      setRetirements(take(rR));
      setDeliveries(take(dR));
    } catch (e: any) {
      message.error(e?.message || 'Failed to load ledger');
    } finally {
      setLoading(false);
    }
  }, [effective]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const totals = useMemo(() => {
    const issued = batches.reduce((s, b) => s + (Number(b.credits_total) || 0), 0);
    const available = batches.reduce((s, b) => s + (Number(b.credits_available) || 0), 0);
    const retired = retirements.reduce((s, r: any) => s + (Number(r.credits) || Number(r.quantity) || 0), 0);
    const transferred = transfers.reduce((s, t: any) => s + (Number(t.credits) || Number(t.quantity) || 0), 0);
    return { issued, available, retired, transferred };
  }, [batches, retirements, transfers]);

  const doTransfer = async () => {
    try {
      const values = await transferForm.validateFields();
      setTransferBusy(true);
      await createTransfer(values);
      message.success('Transfer submitted');
      transferForm.resetFields();
      loadAll();
    } catch (e: any) {
      if (e?.errorFields) return;
      message.error(e?.message || 'Transfer failed');
    } finally {
      setTransferBusy(false);
    }
  };

  const doRetire = async () => {
    try {
      const values = await retireForm.validateFields();
      setRetireBusy(true);
      await retireFromOldest(values);
      message.success('Retirement submitted');
      retireForm.resetFields();
      loadAll();
    } catch (e: any) {
      if (e?.errorFields) return;
      message.error(e?.message || 'Retirement failed');
    } finally {
      setRetireBusy(false);
    }
  };

  const viewBatches = async (kind: 'transfer' | 'retirement' | 'delivery', id: string) => {
    try {
      const fn = kind === 'transfer' ? getTransferBatches : kind === 'retirement' ? getRetirementBatches : getDeliveryBatches;
      const res = await fn(id);
      setDrawerTitle(`${kind[0].toUpperCase()}${kind.slice(1)} ${id.slice(0, 10)}… credit batches`);
      setDrawerBatches(res?.batches || res?.creditBatches || res?.data?.nodes || []);
      setDrawerOpen(true);
    } catch (e: any) {
      message.error(e?.message || 'Failed to load batches');
    }
  };

  const ledgerColumns = (kind: 'transfer' | 'retirement' | 'delivery') => [
    { title: 'ID', dataIndex: 'id', render: (v: string) => <Text code style={{ fontSize: 11 }}>{v?.slice(0, 10)}…</Text> },
    { title: 'Credits', dataIndex: 'credits', render: (v: any, row: any) => v ?? row.quantity ?? '—' },
    { title: 'Status', dataIndex: 'status', render: (v: string) => <Tag>{v || 'pending'}</Tag> },
    { title: 'Created', dataIndex: 'created_at', render: (v: string) => v ? new Date(v).toLocaleDateString() : '—' },
    {
      title: 'Credit batches',
      render: (_: any, row: any) => (
        <Button size="small" icon={<SearchOutlined />} onClick={() => viewBatches(kind, row.id)}>
          View
        </Button>
      ),
    },
  ];

  return (
    <Card
      title={<Space><DollarOutlined /><Title level={4} style={{ margin: 0 }}>Issuance · Transfers · Retirements</Title></Space>}
      loading={loading && batches.length === 0}
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Ledger Management has moved"
        description="Deliver, transfer, retire, and buy credits in the Ledger workspace (sidebar → Ledger). This view remains for project-scoped mirror data."
        action={
          <Button size="small" type="primary" onClick={() => router.push("/ledger?tab=overview&registry=isometric")}>
            Open Ledger
          </Button>
        }
      />

      <Space size={24} style={{ marginBottom: 16 }} wrap>
        <Tag color="green">Issued: <b>{totals.issued.toLocaleString()}</b></Tag>
        <Tag color="blue">Available: <b>{totals.available.toLocaleString()}</b></Tag>
        <Tag color="orange">Transferred: <b>{totals.transferred.toLocaleString()}</b></Tag>
        <Tag color="red">Retired: <b>{totals.retired.toLocaleString()}</b></Tag>
      </Space>

      <Tabs
        items={[
          {
            key: 'batches',
            label: <Space><LinkOutlined /> Credit batches ({batches.length})</Space>,
            children: (
              <Table
                size="small"
                rowKey="id"
                dataSource={batches}
                pagination={{ pageSize: 8 }}
                columns={[
                  { title: 'Batch ID', dataIndex: 'id', render: (v: string) => <Text code style={{ fontSize: 11 }}>{v?.slice(0, 10)}…</Text> },
                  { title: 'Vintage', dataIndex: 'vintage', render: (v: any, row: any) => v || row.monitoring_period_end?.slice(0, 4) },
                  { title: 'Total', dataIndex: 'credits_total', render: v => (v ?? 0).toLocaleString() },
                  { title: 'Available', dataIndex: 'credits_available', render: v => (v ?? 0).toLocaleString() },
                  { title: 'Monitoring period',
                    render: (_: any, row: any) => `${row.monitoring_period_start || '—'} → ${row.monitoring_period_end || '—'}` },
                ]}
                locale={{ emptyText: <Empty description="No credit batches issued yet" /> }}
              />
            ),
          },
          {
            key: 'transfer',
            label: <Space><SwapOutlined /> Transfer</Space>,
            children: (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: 16 }}>
                <Card type="inner" title="Create transfer">
                  <Form form={transferForm} layout="vertical">
                    <Form.Item name="to_account_id" label="Destination account ID" rules={[{ required: true }]}>
                      <Input placeholder="acct_..." />
                    </Form.Item>
                    <Form.Item name="credit_batch_id" label="Credit batch ID" rules={[{ required: true }]}>
                      <Input placeholder="batch_..." />
                    </Form.Item>
                    <Form.Item name="credits" label="Credits" rules={[{ required: true }]}>
                      <InputNumber min={1} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="note" label="Note">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Button type="primary" icon={<SwapOutlined />} onClick={doTransfer} loading={transferBusy} block>
                      Submit transfer
                    </Button>
                  </Form>
                </Card>
                <Card type="inner" title={`Recent transfers (${transfers.length})`}>
                  <Table size="small" rowKey="id" dataSource={transfers} columns={ledgerColumns('transfer')} pagination={{ pageSize: 6 }} />
                </Card>
              </div>
            ),
          },
          {
            key: 'retire',
            label: <Space><FireOutlined /> Retire</Space>,
            children: (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: 16 }}>
                <Card type="inner" title="Retire from oldest credits">
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 12 }}
                    message="Retires the oldest available credits in the account, matching Isometric Certify's `retirements/from_oldest_credits` endpoint."
                  />
                  <Form form={retireForm} layout="vertical">
                    <Form.Item name="project_id" label="Project ID" rules={[{ required: true }]} initialValue={effective}>
                      <Input placeholder="proj_..." />
                    </Form.Item>
                    <Form.Item name="credits" label="Credits to retire" rules={[{ required: true }]}>
                      <InputNumber min={1} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="beneficiary" label="Beneficiary">
                      <Input placeholder="Name of entity this retirement is on behalf of" />
                    </Form.Item>
                    <Form.Item name="retirement_reason" label="Reason">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Button type="primary" danger icon={<FireOutlined />} onClick={doRetire} loading={retireBusy} block>
                      Submit retirement
                    </Button>
                  </Form>
                </Card>
                <Card type="inner" title={`Recent retirements (${retirements.length})`}>
                  <Table size="small" rowKey="id" dataSource={retirements} columns={ledgerColumns('retirement')} pagination={{ pageSize: 6 }} />
                </Card>
              </div>
            ),
          },
          {
            key: 'deliveries',
            label: <Space><LinkOutlined /> Deliveries ({deliveries.length})</Space>,
            children: (
              <Table size="small" rowKey="id" dataSource={deliveries} columns={ledgerColumns('delivery')} pagination={{ pageSize: 8 }} />
            ),
          },
        ]}
      />

      <Drawer
        open={drawerOpen}
        title={drawerTitle}
        width={640}
        onClose={() => setDrawerOpen(false)}
      >
        {drawerBatches.length === 0 && <Empty description="No batch composition available" />}
        {drawerBatches.map(b => (
          <Card key={b.id} size="small" style={{ marginBottom: 8 }}>
            <Descriptions size="small" column={2}>
              <Descriptions.Item label="Batch ID" span={2}><Text code>{b.id}</Text></Descriptions.Item>
              <Descriptions.Item label="Vintage">{b.vintage || '—'}</Descriptions.Item>
              <Descriptions.Item label="Credits">{b.credits_available ?? b.credits_total ?? '—'}</Descriptions.Item>
              <Descriptions.Item label="Period" span={2}>{b.monitoring_period_start} → {b.monitoring_period_end}</Descriptions.Item>
            </Descriptions>
          </Card>
        ))}
      </Drawer>
    </Card>
  );
};

export default IssuanceLedger;
