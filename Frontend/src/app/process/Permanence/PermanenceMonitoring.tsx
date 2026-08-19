"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Card, Row, Col, Typography, Progress, Tag, Timeline, Button, Statistic,
  Alert, Table, Tooltip, Space, Badge, Empty, Spin,
} from "antd";
import {
  SafetyOutlined, ClockCircleOutlined, CheckCircleOutlined, WarningOutlined,
  ExperimentOutlined, BarChartOutlined, DownloadOutlined, SyncOutlined,
  ThunderboltOutlined, LineChartOutlined, AlertOutlined,
} from "@ant-design/icons";

const { Title, Text, Paragraph } = Typography;

interface StorageRecord {
  date: string;
  tCO2: number;
  cumulativeTCO2: number;
  method: string;
  feedstock?: string;
}

interface PermanenceAlert {
  id: string;
  severity: "critical" | "warning" | "info";
  parameter: string;
  message: string;
  timestamp: string;
  resolved: boolean;
}

const PermanenceMonitoring: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [projectName, setProjectName] = useState("");
  const [storageRecords, setStorageRecords] = useState<StorageRecord[]>([]);
  const [alerts, setAlerts] = useState<PermanenceAlert[]>([]);
  const [confidenceScore, setConfidenceScore] = useState(0);
  const [totalStored, setTotalStored] = useState(0);
  const [storageDurationDays, setStorageDurationDays] = useState(0);

  useEffect(() => {
    loadPermanenceData();
  }, []);

  const loadPermanenceData = () => {
    setLoading(true);
    try {
      const pname = localStorage.getItem("isometricProjectName") || localStorage.getItem("selectedProject")
        ? JSON.parse(localStorage.getItem("selectedProject") || "{}").name || "Current Project"
        : "Current Project";
      setProjectName(pname);

      const diagRaw = localStorage.getItem("diagnostic_results");
      const paramsRaw = localStorage.getItem("liveIntelligentParams");
      const diag = diagRaw ? JSON.parse(diagRaw) : {};
      const params = paramsRaw ? JSON.parse(paramsRaw) : { rows: [] };

      const netRemoval = diag.net_co2_removal || 0;
      const grossCapture = diag.gross_capture || 0;

      const records: StorageRecord[] = [];
      let cumulative = 0;

      const cachedRaw = localStorage.getItem("cachedS3DataForCalculation");
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        const rows = cached.data || [];
        const monthlyMap = new Map<string, number>();

        for (const row of rows) {
          const date = row.fileDate || row.date || row.timestamp || "";
          const month = date.substring(0, 7);
          if (!month) continue;
          const co2Val = parseFloat(row.co2_concentration || row.co2_purity || row.value || "0");
          const massVal = parseFloat(row.mass_fluid || row.m_fluid || row.flow_rate || "0");
          const contrib = co2Val > 0 && massVal > 0 ? (co2Val * massVal) / 1000 : 0;
          monthlyMap.set(month, (monthlyMap.get(month) || 0) + contrib);
        }

        const sortedMonths = [...monthlyMap.keys()].sort();
        for (const month of sortedMonths) {
          const val = monthlyMap.get(month) || 0;
          cumulative += val;
          records.push({
            date: month,
            tCO2: parseFloat(val.toFixed(4)),
            cumulativeTCO2: parseFloat(cumulative.toFixed(4)),
            method: "Mineral Carbonation",
            feedstock: "Alkaline Feedstock",
          });
        }
      }

      if (records.length === 0 && netRemoval > 0) {
        const today = new Date().toISOString().substring(0, 7);
        records.push({
          date: today,
          tCO2: netRemoval,
          cumulativeTCO2: netRemoval,
          method: "Mineral Carbonation",
        });
        cumulative = netRemoval;
      }

      setStorageRecords(records);
      setTotalStored(cumulative > 0 ? cumulative : netRemoval);

      const startDateRaw = localStorage.getItem("projectStartDate");
      const durationDays = startDateRaw
        ? Math.max(1, Math.floor((Date.now() - new Date(startDateRaw).getTime()) / 86400000))
        : records.length * 30;
      setStorageDurationDays(durationDays);

      const newAlerts: PermanenceAlert[] = [];
      const totalEmissions = diag.total_emissions || 0;
      if (grossCapture > 0 && totalEmissions / grossCapture > 0.5) {
        newAlerts.push({
          id: "high-emission-ratio",
          severity: "warning",
          parameter: "Emission Ratio",
          message: `Total emissions (${totalEmissions.toFixed(2)} tCO2) are above 50% of gross capture (${grossCapture.toFixed(2)} tCO2). Net removal efficiency may be declining.`,
          timestamp: new Date().toISOString(),
          resolved: false,
        });
      }
      if (netRemoval <= 0 && grossCapture > 0) {
        newAlerts.push({
          id: "negative-net",
          severity: "critical",
          parameter: "Net CO2 Removal",
          message: "Net CO2 removal is zero or negative. Emissions exceed capture.",
          timestamp: new Date().toISOString(),
          resolved: false,
        });
      }

      const paramRows = params.rows || [];
      const co2Conc = paramRows.find((r: any) => (r.PARAMETER || "").toLowerCase().includes("co2_concentration"));
      if (co2Conc) {
        const val = parseFloat(co2Conc.VALUE || "0");
        if (val < 0.5) {
          newAlerts.push({
            id: "low-co2-concentration",
            severity: "warning",
            parameter: "CO2 Concentration",
            message: `CO2 concentration is ${(val * 100).toFixed(1)}% — below optimal threshold of 50%.`,
            timestamp: new Date().toISOString(),
            resolved: false,
          });
        }
      }
      setAlerts(newAlerts);

      // Permanence Confidence Score
      let score = 0;
      // Factor 1: Time — mineralization is inherently permanent; longer monitoring = more confidence
      const timeFactor = Math.min(durationDays / 365, 1) * 30; // up to 30 pts for 1 year
      score += timeFactor;
      // Factor 2: Net removal is positive
      score += netRemoval > 0 ? 25 : 0;
      // Factor 3: Low emission ratio
      score += grossCapture > 0 && totalEmissions / grossCapture < 0.3 ? 20 : grossCapture > 0 && totalEmissions / grossCapture < 0.5 ? 10 : 0;
      // Factor 4: Data completeness
      score += records.length >= 3 ? 15 : records.length >= 1 ? 8 : 0;
      // Factor 5: No critical alerts
      score += newAlerts.filter(a => a.severity === "critical").length === 0 ? 10 : 0;

      setConfidenceScore(Math.min(100, Math.round(score)));
    } catch (err) {
      console.error("Permanence data load error:", err);
    } finally {
      setLoading(false);
    }
  };

  const scoreColor = confidenceScore >= 80 ? "#10b981" : confidenceScore >= 60 ? "#f59e0b" : "#ef4444";
  const scoreLabel = confidenceScore >= 80 ? "High Confidence" : confidenceScore >= 60 ? "Moderate" : "Needs Attention";

  const storageColumns = [
    { title: "Period", dataIndex: "date", key: "date", render: (d: string) => <Text strong>{d}</Text> },
    { title: "CO2 Stored (tCO2)", dataIndex: "tCO2", key: "tCO2", render: (v: number) => v.toFixed(4) },
    { title: "Cumulative (tCO2)", dataIndex: "cumulativeTCO2", key: "cum", render: (v: number) => <Text strong style={{ color: "#10b981" }}>{v.toFixed(4)}</Text> },
    { title: "Method", dataIndex: "method", key: "method", render: (m: string) => <Tag color="blue">{m}</Tag> },
    { title: "Feedstock", dataIndex: "feedstock", key: "feed", render: (f: string) => f || "—" },
  ];

  const projectedPermanence = useMemo(() => {
    // Mineral carbonation is thermodynamically stable — project thousands of years
    const yearsMonitored = storageDurationDays / 365;
    return {
      mineralizationType: "Thermodynamically stable carbonate minerals",
      expectedDuration: "> 10,000 years",
      reversalRisk: "Negligible",
      storageForm: "CaCO3 / MgCO3 (solid mineral phase)",
      monitoringPeriod: `${yearsMonitored.toFixed(1)} years`,
    };
  }, [storageDurationDays]);

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><Spin size="large" /><Paragraph style={{ marginTop: 16 }}>Loading permanence data...</Paragraph></div>;
  }

  return (
    <div style={{ width: "100%" }}>
      {/* Header */}
      <div style={{
        background: "linear-gradient(135deg, #065f46 0%, #047857 50%, #10b981 100%)",
        borderRadius: 20, padding: "28px 32px", marginBottom: 24, color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <Title level={3} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>
              <SafetyOutlined style={{ marginRight: 10 }} /> Permanence Monitoring
            </Title>
            <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
              Long-term CO2 storage stability for {projectName}
            </Text>
          </div>
          <Button icon={<SyncOutlined />} onClick={loadPermanenceData} style={{ borderRadius: 10, fontWeight: 600, background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff" }}>
            Refresh
          </Button>
        </div>
      </div>

      {/* Score + Stats */}
      <Row gutter={[20, 20]} style={{ marginBottom: 24 }}>
        <Col xs={24} md={8}>
          <Card style={{ borderRadius: 16, textAlign: "center", height: "100%" }} bodyStyle={{ padding: "28px 20px" }}>
            <Progress
              type="dashboard"
              percent={confidenceScore}
              strokeColor={scoreColor}
              size={140}
              format={(p) => <span style={{ fontWeight: 800, fontSize: 28, color: scoreColor }}>{p}%</span>}
            />
            <div style={{ marginTop: 12 }}>
              <Tag color={confidenceScore >= 80 ? "green" : confidenceScore >= 60 ? "orange" : "red"} style={{ fontWeight: 700, fontSize: 13, padding: "4px 16px", borderRadius: 20 }}>
                {scoreLabel}
              </Tag>
            </div>
            <Text style={{ display: "block", marginTop: 8, color: "#64748b", fontSize: 12 }}>
              Permanence Confidence Score
            </Text>
          </Card>
        </Col>
        <Col xs={24} md={16}>
          <Row gutter={[16, 16]}>
            <Col xs={12} sm={8}>
              <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
                <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, textTransform: "uppercase" as const }}>Total Stored</Text>} value={totalStored.toFixed(4)} suffix="tCO2" valueStyle={{ fontWeight: 800, fontSize: 22, color: "#10b981" }} />
              </Card>
            </Col>
            <Col xs={12} sm={8}>
              <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
                <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, textTransform: "uppercase" as const }}>Monitoring</Text>} value={storageDurationDays} suffix="days" valueStyle={{ fontWeight: 800, fontSize: 22 }} />
              </Card>
            </Col>
            <Col xs={12} sm={8}>
              <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
                <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, textTransform: "uppercase" as const }}>Reversal Risk</Text>} value="Negligible" valueStyle={{ fontWeight: 700, fontSize: 16, color: "#10b981" }} />
              </Card>
            </Col>
            <Col xs={12} sm={8}>
              <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
                <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, textTransform: "uppercase" as const }}>Storage Form</Text>} value="Solid Carbonate" valueStyle={{ fontWeight: 700, fontSize: 14 }} />
              </Card>
            </Col>
            <Col xs={12} sm={8}>
              <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
                <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, textTransform: "uppercase" as const }}>Expected Duration</Text>} value="> 10,000 yrs" valueStyle={{ fontWeight: 700, fontSize: 16, color: "#065f46" }} />
              </Card>
            </Col>
            <Col xs={12} sm={8}>
              <Card style={{ borderRadius: 14 }} bodyStyle={{ padding: "16px 20px" }}>
                <Statistic title={<Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, textTransform: "uppercase" as const }}>Active Alerts</Text>} value={alerts.filter(a => !a.resolved).length} valueStyle={{ fontWeight: 800, fontSize: 22, color: alerts.filter(a => !a.resolved && a.severity === "critical").length > 0 ? "#ef4444" : "#64748b" }} />
              </Card>
            </Col>
          </Row>
        </Col>
      </Row>

      {/* Alerts */}
      {alerts.length > 0 && (
        <Card title={<Text strong><AlertOutlined style={{ marginRight: 6 }} /> Active Alerts</Text>} style={{ borderRadius: 16, marginBottom: 24 }}>
          {alerts.map((a) => (
            <Alert
              key={a.id}
              type={a.severity === "critical" ? "error" : a.severity === "warning" ? "warning" : "info"}
              message={<Text strong>{a.parameter}</Text>}
              description={a.message}
              showIcon
              style={{ marginBottom: 10, borderRadius: 10 }}
            />
          ))}
        </Card>
      )}

      {/* Permanence Profile */}
      <Card title={<Text strong><ExperimentOutlined style={{ marginRight: 6 }} /> Permanence Profile</Text>} style={{ borderRadius: 16, marginBottom: 24 }}>
        <Row gutter={[24, 16]}>
          {Object.entries(projectedPermanence).map(([key, val]) => (
            <Col xs={12} sm={8} key={key}>
              <div style={{ padding: "12px 16px", background: "#f0fdf4", borderRadius: 12, border: "1px solid rgba(16,185,129,0.15)" }}>
                <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, textTransform: "uppercase" as const, display: "block", marginBottom: 4 }}>
                  {key.replace(/([A-Z])/g, " $1").replace(/^./, (s: string) => s.toUpperCase())}
                </Text>
                <Text strong style={{ fontSize: 14, color: "#065f46" }}>{val}</Text>
              </div>
            </Col>
          ))}
        </Row>
      </Card>

      {/* Storage Timeline */}
      <Card title={<Text strong><LineChartOutlined style={{ marginRight: 6 }} /> CO2 Storage Timeline</Text>} style={{ borderRadius: 16, marginBottom: 24 }}>
        {storageRecords.length > 0 ? (
          <Table
            dataSource={storageRecords}
            columns={storageColumns}
            rowKey={(r) => r.date}
            pagination={storageRecords.length > 12 ? { pageSize: 12 } : false}
            size="small"
            style={{ borderRadius: 12 }}
          />
        ) : (
          <Empty description="No storage records yet. Ingest monitoring data to track permanence." />
        )}
      </Card>

      {/* Score Methodology */}
      <Card title={<Text strong><BarChartOutlined style={{ marginRight: 6 }} /> Score Methodology</Text>} style={{ borderRadius: 16 }} bodyStyle={{ padding: "16px 24px" }}>
        <Paragraph style={{ color: "#64748b", fontSize: 13 }}>
          The Permanence Confidence Score is calculated from five factors:
        </Paragraph>
        <Timeline items={[
          { color: "#10b981", children: <Text style={{ fontSize: 13 }}><strong>Time Factor (0-30 pts):</strong> Duration of monitoring — longer observation increases confidence</Text> },
          { color: "#10b981", children: <Text style={{ fontSize: 13 }}><strong>Net Removal (0-25 pts):</strong> Positive net CO2 removal confirms active sequestration</Text> },
          { color: "#10b981", children: <Text style={{ fontSize: 13 }}><strong>Emission Ratio (0-20 pts):</strong> Low lifecycle emissions relative to gross capture</Text> },
          { color: "#10b981", children: <Text style={{ fontSize: 13 }}><strong>Data Completeness (0-15 pts):</strong> Multiple monitoring periods provide trend confidence</Text> },
          { color: "#10b981", children: <Text style={{ fontSize: 13 }}><strong>Alert Status (0-10 pts):</strong> Absence of critical alerts indicates stable storage</Text> },
        ]} />
      </Card>
    </div>
  );
};

export default PermanenceMonitoring;
