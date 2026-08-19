"use client";

import React, { useState, useEffect } from "react";
import {
  Card, Typography, Button, Select, Row, Col, Tag, Table, Spin, Space, Alert,
  Progress, Descriptions, Divider, notification, Empty,
} from "antd";
import {
  FileTextOutlined, DownloadOutlined, CheckCircleOutlined, GlobalOutlined,
  SafetyCertificateOutlined, SyncOutlined, ClockCircleOutlined, LoadingOutlined,
} from "@ant-design/icons";

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

interface RegulatoryFramework {
  id: string;
  name: string;
  shortName: string;
  color: string;
  description: string;
  requiredFields: string[];
  status: "ready" | "partial" | "unavailable";
  coverage: number;
}

interface GeneratedReport {
  id: string;
  framework: string;
  frameworkId: string;
  generatedAt: string;
  status: "complete" | "draft";
  dataCompleteness: number;
}

const RegulatoryReportGenerator: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<string | null>(null);
  const [frameworks, setFrameworks] = useState<RegulatoryFramework[]>([]);
  const [generatedReports, setGeneratedReports] = useState<GeneratedReport[]>([]);
  const [selectedFramework, setSelectedFramework] = useState<string | null>(null);
  const [projectData, setProjectData] = useState<any>({});

  useEffect(() => {
    loadProjectData();
  }, []);

  const loadProjectData = () => {
    setLoading(true);
    try {
      const pname = localStorage.getItem("isometricProjectName") || "Current Project";
      const diag = JSON.parse(localStorage.getItem("diagnostic_results") || "{}");
      const params = JSON.parse(localStorage.getItem("liveIntelligentParams") || '{"rows":[]}');
      const progressRaw = localStorage.getItem("isometricSubmissionProgress");
      const progress = progressRaw ? JSON.parse(progressRaw) : null;
      const methodology = localStorage.getItem("selectedMethodology") || "ISO000000";

      const data = {
        projectName: pname,
        netRemoval: diag.net_co2_removal || 0,
        grossCapture: diag.gross_capture || 0,
        totalEmissions: diag.total_emissions || 0,
        methodology,
        hasLCA: (params.rows || []).some((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION"),
        hasDQR: !!diag.net_co2_removal,
        hasSubmission: !!progress,
        isEligible: diag.isEligible || false,
        parameterCount: (params.rows || []).length,
        startDate: localStorage.getItem("projectStartDate") || "",
        endDate: localStorage.getItem("projectEndDate") || "",
      };
      setProjectData(data);

      const fws: RegulatoryFramework[] = [
        {
          id: "eu-crcf",
          name: "EU Carbon Removal Certification Framework",
          shortName: "EU CRCF",
          color: "#1d4ed8",
          description: "European Union regulatory framework for certifying carbon removal activities. Requires quantification methodology, permanence assessment, and sustainability criteria.",
          requiredFields: ["Net CO2 Removal", "Methodology", "Permanence Assessment", "Monitoring Data", "LCA"],
          status: data.hasLCA && data.hasDQR && data.netRemoval > 0 ? "ready" : data.hasLCA || data.hasDQR ? "partial" : "unavailable",
          coverage: [data.netRemoval > 0, data.hasLCA, data.hasDQR, data.methodology, data.startDate].filter(Boolean).length * 20,
        },
        {
          id: "sbti",
          name: "Science Based Targets initiative (SBTi)",
          shortName: "SBTi",
          color: "#059669",
          description: "SBTi Net-Zero Standard guidance for beyond value chain mitigation (BVCM) with carbon removal credits. Requires additionality, permanence, and measurement verification.",
          requiredFields: ["Net CO2 Removal", "Methodology", "Verification Status", "Additionality Evidence"],
          status: data.hasDQR && data.netRemoval > 0 ? "ready" : data.hasDQR ? "partial" : "unavailable",
          coverage: [data.netRemoval > 0, data.hasDQR, data.hasSubmission, data.methodology].filter(Boolean).length * 25,
        },
        {
          id: "icvcm",
          name: "Integrity Council for VCM (ICVCM CCP)",
          shortName: "ICVCM CCP",
          color: "#7c3aed",
          description: "Core Carbon Principles assessment for high-integrity voluntary carbon credits. Covers additionality, permanence, robust quantification, and sustainable development.",
          requiredFields: ["Quantification", "Permanence", "Third-Party Verification", "Registry Listing"],
          status: data.hasSubmission && data.hasDQR ? "ready" : data.hasDQR ? "partial" : "unavailable",
          coverage: [data.netRemoval > 0, data.hasDQR, data.hasSubmission, data.hasLCA].filter(Boolean).length * 25,
        },
        {
          id: "iso14064",
          name: "ISO 14064-2:2019",
          shortName: "ISO 14064",
          color: "#dc2626",
          description: "International standard for quantification, monitoring, and reporting of greenhouse gas emission reductions and removal enhancements at the project level.",
          requiredFields: ["Baseline Scenario", "Project Boundary", "GHG Sources/Sinks", "Monitoring Plan", "Net GHG Removals"],
          status: data.hasLCA && data.hasDQR ? "ready" : "partial",
          coverage: [data.netRemoval > 0, data.hasLCA, data.hasDQR, data.methodology, data.parameterCount > 5].filter(Boolean).length * 20,
        },
      ];
      setFrameworks(fws);

      const savedReports = JSON.parse(localStorage.getItem("generatedRegulatoryReports") || "[]");
      setGeneratedReports(savedReports);
    } catch (err) {
      console.error("Regulatory report data error:", err);
    } finally {
      setLoading(false);
    }
  };

  const buildPDFHTML = (fw: RegulatoryFramework): string => {
    const d = projectData;
    const dateStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    const paramRows = JSON.parse(localStorage.getItem("liveIntelligentParams") || '{"rows":[]}').rows || [];
    const lcaRows = paramRows.filter((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION");
    const monitoringRows = paramRows.filter((r: any) => (r.SOURCE || "").toUpperCase() !== "LCA_CALCULATION");

    const paramTable = paramRows.length > 0
      ? `<table class="data-table"><thead><tr><th>Parameter</th><th>Value</th><th>Unit</th><th>Source</th></tr></thead><tbody>${paramRows.slice(0, 25).map((r: any) =>
          `<tr><td>${r.PARAMETER || "—"}</td><td>${r.VALUE ?? "—"}</td><td>${r.UNIT || "—"}</td><td>${r.SOURCE || "—"}</td></tr>`
        ).join("")}</tbody></table>`
      : `<p class="note">No parameter data available.</p>`;

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Inter', -apple-system, sans-serif; color: #1e293b; line-height: 1.6; padding: 40px; }
      .header { border-bottom: 3px solid ${fw.color}; padding-bottom: 20px; margin-bottom: 30px; }
      .header h1 { font-size: 22px; font-weight: 800; color: ${fw.color}; }
      .header .subtitle { font-size: 13px; color: #64748b; margin-top: 4px; }
      .badge { display: inline-block; background: ${fw.color}; color: #fff; padding: 3px 12px; border-radius: 6px; font-size: 11px; font-weight: 700; margin-bottom: 8px; }
      .meta-row { display: flex; gap: 30px; margin-bottom: 24px; flex-wrap: wrap; }
      .meta-item { flex: 1; min-width: 140px; }
      .meta-item .label { font-size: 10px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; }
      .meta-item .value { font-size: 14px; font-weight: 600; color: #1e293b; }
      h2 { font-size: 16px; font-weight: 700; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 24px 0 12px; }
      .section { margin-bottom: 16px; }
      .data-table { width: 100%; border-collapse: collapse; font-size: 12px; margin: 10px 0 20px; }
      .data-table th { background: #f1f5f9; font-weight: 700; text-align: left; padding: 8px 10px; border: 1px solid #e2e8f0; color: #475569; font-size: 11px; text-transform: uppercase; }
      .data-table td { padding: 6px 10px; border: 1px solid #e2e8f0; }
      .data-table tr:nth-child(even) { background: #f8fafc; }
      .summary-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 14px 18px; margin: 12px 0; }
      .summary-box.warn { background: #fffbeb; border-color: #fde68a; }
      .kv { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #e2e8f0; font-size: 13px; }
      .kv:last-child { border-bottom: none; }
      .kv .k { color: #64748b; font-weight: 500; }
      .kv .v { font-weight: 600; }
      .note { font-size: 12px; color: #94a3b8; font-style: italic; }
      .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; text-align: center; }
      @media print { body { padding: 20px; } }
    </style></head><body>
      <div class="header">
        <div class="badge">${fw.shortName}</div>
        <h1>${fw.name}</h1>
        <div class="subtitle">Compliance Report — Generated by MinRV dMRV Platform</div>
      </div>

      <div class="meta-row">
        <div class="meta-item"><div class="label">Project</div><div class="value">${d.projectName || "N/A"}</div></div>
        <div class="meta-item"><div class="label">Date Generated</div><div class="value">${dateStr}</div></div>
        <div class="meta-item"><div class="label">Methodology</div><div class="value">${d.methodology || "N/A"}</div></div>
        <div class="meta-item"><div class="label">Report Status</div><div class="value">${fw.status === "ready" ? "Complete" : "Draft"}</div></div>
      </div>

      <h2>1. Carbon Removal Quantification</h2>
      <div class="summary-box">
        <div class="kv"><span class="k">Net CO₂ Removal</span><span class="v">${(d.netRemoval || 0).toFixed(4)} tCO₂</span></div>
        <div class="kv"><span class="k">Gross CO₂ Capture</span><span class="v">${(d.grossCapture || 0).toFixed(4)} tCO₂</span></div>
        <div class="kv"><span class="k">Total Lifecycle Emissions</span><span class="v">${(d.totalEmissions || 0).toFixed(4)} tCO₂e</span></div>
        <div class="kv"><span class="k">Removal Efficiency</span><span class="v">${d.grossCapture > 0 ? ((d.netRemoval / d.grossCapture) * 100).toFixed(1) : "N/A"}%</span></div>
      </div>

      <h2>2. Lifecycle Assessment (LCA)</h2>
      <div class="section">
        <div class="kv"><span class="k">LCA Completed</span><span class="v">${d.hasLCA ? "Yes" : "No"}</span></div>
        <div class="kv"><span class="k">Emission Sources Identified</span><span class="v">${lcaRows.length}</span></div>
      </div>
      ${lcaRows.length > 0
        ? `<table class="data-table"><thead><tr><th>Parameter</th><th>Value</th><th>Unit</th></tr></thead><tbody>${lcaRows.map((r: any) =>
            `<tr><td>${r.PARAMETER || "—"}</td><td>${r.VALUE ?? "—"}</td><td>${r.UNIT || "—"}</td></tr>`
          ).join("")}</tbody></table>`
        : `<p class="note">No LCA entries recorded.</p>`}

      <h2>3. Monitoring Data</h2>
      <div class="section">
        <div class="kv"><span class="k">Total Parameters Monitored</span><span class="v">${paramRows.length}</span></div>
        <div class="kv"><span class="k">Monitoring Period</span><span class="v">${d.startDate || "N/A"} — ${d.endDate || "N/A"}</span></div>
        <div class="kv"><span class="k">Data Quality Review</span><span class="v">${d.hasDQR ? "Passed" : "Not completed"}</span></div>
        <div class="kv"><span class="k">Eligibility</span><span class="v">${d.isEligible ? "Eligible for credit issuance" : "Under review"}</span></div>
      </div>

      <h2>4. Full Parameter Registry</h2>
      ${paramTable}

      <h2>5. Permanence Assessment</h2>
      <div class="summary-box">
        <div class="kv"><span class="k">Storage Mechanism</span><span class="v">Mineral Carbonation (CaCO₃ / MgCO₃)</span></div>
        <div class="kv"><span class="k">Expected Duration</span><span class="v">&gt; 10,000 years</span></div>
        <div class="kv"><span class="k">Reversal Risk</span><span class="v">Negligible (thermodynamically stable)</span></div>
        <div class="kv"><span class="k">Storage Type</span><span class="v">Solid mineral phase — geologically permanent</span></div>
      </div>

      <h2>6. Verification & Registry</h2>
      <div class="section">
        <div class="kv"><span class="k">Registry</span><span class="v">Isometric Certify</span></div>
        <div class="kv"><span class="k">Submitted to Registry</span><span class="v">${d.hasSubmission ? "Yes" : "No"}</span></div>
        <div class="kv"><span class="k">Verification Body</span><span class="v">${d.hasSubmission ? "Isometric-assigned VVB" : "Pending"}</span></div>
        <div class="kv"><span class="k">Credit Type</span><span class="v">CORC (Carbon Removal Credit)</span></div>
      </div>

      ${fw.status !== "ready" ? `<div class="summary-box warn"><strong>Note:</strong> This is a draft report. Some required data fields are incomplete. Data coverage: ${fw.coverage}%.</div>` : ""}

      <div class="footer">
        <p>This report was auto-generated by MinRV dMRV Platform on ${dateStr}.</p>
        <p>Data sourced from project monitoring, lifecycle assessment, and Isometric Certify registry.</p>
        <p>MinRV — Digital MRV for Permanent Carbon Removal</p>
      </div>
    </body></html>`;
  };

  const downloadPDF = (report: GeneratedReport) => {
    const fw = frameworks.find(f => f.id === report.frameworkId);
    if (!fw) {
      notification.error({ message: "Framework not found for this report." });
      return;
    }

    const html = buildPDFHTML(fw);
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      notification.error({ message: "Pop-up blocked", description: "Please allow pop-ups for this site to download PDFs." });
      return;
    }
    printWindow.document.write(html);
    printWindow.document.close();
    // Wait for fonts to load then trigger print dialog (which can save as PDF)
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 800);
  };

  const generateReport = async (frameworkId: string) => {
    setGenerating(frameworkId);
    const fw = frameworks.find(f => f.id === frameworkId);
    if (!fw) return;

    await new Promise(r => setTimeout(r, 1500));

    const report: GeneratedReport = {
      id: `report_${frameworkId}_${Date.now()}`,
      framework: fw.shortName,
      frameworkId: fw.id,
      generatedAt: new Date().toISOString(),
      status: fw.status === "ready" ? "complete" : "draft",
      dataCompleteness: fw.coverage,
    };

    const updated = [report, ...generatedReports];
    setGeneratedReports(updated);
    localStorage.setItem("generatedRegulatoryReports", JSON.stringify(updated));
    setGenerating(null);

    // Auto-download the PDF
    downloadPDF(report);
    notification.success({ message: "Report Generated", description: `${fw.shortName} report has been generated and is ready to save.`, duration: 4 });
  };

  const [exporting, setExporting] = useState<string | null>(null);

  const statusColors: Record<string, string> = { ready: "green", partial: "orange", unavailable: "default" };
  const statusLabels: Record<string, string> = { ready: "Ready to Generate", partial: "Partial Data", unavailable: "Not Enough Data" };

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><Spin size="large" /></div>;
  }

  return (
    <div style={{ width: "100%" }}>
      <div style={{
        background: "linear-gradient(135deg, #312e81 0%, #4338ca 50%, #6366f1 100%)",
        borderRadius: 20, padding: "28px 32px", marginBottom: 24, color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <Title level={3} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>
              <GlobalOutlined style={{ marginRight: 10 }} /> Regulatory Report Generator
            </Title>
            <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
              Generate compliance-ready reports for EU CRCF, SBTi, ICVCM, and ISO 14064
            </Text>
          </div>
          <Button icon={<SyncOutlined />} onClick={loadProjectData} style={{ borderRadius: 10, fontWeight: 600, background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)", color: "#fff" }}>
            Refresh Data
          </Button>
        </div>
      </div>

      {/* Project Data Summary */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }} bodyStyle={{ padding: "20px 28px" }}>
        <Text strong style={{ fontSize: 14, marginBottom: 12, display: "block" }}>Project Data Available</Text>
        <Row gutter={[16, 12]}>
          {[
            { label: "Net CO2 Removal", value: `${projectData.netRemoval?.toFixed(4) || 0} tCO2`, ok: projectData.netRemoval > 0 },
            { label: "LCA Completed", value: projectData.hasLCA ? "Yes" : "No", ok: projectData.hasLCA },
            { label: "DQR Completed", value: projectData.hasDQR ? "Yes" : "No", ok: projectData.hasDQR },
            { label: "Submitted to Registry", value: projectData.hasSubmission ? "Yes" : "No", ok: projectData.hasSubmission },
            { label: "Methodology", value: projectData.methodology || "Not set", ok: !!projectData.methodology },
          ].map(item => (
            <Col xs={12} sm={8} md={4} key={item.label}>
              <div style={{ padding: "10px 14px", borderRadius: 10, background: item.ok ? "#f0fdf4" : "#fef2f2", border: `1px solid ${item.ok ? "rgba(16,185,129,0.2)" : "rgba(239,68,68,0.2)"}`, textAlign: "center" }}>
                <Text style={{ fontSize: 11, color: "#64748b", display: "block" }}>{item.label}</Text>
                <Text strong style={{ color: item.ok ? "#059669" : "#dc2626", fontSize: 13 }}>{item.value}</Text>
              </div>
            </Col>
          ))}
        </Row>
      </Card>

      {/* Frameworks */}
      <Row gutter={[20, 20]} style={{ marginBottom: 24 }}>
        {frameworks.map(fw => (
          <Col xs={24} sm={12} key={fw.id}>
            <Card
              style={{ borderRadius: 16, border: selectedFramework === fw.id ? `2px solid ${fw.color}` : "1px solid #e2e8f0", cursor: "pointer", height: "100%" }}
              bodyStyle={{ padding: "22px 24px" }}
              onClick={() => setSelectedFramework(fw.id)}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div>
                  <Tag color={fw.color} style={{ fontWeight: 700, borderRadius: 8, marginBottom: 6 }}>{fw.shortName}</Tag>
                  <Title level={5} style={{ margin: 0 }}>{fw.name}</Title>
                </div>
                <Tag color={statusColors[fw.status]} style={{ borderRadius: 8 }}>{statusLabels[fw.status]}</Tag>
              </div>
              <Paragraph style={{ fontSize: 13, color: "#64748b", marginBottom: 12 }}>{fw.description}</Paragraph>
              <div style={{ marginBottom: 12 }}>
                <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block", marginBottom: 6 }}>REQUIRED FIELDS</Text>
                <Space wrap size={4}>
                  {fw.requiredFields.map(f => <Tag key={f} style={{ borderRadius: 6, fontSize: 11 }}>{f}</Tag>)}
                </Space>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ flex: 1, marginRight: 16 }}>
                  <Text style={{ fontSize: 11, color: "#64748b" }}>Data Coverage</Text>
                  <Progress percent={fw.coverage} size="small" strokeColor={fw.color} />
                </div>
                <Button
                  type="primary"
                  icon={generating === fw.id ? <SyncOutlined spin /> : <FileTextOutlined />}
                  disabled={fw.status === "unavailable" || generating !== null}
                  loading={generating === fw.id}
                  onClick={(e) => { e.stopPropagation(); generateReport(fw.id); }}
                  style={{ borderRadius: 10, fontWeight: 600, background: fw.color, borderColor: fw.color }}
                >
                  Generate
                </Button>
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      {/* Generated Reports History */}
      <Card title={<Text strong><ClockCircleOutlined style={{ marginRight: 6 }} /> Generated Reports</Text>} style={{ borderRadius: 16 }}>
        {generatedReports.length > 0 ? (
          <Table
            dataSource={generatedReports}
            rowKey="id"
            pagination={false}
            size="small"
            columns={[
              { title: "Framework", dataIndex: "framework", key: "fw", render: (fw: string) => <Tag color="blue" style={{ borderRadius: 6, fontWeight: 600 }}>{fw}</Tag> },
              { title: "Generated", dataIndex: "generatedAt", key: "date", render: (d: string) => new Date(d).toLocaleString() },
              { title: "Status", dataIndex: "status", key: "status", render: (s: string) => <Tag color={s === "complete" ? "green" : "orange"} style={{ borderRadius: 6 }}>{s === "complete" ? "Complete" : "Draft"}</Tag> },
              { title: "Completeness", dataIndex: "dataCompleteness", key: "comp", render: (v: number) => <Progress percent={v} size="small" style={{ width: 100 }} /> },
              {
                title: "Action", key: "action",
                render: (_: any, record: GeneratedReport) => (
                  <Button
                    size="small"
                    type="primary"
                    icon={exporting === record.id ? <LoadingOutlined /> : <DownloadOutlined />}
                    loading={exporting === record.id}
                    style={{ borderRadius: 8, fontWeight: 600 }}
                    onClick={() => {
                      setExporting(record.id);
                      downloadPDF(record);
                      setTimeout(() => setExporting(null), 1500);
                    }}
                  >
                    Export PDF
                  </Button>
                ),
              },
            ]}
          />
        ) : (
          <Empty description="No reports generated yet. Select a framework above and click Generate." />
        )}
      </Card>
    </div>
  );
};

export default RegulatoryReportGenerator;
