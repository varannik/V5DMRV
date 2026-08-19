"use client";

import React, { useState, useEffect } from "react";
import {
  Card, Typography, Button, Form, Input, InputNumber, Select, DatePicker, Table,
  Tag, Row, Col, Statistic, Space, notification, Empty, Spin, Modal, Tabs, Progress, Alert,
} from "antd";
import {
  ExperimentOutlined, PlusOutlined, SyncOutlined, BarChartOutlined,
  FileTextOutlined, CheckCircleOutlined, WarningOutlined, DeleteOutlined,
} from "@ant-design/icons";
import { getGeochemistrySamples, createGeochemistrySample } from "../../services/api/isometricAPI";

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

interface Sample {
  id: string;
  sample_date: string;
  sample_type: string;
  feedstock_batch: string;
  total_carbon_pct: number | null;
  inorganic_carbon_pct: number | null;
  carbonate_fraction: Record<string, number>;
  mineralization_rate: number | null;
  replicates: number;
  rsd_pct: number | null;
  lab_name: string;
  lab_accreditation: string;
  notes: string;
  created_at: string;
}

const sampleTypes = [
  { value: "TGA", label: "TGA (Thermogravimetric Analysis)", description: "Measures weight loss on heating to determine carbonate content" },
  { value: "XRD", label: "XRD (X-Ray Diffraction)", description: "Identifies mineral phases and calculates Rietveld refinement percentages" },
  { value: "FTIR", label: "FTIR (Fourier-Transform Infrared)", description: "Identifies carbonate bonds via absorption spectroscopy" },
  { value: "TCA", label: "TCA (Total Carbon Analysis)", description: "Determines total and inorganic carbon content" },
];

