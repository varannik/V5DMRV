"use client";

import React, { useState, useEffect } from "react";
import {
  Card, Typography, Button, Progress, Tag, Row, Col, Spin, Space, Alert,
  notification, Collapse,
} from "antd";
import {
  ThunderboltOutlined, CheckCircleOutlined, WarningOutlined, CloseCircleOutlined,
  RocketOutlined, SyncOutlined, SafetyCertificateOutlined, BulbOutlined,
} from "@ant-design/icons";
import { getAIVerificationPreCheck } from "../../services/api/isometricAPI";

const { Title, Text, Paragraph } = Typography;

interface PreCheckResult {
  readinessScore: number;
  prediction: string;
  predictionLabel: string;
  checks: Array<{
    check: string;
    status: "pass" | "fail" | "warning";
    detail: string;
    weight: number;
  }>;
  summary: string;
}

const AIVerificationPreCheck: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PreCheckResult | null>(null);

  const runPreCheck = async () => {
    setLoading(true);
    try {
      const diag = JSON.parse(localStorage.getItem("diagnostic_results") || "{}");
      const params = JSON.parse(localStorage.getItem("liveIntelligentParams") || '{"rows":[]}');
      const progressRaw = localStorage.getItem("isometricSubmissionProgress");
      const progress = progressRaw ? JSON.parse(progressRaw) : null;
      const projectId = localStorage.getItem("isometricProjectId") || "";

      const submissionData = {
        netCO2Removal: diag.net_co2_removal || 0,
        grossCapture: diag.gross_capture || 0,
        totalEmissions: diag.total_emissions || 0,
        datapointCount: (params.rows || []).length,
        hasMonitoringData: (params.rows || []).length > 0,
        componentCount: (params.rows || []).filter((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION").length,
        hasLCA: (params.rows || []).some((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION"),
        startDate: localStorage.getItem("projectStartDate") || "",
        endDate: localStorage.getItem("projectEndDate") || "",
        isometricProjectId: projectId,
        hasVerifier: false,
        dqrScore: diag.isEligible ? 85 : diag.net_co2_removal > 0 ? 60 : 0,
        isEligible: diag.isEligible || false,
      };

      const resp = await getAIVerificationPreCheck({ projectId, submissionData });
      if (resp?.data) {
        setResult(resp.data);
      } else {
        // Fallback local check if backend unavailable
        runLocalPreCheck(submissionData);
      }
    } catch (err: any) {
      console.warn("Backend pre-check unavailable, running locally:", err.message);
      const diag = JSON.parse(localStorage.getItem("diagnostic_results") || "{}");
      const params = JSON.parse(localStorage.getItem("liveIntelligentParams") || '{"rows":[]}');
      runLocalPreCheck({
        netCO2Removal: diag.net_co2_removal || 0,
        datapointCount: (params.rows || []).length,
        hasMonitoringData: (params.rows || []).length > 0,
        componentCount: (params.rows || []).filter((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION").length,
        hasLCA: (params.rows || []).some((r: any) => (r.SOURCE || "").toUpperCase() === "LCA_CALCULATION"),
        startDate: localStorage.getItem("projectStartDate") || "",
        endDate: localStorage.getItem("projectEndDate") || "",
        isometricProjectId: localStorage.getItem("isometricProjectId") || "",
        hasVerifier: false,
        dqrScore: diag.isEligible ? 85 : diag.net_co2_removal > 0 ? 60 : 0,
      });
    } finally {
      setLoading(false);
    }
  };

  const runLocalPreCheck = (data: any) => {
    const checks: PreCheckResult["checks"] = [];
    let score = 0;

    if (data.netCO2Removal > 0) { checks.push({ check: "Net CO2 Removal", status: "pass", detail: `${data.netCO2Removal.toFixed(4)} tCO2`, weight: 20 }); score += 20; }
    else { checks.push({ check: "Net CO2 Removal", status: "fail", detail: "Zero or negative — will be rejected", weight: 20 }); }

    if (data.hasMonitoringData) { checks.push({ check: "Monitoring Data", status: "pass", detail: `${data.datapointCount} datapoints`, weight: 15 }); score += 15; }
    else { checks.push({ check: "Monitoring Data", status: "fail", detail: "No data — upload in Data Ingestion", weight: 15 }); }

    if (data.hasLCA) { checks.push({ check: "LCA Components", status: "pass", detail: `${data.componentCount} components`, weight: 15 }); score += 15; }
    else { checks.push({ check: "LCA Components", status: "warning", detail: "No LCA components", weight: 15 }); score += 5; }

    if (data.startDate && data.endDate) { checks.push({ check: "Reporting Period", status: "pass", detail: `${data.startDate} — ${data.endDate}`, weight: 10 }); score += 10; }
    else { checks.push({ check: "Reporting Period", status: "warning", detail: "Dates not specified", weight: 10 }); score += 3; }

    if (data.isometricProjectId) { checks.push({ check: "Project Linked", status: "pass", detail: data.isometricProjectId, weight: 10 }); score += 10; }
    else { checks.push({ check: "Project Linked", status: "fail", detail: "No Isometric project linked", weight: 10 }); }

    if (data.dqrScore >= 80) { checks.push({ check: "Data Quality", status: "pass", detail: `Score: ${data.dqrScore}%`, weight: 15 }); score += 15; }
    else if (data.dqrScore > 0) { checks.push({ check: "Data Quality", status: "warning", detail: `Score: ${data.dqrScore}%`, weight: 15 }); score += 8; }
    else { checks.push({ check: "Data Quality", status: "warning", detail: "Not completed", weight: 15 }); }

    checks.push({ check: "Verifier Assigned", status: "warning", detail: "Verifier not yet assigned", weight: 15 }); score += 5;

    const readinessScore = Math.round(score);
    const prediction = readinessScore >= 80 ? "likely_pass" : readinessScore >= 50 ? "needs_attention" : "likely_fail";

    setResult({
      readinessScore,
      prediction,
      predictionLabel: prediction === "likely_pass" ? "Likely to Pass" : prediction === "needs_attention" ? "Needs Attention" : "Likely to Fail",
      checks,
      summary: readinessScore >= 80 ? "Your submission looks ready." : readinessScore >= 50 ? "Some issues need attention." : "Several issues must be resolved.",
    });
  };

  const scoreColor = result ? (result.readinessScore >= 80 ? "#10b981" : result.readinessScore >= 50 ? "#f59e0b" : "#ef4444") : "#94a3b8";
  const statusIcon = (s: string) => s === "pass" ? <CheckCircleOutlined style={{ color: "#10b981" }} /> : s === "fail" ? <CloseCircleOutlined style={{ color: "#ef4444" }} /> : <WarningOutlined style={{ color: "#f59e0b" }} />;

  return (
    <div style={{ width: "100%" }}>
      <div style={{
        background: "linear-gradient(135deg, #7c2d12 0%, #c2410c 50%, #f97316 100%)",
        borderRadius: 20, padding: "28px 32px", marginBottom: 24, color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <Title level={3} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>
              <ThunderboltOutlined style={{ marginRight: 10 }} /> AI Verification Pre-Check
            </Title>
            <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
              Predict submission outcome before sending to Isometric
            </Text>
          </div>
          <Button
            type="primary"
            icon={loading ? <SyncOutlined spin /> : <RocketOutlined />}
            onClick={runPreCheck}
            loading={loading}
            size="large"
            style={{ borderRadius: 12, fontWeight: 700, background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.4)", height: 48, fontSize: 15 }}
          >
            {result ? "Re-run Pre-Check" : "Run Pre-Check"}
          </Button>
        </div>
      </div>

      {!result && !loading && (
        <Card style={{ borderRadius: 16, textAlign: "center", padding: 40 }}>
          <ThunderboltOutlined style={{ fontSize: 48, color: "#f97316", marginBottom: 16 }} />
          <Title level={4}>Ready to Analyze Your Submission</Title>
          <Paragraph style={{ color: "#64748b", maxWidth: 500, margin: "0 auto 24px" }}>
            The AI Pre-Check will analyze your data across 7 verification criteria and predict
            whether your submission will pass Isometric verification.
          </Paragraph>
          <Button type="primary" size="large" icon={<RocketOutlined />} onClick={runPreCheck} loading={loading}
            style={{ borderRadius: 12, fontWeight: 700, background: "#f97316", borderColor: "#f97316", height: 48, paddingInline: 32 }}>
            Run Pre-Check Now
          </Button>
        </Card>
      )}

      {loading && (
        <Card style={{ borderRadius: 16, textAlign: "center", padding: 60 }}>
          <Spin size="large" />
          <Paragraph style={{ marginTop: 16, color: "#64748b" }}>Analyzing submission data against verification criteria...</Paragraph>
        </Card>
      )}

      {result && !loading && (
        <>
          {/* Score Card */}
          <Row gutter={[20, 20]} style={{ marginBottom: 24 }}>
            <Col xs={24} md={8}>
              <Card style={{ borderRadius: 16, textAlign: "center", height: "100%" }} bodyStyle={{ padding: "28px 20px" }}>
                <Progress
                  type="dashboard"
                  percent={result.readinessScore}
                  strokeColor={scoreColor}
                  size={160}
                  format={(p) => <span style={{ fontWeight: 800, fontSize: 32, color: scoreColor }}>{p}%</span>}
                />
                <div style={{ marginTop: 12 }}>
                  <Tag
                    color={result.prediction === "likely_pass" ? "green" : result.prediction === "needs_attention" ? "orange" : "red"}
                    style={{ fontWeight: 700, fontSize: 14, padding: "6px 20px", borderRadius: 20 }}
                  >
                    {result.predictionLabel}
                  </Tag>
                </div>
                <Text style={{ display: "block", marginTop: 8, color: "#64748b", fontSize: 13 }}>
                  Verification Readiness
                </Text>
              </Card>
            </Col>
            <Col xs={24} md={16}>
              <Card style={{ borderRadius: 16, height: "100%" }} bodyStyle={{ padding: "24px 28px" }}>
                <Alert
                  type={result.prediction === "likely_pass" ? "success" : result.prediction === "needs_attention" ? "warning" : "error"}
                  message={<Text strong>{result.predictionLabel}</Text>}
                  description={result.summary}
                  showIcon
                  style={{ borderRadius: 12, marginBottom: 20 }}
                />
                <Text strong style={{ fontSize: 14, display: "block", marginBottom: 12 }}>Verification Checks</Text>
                <Space direction="vertical" style={{ width: "100%" }} size={8}>
                  {result.checks.map((c, i) => (
                    <div key={i} style={{
                      display: "flex", alignItems: "center", gap: 12, padding: "10px 16px",
                      borderRadius: 10, background: c.status === "pass" ? "#f0fdf4" : c.status === "fail" ? "#fef2f2" : "#fffbeb",
                      border: `1px solid ${c.status === "pass" ? "rgba(16,185,129,0.15)" : c.status === "fail" ? "rgba(239,68,68,0.15)" : "rgba(234,179,8,0.15)"}`,
                    }}>
                      {statusIcon(c.status)}
                      <div style={{ flex: 1 }}>
                        <Text strong style={{ fontSize: 13 }}>{c.check}</Text>
                        <Text style={{ fontSize: 12, color: "#64748b", display: "block" }}>{c.detail}</Text>
                      </div>
                      <Tag color={c.status === "pass" ? "green" : c.status === "fail" ? "red" : "orange"} style={{ borderRadius: 6, fontWeight: 600 }}>
                        {c.status === "pass" ? "Pass" : c.status === "fail" ? "Fail" : "Warning"}
                      </Tag>
                    </div>
                  ))}
                </Space>
              </Card>
            </Col>
          </Row>

          {/* Recommendations */}
          {result.checks.some(c => c.status !== "pass") && (
            <Card
              title={<Text strong><BulbOutlined style={{ marginRight: 6 }} /> Recommendations</Text>}
              style={{ borderRadius: 16 }}
            >
              <Space direction="vertical" style={{ width: "100%" }} size={8}>
                {result.checks.filter(c => c.status !== "pass").map((c, i) => (
                  <Alert
                    key={i}
                    type={c.status === "fail" ? "error" : "warning"}
                    message={c.check}
                    description={c.detail}
                    showIcon
                    style={{ borderRadius: 10 }}
                  />
                ))}
              </Space>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export default AIVerificationPreCheck;
