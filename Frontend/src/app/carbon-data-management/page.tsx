"use client";

import React, { useEffect, useState } from "react";
import { Card, Row, Col, Typography, Tag, Button, Spin, Empty, Progress, Timeline, Statistic } from "antd";
import {
  ProjectOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExperimentOutlined,
  DatabaseOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  BarChartOutlined,
  CloudUploadOutlined,
  EyeOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/navigation";
import ReadinessScore from "../components/ReadinessScore";

const { Title, Text, Paragraph } = Typography;

interface ProjectSummary {
  name: string;
  id: string;
  registry: string;
  isometricId?: string;
}

interface SubmissionStatus {
  status: string;
  statementId?: string;
  projectName?: string;
  updatedAt?: string;
}

export default function CarbonDataManagementPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState("");
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [submissionStatus, setSubmissionStatus] = useState<SubmissionStatus | null>(null);
  const [dqScore, setDqScore] = useState<number | null>(null);
  const [recentActions, setRecentActions] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    try {
      // Login writes the user profile to both "auth" and "authData" historically.
      // Prefer the canonical "auth" key used by the sidebar for consistency.
      const authRaw =
        localStorage.getItem("auth") || localStorage.getItem("authData");
      if (authRaw) {
        const parsed = JSON.parse(authRaw);
        const name =
          parsed?.name ||
          parsed?.fullName ||
          parsed?.email?.split("@")[0] ||
          "";
        setUserName(name);
      }

      const isConnected = localStorage.getItem("isometricConnected") === "true";
      setConnected(isConnected);

      const selectedProject = localStorage.getItem("selectedProject");
      const selectedProjectId = localStorage.getItem("selectedProjectId");
      const isoProjectId = localStorage.getItem("isometricProjectId");
      const isoProjectName = localStorage.getItem("isometricProjectName");
      const registry = localStorage.getItem("selectedRegistry") || localStorage.getItem("verifiedRegistry") || "";

      const projectList: ProjectSummary[] = [];
      if (selectedProject || selectedProjectId) {
        const proj = selectedProject ? JSON.parse(selectedProject) : null;
        projectList.push({
          name: proj?.name || isoProjectName || "Current Project",
          id: selectedProjectId || proj?.project_id || "",
          registry: registry,
          isometricId: isoProjectId || undefined,
        });
      }
      setProjects(projectList);

      const diagRaw = localStorage.getItem("diagnostic_results");
      if (diagRaw) {
        const diag = JSON.parse(diagRaw);
        if (diag.net_co2_removal > 0) {
          const score = diag.isEligible ? 92 : diag.net_co2_removal > 0 ? 75 : 40;
          setDqScore(score);
        }
      }

      const progressRaw = localStorage.getItem("isometricSubmissionProgress");
      if (progressRaw) {
        const progress = JSON.parse(progressRaw);
        const allFinished = progress.steps?.every((s: any) => s.status === "finish");
        const pending = progress.steps?.find((s: any) => s.status === "warning");
        if (allFinished) {
          setSubmissionStatus({ status: "submitted", projectName: isoProjectName || "" });
        } else if (pending) {
          setSubmissionStatus({ status: "awaiting_verifier", projectName: isoProjectName || "" });
        } else if (progress.steps?.some((s: any) => s.status === "process")) {
          setSubmissionStatus({ status: "in_progress", projectName: isoProjectName || "" });
        }
      }

      const actions: string[] = [];
      if (localStorage.getItem("fetchedData") === "true") actions.push("Data ingested from monitoring source");
      if (diagRaw) actions.push("Data quality review completed");
      if (localStorage.getItem("liveIntelligentParams")) actions.push("Carbon accounting parameters calculated");
      if (progressRaw) actions.push("Verification submission initiated");
      setRecentActions(actions);
    } catch { /* best effort */ }

    setLoading(false);
  }, []);

  const statusColor = (status: string) => {
    switch (status) {
      case "submitted": return "#10b981";
      case "awaiting_verifier": return "#f59e0b";
      case "in_progress": return "#3b82f6";
      default: return "#94a3b8";
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case "submitted": return "Submitted for Verification";
      case "awaiting_verifier": return "Awaiting Verifier Assignment";
      case "in_progress": return "In Progress";
      default: return "Not Started";
    }
  };

  if (loading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "60vh" }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div style={{ padding: "32px 40px", maxWidth: 1200, margin: "0 auto" }}>
      <title>MinRV | Dashboard</title>

      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <Title level={2} style={{ margin: 0, fontWeight: 800, letterSpacing: "-0.5px" }}>
          Welcome back{userName ? `, ${userName}` : ""}
        </Title>
        <Paragraph style={{ color: "#64748b", fontSize: 15, margin: "4px 0 0 0" }}>
          Your MinRV operations at a glance
        </Paragraph>
      </div>

      {/* Stats Row */}
      <Row gutter={[20, 20]} style={{ marginBottom: 28 }}>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: 16, border: "1px solid rgba(249,115,22,0.15)", background: "linear-gradient(135deg, #fff7ed 0%, #ffffff 100%)" }} bodyStyle={{ padding: "20px 24px" }}>
            <Statistic
              title={<span style={{ fontWeight: 600, color: "#64748b", fontSize: 12, textTransform: "uppercase" as const, letterSpacing: "0.5px" }}>Projects</span>}
              value={projects.length}
              prefix={<ProjectOutlined style={{ color: "#f97316" }} />}
              valueStyle={{ fontWeight: 800, fontSize: 28, color: "#1e293b" }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: 16, border: "1px solid rgba(16,185,129,0.15)", background: "linear-gradient(135deg, #f0fdf4 0%, #ffffff 100%)" }} bodyStyle={{ padding: "20px 24px" }}>
            <Statistic
              title={<span style={{ fontWeight: 600, color: "#64748b", fontSize: 12, textTransform: "uppercase" as const, letterSpacing: "0.5px" }}>Registry</span>}
              value={connected ? "Connected" : "Not Connected"}
              prefix={<SafetyCertificateOutlined style={{ color: connected ? "#10b981" : "#94a3b8" }} />}
              valueStyle={{ fontWeight: 700, fontSize: 18, color: connected ? "#10b981" : "#94a3b8" }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: 16, border: "1px solid rgba(59,130,246,0.15)", background: "linear-gradient(135deg, #eff6ff 0%, #ffffff 100%)" }} bodyStyle={{ padding: "20px 24px" }}>
            <Statistic
              title={<span style={{ fontWeight: 600, color: "#64748b", fontSize: 12, textTransform: "uppercase" as const, letterSpacing: "0.5px" }}>Data Quality</span>}
              value={dqScore !== null ? dqScore : "—"}
              suffix={dqScore !== null ? "%" : ""}
              prefix={<BarChartOutlined style={{ color: "#3b82f6" }} />}
              valueStyle={{ fontWeight: 800, fontSize: 28, color: "#1e293b" }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card style={{ borderRadius: 16, border: `1px solid ${submissionStatus ? `${statusColor(submissionStatus.status)}25` : "rgba(148,163,184,0.15)"}`, background: `linear-gradient(135deg, ${submissionStatus ? `${statusColor(submissionStatus.status)}08` : "#f8fafc"} 0%, #ffffff 100%)` }} bodyStyle={{ padding: "20px 24px" }}>
            <Statistic
              title={<span style={{ fontWeight: 600, color: "#64748b", fontSize: 12, textTransform: "uppercase" as const, letterSpacing: "0.5px" }}>Submission</span>}
              value={submissionStatus ? statusLabel(submissionStatus.status) : "None"}
              prefix={submissionStatus?.status === "submitted" ? <CheckCircleOutlined style={{ color: "#10b981" }} /> : <ClockCircleOutlined style={{ color: submissionStatus ? statusColor(submissionStatus.status) : "#94a3b8" }} />}
              valueStyle={{ fontWeight: 700, fontSize: 14, color: submissionStatus ? statusColor(submissionStatus.status) : "#94a3b8" }}
            />
          </Card>
        </Col>
      </Row>

      {/* Submission Readiness Score */}
      <ReadinessScore />

      <Row gutter={[20, 20]}>
        {/* Quick Actions */}
        <Col xs={24} md={14}>
          <Card
            title={<Text strong style={{ fontSize: 16 }}>Quick Actions</Text>}
            style={{ borderRadius: 16, height: "100%" }}
            bodyStyle={{ padding: "16px 24px" }}
          >
            <Row gutter={[12, 12]}>
              {[
                { icon: <CloudUploadOutlined style={{ fontSize: 20 }} />, label: "Upload Data", desc: "Ingest monitoring CSV", color: "#f97316", step: 4 },
                { icon: <ExperimentOutlined style={{ fontSize: 20 }} />, label: "Carbon Accounting", desc: "LCA + Geochemistry", color: "#8b5cf6", step: 2 },
                { icon: <DatabaseOutlined style={{ fontSize: 20 }} />, label: "Data Quality", desc: "DQR + Permanence", color: "#3b82f6", step: 5 },
                { icon: <ThunderboltOutlined style={{ fontSize: 20 }} />, label: "Verification", desc: "AI Pre-Check + Submit", color: "#f97316", step: 6 },
                { icon: <EyeOutlined style={{ fontSize: 20 }} />, label: "Registry Hub", desc: "Credits, Reports & more", color: "#06b6d4", step: 7 },
                { icon: <ProjectOutlined style={{ fontSize: 20 }} />, label: "Project Setup", desc: "Configure project", color: "#ec4899", step: 1 },
              ].map((action) => (
                <Col xs={12} sm={8} key={action.label}>
                  <Card
                    hoverable
                    style={{ borderRadius: 12, border: `1px solid ${action.color}20`, textAlign: "center", cursor: "pointer" }}
                    bodyStyle={{ padding: "16px 8px" }}
                    onClick={() => {
                      localStorage.setItem("dashboardQuickAction", JSON.stringify({ step: action.step }));
                      router.push("/projects");
                    }}
                  >
                    <div style={{ color: action.color, marginBottom: 6 }}>{action.icon}</div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>{action.label}</div>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{action.desc}</div>
                  </Card>
                </Col>
              ))}
            </Row>
          </Card>
        </Col>

        {/* Activity Feed */}
        <Col xs={24} md={10}>
          <Card
            title={<Text strong style={{ fontSize: 16 }}>Recent Activity</Text>}
            style={{ borderRadius: 16, height: "100%" }}
            bodyStyle={{ padding: "16px 24px" }}
          >
            {recentActions.length > 0 ? (
              <Timeline
                items={recentActions.map((action, i) => ({
                  color: i === 0 ? "#f97316" : "#e2e8f0",
                  children: <Text style={{ fontSize: 13 }}>{action}</Text>,
                }))}
              />
            ) : (
              <Empty
                description={<Text style={{ color: "#94a3b8" }}>No activity yet. Start by selecting a registry and creating a project.</Text>}
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            )}
          </Card>
        </Col>
      </Row>

      {/* Projects */}
      <Card
        title={<Text strong style={{ fontSize: 16 }}>Active Projects</Text>}
        style={{ borderRadius: 16, marginTop: 20 }}
        extra={
          <Button type="link" onClick={() => router.push("/projects")} style={{ fontWeight: 600, color: "#f97316" }}>
            Go to Process <RightOutlined />
          </Button>
        }
      >
        {projects.length > 0 ? (
          <Row gutter={[16, 16]}>
            {projects.map((proj) => (
              <Col xs={24} sm={12} key={proj.id}>
                <Card
                  hoverable
                  style={{ borderRadius: 12, border: "1px solid rgba(249,115,22,0.15)" }}
                  bodyStyle={{ padding: "16px 20px" }}
                  onClick={() => router.push("/projects")}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <Text strong style={{ fontSize: 15 }}>{proj.name}</Text>
                      {proj.registry && (
                        <Tag color="blue" style={{ marginLeft: 8, borderRadius: 6, fontWeight: 600, fontSize: 11 }}>
                          {proj.registry}
                        </Tag>
                      )}
                      <div style={{ marginTop: 4 }}>
                        <Text style={{ fontSize: 12, color: "#64748b" }}>ID: {proj.id}</Text>
                      </div>
                      {proj.isometricId && (
                        <div>
                          <Text style={{ fontSize: 11, color: "#94a3b8" }}>Isometric: {proj.isometricId}</Text>
                        </div>
                      )}
                    </div>
                    {submissionStatus && (
                      <Tag
                        color={submissionStatus.status === "submitted" ? "green" : submissionStatus.status === "awaiting_verifier" ? "orange" : "blue"}
                        style={{ borderRadius: 6, fontWeight: 600 }}
                      >
                        {statusLabel(submissionStatus.status)}
                      </Tag>
                    )}
                  </div>
                  {dqScore !== null && (
                    <div style={{ marginTop: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <Text style={{ fontSize: 12, color: "#64748b" }}>Data Quality</Text>
                        <Text style={{ fontSize: 12, fontWeight: 600 }}>{dqScore}%</Text>
                      </div>
                      <Progress
                        percent={dqScore}
                        showInfo={false}
                        strokeColor={dqScore >= 80 ? "#10b981" : dqScore >= 60 ? "#f59e0b" : "#ef4444"}
                        size="small"
                      />
                    </div>
                  )}
                </Card>
              </Col>
            ))}
          </Row>
        ) : (
          <Empty
            description={<Text style={{ color: "#94a3b8" }}>No projects yet. Get started by selecting a registry and creating your first project.</Text>}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          >
            <Button type="primary" onClick={() => router.push("/projects")} style={{ borderRadius: 12, fontWeight: 700, background: "#f97316", borderColor: "#f97316" }}>
              Get Started
            </Button>
          </Empty>
        )}
      </Card>
    </div>
  );
}
