"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Card, Typography, Tag, Row, Col, Statistic, Spin, Empty,
} from "antd";
import {
  SafetyOutlined, TrophyOutlined, CheckCircleOutlined, ExperimentOutlined,
  BarChartOutlined, GlobalOutlined, ClockCircleOutlined, SafetyCertificateOutlined,
} from "@ant-design/icons";
import { useParams } from "next/navigation";
import { API_BASE_URL } from "@/app/services/schema";

const { Title, Text, Paragraph } = Typography;

interface PortfolioData {
  projectName: string;
  companyName: string;
  methodology: string;
  registry: string;
  vintage: string;
  verifiedCredits: number;
  permanenceScore: number;
  dqrScore: number;
  storageType: string;
  expectedDuration: string;
  netRemoval: number;
  grossCapture: number;
  totalEmissions: number;
  isVerified: boolean;
  creditType: string;
  availableInventory: number;
  lastUpdated: string;
}

export default function BuyerPortfolioPage() {
  const params = useParams();
  const token = params?.token as string;
  const [loading, setLoading] = useState(true);
  const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);

  const loadFromLocalStorage = useCallback((): PortfolioData | null => {
    try {
      const stored = localStorage.getItem(`portfolio_${token}`);
      if (stored) return JSON.parse(stored);
      const sharedPortfolios = JSON.parse(
        localStorage.getItem("sharedPortfolios") || "{}"
      );
      return sharedPortfolios[token] || null;
    } catch {
      return null;
    }
  }, [token]);

  const loadPortfolio = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      // Primary source: backend token lookup (works across devices / browsers).
      const resp = await fetch(
        `${API_BASE_URL}public/portfolio/${encodeURIComponent(token)}`,
        { headers: { Accept: "application/json" } }
      );
      if (resp.ok) {
        const payload = await resp.json();
        if (payload?.success && payload.data) {
          setPortfolio(payload.data as PortfolioData);
          return;
        }
      }
      // Fallback: legacy localStorage stash (creator's browser only).
      setPortfolio(loadFromLocalStorage());
    } catch {
      setPortfolio(loadFromLocalStorage());
    } finally {
      setLoading(false);
    }
  }, [token, loadFromLocalStorage]);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio]);

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)" }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!portfolio) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)" }}>
        <Card style={{ borderRadius: 20, maxWidth: 500, textAlign: "center" }}>
          <Empty description={<Text style={{ color: "#64748b" }}>This portfolio link is invalid or has expired.</Text>} />
        </Card>
      </div>
    );
  }

  const p = portfolio;

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)", padding: "40px 20px" }}>
      <div style={{ maxWidth: 900, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <Tag
            color={p.isVerified ? "green" : "gold"}
            style={{ fontWeight: 700, borderRadius: 20, padding: "6px 20px", fontSize: 13, marginBottom: 16 }}
          >
            <CheckCircleOutlined />{" "}
            {p.isVerified
              ? "Verified Carbon Removal Portfolio"
              : "Pending Third-Party Verification"}
          </Tag>
          <Title level={2} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>{p.projectName}</Title>
          <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 15, display: "block", marginTop: 8 }}>
            {p.companyName} | Powered by MinRV
          </Text>
        </div>

        {/* Key Metrics */}
        <Row gutter={[20, 20]} style={{ marginBottom: 32 }}>
          <Col xs={12} sm={6}>
            <Card style={{ borderRadius: 16, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Statistic
                title={<Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>NET CO2 REMOVED</Text>}
                value={p.netRemoval.toFixed(4)}
                suffix="tCO2"
                valueStyle={{ color: "#10b981", fontWeight: 800, fontSize: 20 }}
              />
            </Card>
          </Col>
          <Col xs={12} sm={6}>
            <Card style={{ borderRadius: 16, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Statistic
                title={<Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>PERMANENCE SCORE</Text>}
                value={p.permanenceScore}
                suffix="%"
                valueStyle={{ color: p.permanenceScore >= 80 ? "#10b981" : "#f59e0b", fontWeight: 800, fontSize: 20 }}
              />
            </Card>
          </Col>
          <Col xs={12} sm={6}>
            <Card style={{ borderRadius: 16, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Statistic
                title={<Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>DATA QUALITY</Text>}
                value={p.dqrScore}
                suffix="%"
                valueStyle={{ color: p.dqrScore >= 80 ? "#10b981" : "#f59e0b", fontWeight: 800, fontSize: 20 }}
              />
            </Card>
          </Col>
          <Col xs={12} sm={6}>
            <Card style={{ borderRadius: 16, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <Statistic
                title={<Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>AVAILABLE CREDITS</Text>}
                value={p.availableInventory}
                suffix="CORCs"
                valueStyle={{ color: "#3b82f6", fontWeight: 800, fontSize: 20 }}
              />
            </Card>
          </Col>
        </Row>

        {/* Details */}
        <Card style={{ borderRadius: 20, marginBottom: 24 }} bodyStyle={{ padding: "28px 32px" }}>
          <Title level={4} style={{ marginBottom: 20 }}><SafetyCertificateOutlined style={{ marginRight: 8 }} /> Project Details</Title>
          <Row gutter={[32, 20]}>
            {[
              { label: "Methodology", value: p.methodology, icon: <ExperimentOutlined /> },
              { label: "Registry", value: p.registry, icon: <GlobalOutlined /> },
              { label: "Vintage Period", value: p.vintage, icon: <ClockCircleOutlined /> },
              { label: "Storage Type", value: p.storageType, icon: <SafetyOutlined /> },
              { label: "Expected Duration", value: p.expectedDuration, icon: <BarChartOutlined /> },
              { label: "Credit Type", value: p.creditType, icon: <TrophyOutlined /> },
            ].map(item => (
              <Col xs={12} sm={8} key={item.label}>
                <div style={{ padding: "14px 16px", borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                  <Text style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, display: "block", marginBottom: 4 }}>
                    {item.icon} {item.label}
                  </Text>
                  <Text strong style={{ fontSize: 14 }}>{item.value}</Text>
                </div>
              </Col>
            ))}
          </Row>
        </Card>

        {/* Carbon Accounting */}
        <Card style={{ borderRadius: 20, marginBottom: 24 }} bodyStyle={{ padding: "28px 32px" }}>
          <Title level={4} style={{ marginBottom: 20 }}><BarChartOutlined style={{ marginRight: 8 }} /> Carbon Accounting Summary</Title>
          <Row gutter={[20, 16]}>
            <Col xs={8}>
              <div style={{ textAlign: "center", padding: "16px", borderRadius: 12, background: "#f0fdf4", border: "1px solid rgba(16,185,129,0.15)" }}>
                <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>GROSS CAPTURE</Text>
                <Text strong style={{ fontSize: 20, color: "#065f46" }}>{p.grossCapture.toFixed(4)}</Text>
                <Text style={{ display: "block", fontSize: 12, color: "#64748b" }}>tCO2</Text>
              </div>
            </Col>
            <Col xs={8}>
              <div style={{ textAlign: "center", padding: "16px", borderRadius: 12, background: "#fef2f2", border: "1px solid rgba(239,68,68,0.15)" }}>
                <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>LIFECYCLE EMISSIONS</Text>
                <Text strong style={{ fontSize: 20, color: "#dc2626" }}>{p.totalEmissions.toFixed(4)}</Text>
                <Text style={{ display: "block", fontSize: 12, color: "#64748b" }}>tCO2e</Text>
              </div>
            </Col>
            <Col xs={8}>
              <div style={{ textAlign: "center", padding: "16px", borderRadius: 12, background: "#eff6ff", border: "1px solid rgba(59,130,246,0.15)" }}>
                <Text style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>NET REMOVAL</Text>
                <Text strong style={{ fontSize: 20, color: "#1d4ed8" }}>{p.netRemoval.toFixed(4)}</Text>
                <Text style={{ display: "block", fontSize: 12, color: "#64748b" }}>tCO2</Text>
              </div>
            </Col>
          </Row>
        </Card>

        {/* Verification Badges */}
        <Card style={{ borderRadius: 20, marginBottom: 24 }} bodyStyle={{ padding: "28px 32px" }}>
          <Row gutter={[20, 16]}>
            <Col xs={8}>
              <div style={{ textAlign: "center", padding: "16px", borderRadius: 12, background: "#f0fdf4" }}>
                <CheckCircleOutlined style={{ fontSize: 28, color: "#10b981", marginBottom: 8 }} />
                <Text strong style={{ display: "block" }}>Third-Party Verified</Text>
                <Text style={{ fontSize: 12, color: "#64748b" }}>Independent VVB</Text>
              </div>
            </Col>
            <Col xs={8}>
              <div style={{ textAlign: "center", padding: "16px", borderRadius: 12, background: "#eff6ff" }}>
                <SafetyOutlined style={{ fontSize: 28, color: "#3b82f6", marginBottom: 8 }} />
                <Text strong style={{ display: "block" }}>Permanent Storage</Text>
                <Text style={{ fontSize: 12, color: "#64748b" }}>{p.expectedDuration}</Text>
              </div>
            </Col>
            <Col xs={8}>
              <div style={{ textAlign: "center", padding: "16px", borderRadius: 12, background: "#f5f3ff" }}>
                <ExperimentOutlined style={{ fontSize: 28, color: "#7c3aed", marginBottom: 8 }} />
                <Text strong style={{ display: "block" }}>Mineral Carbonation</Text>
                <Text style={{ fontSize: 12, color: "#64748b" }}>Thermodynamically stable</Text>
              </div>
            </Col>
          </Row>
        </Card>

        {/* Footer */}
        <div style={{ textAlign: "center", padding: "20px 0" }}>
          <Text style={{ color: "rgba(255,255,255,0.4)", fontSize: 12 }}>
            This portfolio was generated by MinRV dMRV Platform. Data last updated: {new Date(p.lastUpdated).toLocaleDateString()}.
          </Text>
        </div>
      </div>
    </div>
  );
}