const GeochemistryModule: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState("samples");
  const [form] = Form.useForm();

  const projectId = typeof window !== "undefined" ? localStorage.getItem("selectedProjectId") || "" : "";

  useEffect(() => {
    loadSamples();
  }, []);

  const loadSamples = async () => {
    setLoading(true);
    try {
      const resp = await getGeochemistrySamples(projectId);
      if (resp?.data) {
        setSamples(resp.data);
      }
    } catch (err) {
      // Fallback to localStorage
      const saved = JSON.parse(localStorage.getItem("geochemistrySamples") || "[]");
      setSamples(saved);
    } finally {
      setLoading(false);
    }
  };

  const handleAddSample = async (values: any) => {
    setSubmitting(true);
    try {
      const body = {
        projectId,
        sampleDate: values.sampleDate.format("YYYY-MM-DD"),
        sampleType: values.sampleType,
        feedstockBatch: values.feedstockBatch || "",
        totalCarbonPct: values.totalCarbonPct || null,
        inorganicCarbonPct: values.inorganicCarbonPct || null,
        carbonateFraction: {
          CaCO3: values.caco3Pct || 0,
          MgCO3: values.mgco3Pct || 0,
          other: values.otherCarbonatePct || 0,
        },
        mineralizationRate: values.mineralizationRate || null,
        replicates: values.replicates || 1,
        rsdPct: values.rsdPct || null,
        labName: values.labName || "",
        labAccreditation: values.labAccreditation || "",
        notes: values.notes || "",
      };

      try {
        const resp = await createGeochemistrySample(body);
        if (resp?.data) {
          setSamples(prev => [resp.data, ...prev]);
        }
      } catch {
        // Local fallback
        const localSample = { ...body, id: `local_${Date.now()}`, created_at: new Date().toISOString(), carbonate_fraction: body.carbonateFraction };
        const updated = [localSample as any, ...samples];
        setSamples(updated);
        localStorage.setItem("geochemistrySamples", JSON.stringify(updated));
      }

      notification.success({ message: "Sample Recorded", description: `${values.sampleType} sample added successfully.` });
      form.resetFields();
      setShowAddModal(false);
    } catch (err: any) {
      notification.error({ message: "Error", description: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const totalSamples = samples.length;
  const avgMineralization = samples.filter(s => s.mineralization_rate).reduce((sum, s) => sum + (Number(s.mineralization_rate) || 0), 0) / Math.max(1, samples.filter(s => s.mineralization_rate).length);
  const avgInorganicC = samples.filter(s => s.inorganic_carbon_pct).reduce((sum, s) => sum + (Number(s.inorganic_carbon_pct) || 0), 0) / Math.max(1, samples.filter(s => s.inorganic_carbon_pct).length);
  const avgRSD = samples.filter(s => s.rsd_pct).reduce((sum, s) => sum + (Number(s.rsd_pct) || 0), 0) / Math.max(1, samples.filter(s => s.rsd_pct).length);
  const rsdCompliant = avgRSD > 0 && avgRSD < 10;

  const sampleColumns = [
    { title: "Date", dataIndex: "sample_date", key: "date", render: (d: string) => <Text strong>{d ? new Date(d).toLocaleDateString() : "—"}</Text>, sorter: (a: Sample, b: Sample) => (a.sample_date || "").localeCompare(b.sample_date || "") },
    { title: "Type", dataIndex: "sample_type", key: "type", render: (t: string) => <Tag color={t === "TGA" ? "blue" : t === "XRD" ? "purple" : t === "FTIR" ? "cyan" : "green"} style={{ borderRadius: 6, fontWeight: 600 }}>{t}</Tag> },
    { title: "Feedstock", dataIndex: "feedstock_batch", key: "feed", render: (f: string) => f || "—" },
    { title: "Total C (%)", dataIndex: "total_carbon_pct", key: "tc", render: (v: number) => v != null ? `${v}%` : "—" },
    { title: "Inorganic C (%)", dataIndex: "inorganic_carbon_pct", key: "ic", render: (v: number) => v != null ? `${v}%` : "—" },
    { title: "Rate (tCO2/t)", dataIndex: "mineralization_rate", key: "rate", render: (v: number) => v != null ? <Text strong style={{ color: "#10b981" }}>{v}</Text> : "—" },
    { title: "RSD (%)", dataIndex: "rsd_pct", key: "rsd", render: (v: number) => v != null ? <Tag color={v < 10 ? "green" : "red"} style={{ borderRadius: 6 }}>{v}%</Tag> : "—" },
    { title: "Lab", dataIndex: "lab_name", key: "lab", render: (l: string) => l || "—" },
  ];

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><Spin size="large" /></div>;
  }

  return (
    <div style={{ width: "100%" }}>
      <div style={{
        background: "linear-gradient(135deg, #581c87 0%, #7e22ce 50%, #a855f7 100%)",
        borderRadius: 20, padding: "28px 32px", marginBottom: 24, color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <Title level={3} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>
              <ExperimentOutlined style={{ marginRight: 10 }} /> Mineralization Geochemistry
            </Title>
            <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
              Track TGA, XRD, FTIR, and TCA lab results for CO2 mineralization verification
            </Text>
          </div>
          <Space>
            <Button icon={<SyncOutlined />} onClick={loadSamples} style={{ borderRadius: 10, fontWeight: 600, background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff" }}>
              Refresh
            </Button>
            <Button icon={<PlusOutlined />} onClick={() => setShowAddModal(true)} style={{ borderRadius: 10, fontWeight: 700, background: "#fff", border: "none", color: "#7e22ce" }}>
              Add Sample
            </Button>
          </Space>
        </div>
      </div>

      {/* Stats */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={12} sm={6}>
          <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
            <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>TOTAL SAMPLES</Text>} value={totalSamples} valueStyle={{ fontWeight: 800, fontSize: 28 }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
            <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>AVG. MINERALIZATION</Text>} value={avgMineralization > 0 ? avgMineralization.toFixed(4) : "N/A"} suffix={avgMineralization > 0 ? "tCO2/t" : ""} valueStyle={{ fontWeight: 800, fontSize: avgMineralization > 0 ? 22 : 16, color: "#10b981" }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
            <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>AVG. INORGANIC C</Text>} value={avgInorganicC > 0 ? `${avgInorganicC.toFixed(1)}%` : "N/A"} valueStyle={{ fontWeight: 800, fontSize: 22 }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
            <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>RSD COMPLIANCE</Text>} value={avgRSD > 0 ? (rsdCompliant ? "Compliant" : "Non-compliant") : "N/A"} valueStyle={{ fontWeight: 700, fontSize: 16, color: rsdCompliant ? "#10b981" : avgRSD > 0 ? "#ef4444" : "#64748b" }} />
            {avgRSD > 0 && <Text style={{ fontSize: 11, color: "#94a3b8" }}>Rainbow Standard: RSD {"<"} 10%</Text>}
          </Card>
        </Col>
      </Row>

      {/* Info */}
      {totalSamples === 0 && (
        <Alert
          type="info"
          message="No Geochemistry Samples Yet"
          description="Record your TGA, XRD, FTIR, or TCA lab results to track mineralization progress and verify carbonate formation. Click 'Add Sample' to get started."
          showIcon
          style={{ borderRadius: 12, marginBottom: 24 }}
        />
      )}

      {/* Sample Types */}
      <Card title={<Text strong><ExperimentOutlined style={{ marginRight: 6 }} /> Analysis Methods</Text>} style={{ borderRadius: 16, marginBottom: 24 }}>
        <Row gutter={[16, 16]}>
          {sampleTypes.map(st => {
            const count = samples.filter(s => s.sample_type === st.value).length;
            return (
              <Col xs={12} sm={6} key={st.value}>
                <div style={{ padding: "14px 16px", borderRadius: 12, background: count > 0 ? "#f0fdf4" : "#f8fafc", border: `1px solid ${count > 0 ? "rgba(16,185,129,0.2)" : "#e2e8f0"}`, textAlign: "center" }}>
                  <Tag color={st.value === "TGA" ? "blue" : st.value === "XRD" ? "purple" : st.value === "FTIR" ? "cyan" : "green"} style={{ fontWeight: 700, borderRadius: 8, marginBottom: 6 }}>{st.value}</Tag>
                  <Text style={{ display: "block", fontSize: 12, color: "#64748b", marginBottom: 4 }}>{st.label.split("(")[1]?.replace(")", "") || st.label}</Text>
                  <Text strong style={{ fontSize: 18 }}>{count}</Text>
                  <Text style={{ display: "block", fontSize: 11, color: "#94a3b8" }}>samples</Text>
                </div>
              </Col>
            );
          })}
        </Row>
      </Card>

      {/* Samples Table */}
      <Card title={<Text strong><BarChartOutlined style={{ marginRight: 6 }} /> Sample Records</Text>} style={{ borderRadius: 16 }}>
        {samples.length > 0 ? (
          <Table
            dataSource={samples}
            columns={sampleColumns}
            rowKey="id"
            pagination={samples.length > 15 ? { pageSize: 15 } : false}
            size="small"
          />
        ) : (
          <Empty description="No samples recorded yet." />
        )}
      </Card>

      {/* Add Sample Modal */}
      <Modal
        title={<Space><ExperimentOutlined /> Record Geochemistry Sample</Space>}
        open={showAddModal}
        onCancel={() => setShowAddModal(false)}
        footer={null}
        width={640}
        styles={{ body: { maxHeight: "70vh", overflowY: "auto" } }}
      >
        <Form form={form} layout="vertical" onFinish={handleAddSample}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="sampleType" label="Analysis Type" rules={[{ required: true }]}>
                <Select placeholder="Select analysis type">
                  {sampleTypes.map(st => <Option key={st.value} value={st.value}>{st.label}</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="sampleDate" label="Sample Date" rules={[{ required: true }]}>
                <DatePicker style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="feedstockBatch" label="Feedstock Batch ID">
            <Input placeholder="e.g., BATCH-2024-001" />
          </Form.Item>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="totalCarbonPct" label="Total Carbon (%)">
                <InputNumber min={0} max={100} step={0.01} style={{ width: "100%" }} placeholder="e.g., 12.5" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="inorganicCarbonPct" label="Inorganic Carbon (%)">
                <InputNumber min={0} max={100} step={0.01} style={{ width: "100%" }} placeholder="e.g., 8.3" />
              </Form.Item>
            </Col>
          </Row>
          <Text strong style={{ display: "block", marginBottom: 8 }}>Carbonate Speciation</Text>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="caco3Pct" label="CaCO3 (%)">
                <InputNumber min={0} max={100} step={0.1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="mgco3Pct" label="MgCO3 (%)">
                <InputNumber min={0} max={100} step={0.1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="otherCarbonatePct" label="Other (%)">
                <InputNumber min={0} max={100} step={0.1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="mineralizationRate" label="Mineralization Rate (tCO2/t-feedstock)">
                <InputNumber min={0} step={0.0001} style={{ width: "100%" }} placeholder="e.g., 0.3200" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="replicates" label="Replicates">
                <InputNumber min={1} max={100} style={{ width: "100%" }} placeholder="e.g., 3" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="rsdPct" label="RSD (%)">
                <InputNumber min={0} max={100} step={0.1} style={{ width: "100%" }} placeholder="< 10% for Rainbow" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="labName" label="Laboratory">
                <Input placeholder="e.g., SGS / Bureau Veritas" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="labAccreditation" label="Lab Accreditation">
                <Input placeholder="e.g., ISO 17025" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={2} placeholder="Additional observations..." />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting} block
            style={{ borderRadius: 10, fontWeight: 700, height: 44, background: "#7e22ce", borderColor: "#7e22ce" }}>
            Record Sample
          </Button>
        </Form>
      </Modal>
    </div>
  );
};

export default GeochemistryModule;
