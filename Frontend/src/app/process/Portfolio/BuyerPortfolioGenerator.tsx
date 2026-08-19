"use client";

import React, { useState, useEffect } from "react";
import {
  Card, Typography, Button, Input, Row, Col, Tag, Space, notification,
  Alert, Statistic, Divider, Empty, Table, Popconfirm,
} from "antd";
import {
  ShareAltOutlined, LinkOutlined, CopyOutlined, EyeOutlined, DeleteOutlined,
  PlusOutlined, SafetyOutlined, TrophyOutlined,
} from "@ant-design/icons";

const { Title, Text, Paragraph } = Typography;

interface SharedPortfolio {
  token: string;
  projectName: string;
  createdAt: string;
  url: string;
}

const BuyerPortfolioGenerator: React.FC = () => {
  const [portfolios, setPortfolios] = useState<SharedPortfolio[]>([]);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem("sharedPortfolioList") || "[]");
    setPortfolios(saved);
  }, []);

  const generatePortfolio = () => {
    setGenerating(true);
    try {
      const projectName = localStorage.getItem("isometricProjectName") || "Current Project";
      const diag = JSON.parse(localStorage.getItem("diagnostic_results") || "{}");
      const methodology = localStorage.getItem("selectedMethodology") || "ISO000000";
      const startDate = localStorage.getItem("projectStartDate") || "";
      const endDate = localStorage.getItem("projectEndDate") || "";

      const token = `minrv_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 10)}`;

      const portfolioData = {
        projectName,
        companyName: "MinRV Verified Supplier",
        methodology,
        registry: "Isometric Certify",
        vintage: startDate && endDate ? `${startDate} — ${endDate}` : new Date().getFullYear().toString(),
        verifiedCredits: diag.net_co2_removal || 0,
        permanenceScore: 85,
        dqrScore: diag.isEligible ? 92 : 65,
        storageType: "Mineral Carbonation (CaCO3/MgCO3)",
        expectedDuration: "> 10,000 years",
        netRemoval: diag.net_co2_removal || 0,
        grossCapture: diag.gross_capture || 0,
        totalEmissions: diag.total_emissions || 0,
        isVerified: !!diag.isEligible,
        creditType: "CORC (Carbon Removal Credit)",
        availableInventory: Math.max(0, Math.floor(diag.net_co2_removal || 0)),
        lastUpdated: new Date().toISOString(),
      };

      const sharedPortfolios = JSON.parse(localStorage.getItem("sharedPortfolios") || "{}");
      sharedPortfolios[token] = portfolioData;
      localStorage.setItem("sharedPortfolios", JSON.stringify(sharedPortfolios));

      const baseUrl = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
      const url = `${baseUrl}/portfolio/${token}`;

      const newEntry: SharedPortfolio = {
        token,
        projectName,
        createdAt: new Date().toISOString(),
        url,
      };

      const updated = [newEntry, ...portfolios];
      setPortfolios(updated);
      localStorage.setItem("sharedPortfolioList", JSON.stringify(updated));

      notification.success({
        message: "Portfolio Generated",
        description: "Shareable link is ready. Copy and send it to potential credit buyers.",
        duration: 5,
      });
    } catch (err: any) {
      notification.error({ message: "Error", description: err.message });
    } finally {
      setGenerating(false);
    }
  };

  const copyToClipboard = (url: string) => {
    navigator.clipboard.writeText(url);
    notification.success({ message: "Copied", description: "Portfolio URL copied to clipboard.", duration: 2 });
  };

  const deletePortfolio = (token: string) => {
    const updated = portfolios.filter(p => p.token !== token);
    setPortfolios(updated);
    localStorage.setItem("sharedPortfolioList", JSON.stringify(updated));
    const shared = JSON.parse(localStorage.getItem("sharedPortfolios") || "{}");
    delete shared[token];
    localStorage.setItem("sharedPortfolios", JSON.stringify(shared));
    notification.success({ message: "Portfolio Link Revoked" });
  };

  const diag = JSON.parse(typeof window !== "undefined" ? localStorage.getItem("diagnostic_results") || "{}" : "{}");

  return (
    <div style={{ width: "100%" }}>
      <div style={{
        background: "linear-gradient(135deg, #831843 0%, #be185d 50%, #f472b6 100%)",
        borderRadius: 20, padding: "28px 32px", marginBottom: 24, color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <Title level={3} style={{ color: "#fff", margin: 0, fontWeight: 800 }}>
              <ShareAltOutlined style={{ marginRight: 10 }} /> Buyer-Facing Portfolio
            </Title>
            <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
              Generate shareable portfolio pages for potential credit buyers
            </Text>
          </div>
          <Button
            icon={<PlusOutlined />}
            onClick={generatePortfolio}
            loading={generating}
            style={{ borderRadius: 10, fontWeight: 700, background: "#fff", border: "none", color: "#be185d" }}
          >
            Generate Portfolio Link
          </Button>
        </div>
      </div>

      {/* What buyers see */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }}>
        <Title level={5}><EyeOutlined style={{ marginRight: 6 }} /> What Buyers Will See</Title>
        <Row gutter={[16, 16]}>
          {[
            { label: "Net CO2 Removal", value: `${(diag.net_co2_removal || 0).toFixed(4)} tCO2`, icon: <SafetyOutlined /> },
            { label: "Permanence Score", value: "85%", icon: <SafetyOutlined /> },
            { label: "Data Quality", value: diag.isEligible ? "92%" : "65%", icon: <TrophyOutlined /> },
            { label: "Storage Type", value: "Mineral Carbonation", icon: <TrophyOutlined /> },
          ].map(item => (
            <Col xs={12} sm={6} key={item.label}>
              <div style={{ padding: "12px 16px", borderRadius: 10, background: "#fdf2f8", border: "1px solid rgba(190,24,93,0.15)", textAlign: "center" }}>
                <Text style={{ fontSize: 11, color: "#64748b", display: "block", marginBottom: 4 }}>{item.label}</Text>
                <Text strong>{item.value}</Text>
              </div>
            </Col>
          ))}
        </Row>
        <Paragraph style={{ fontSize: 12, color: "#94a3b8", marginTop: 12 }}>
          The portfolio page shows verified removal quantities, methodology, permanence scores, and carbon accounting summary.
          Proprietary operational data (sensor readings, raw CSV data) is never exposed.
        </Paragraph>
      </Card>

      {/* Generated Links */}
      <Card title={<Text strong><LinkOutlined style={{ marginRight: 6 }} /> Generated Portfolio Links</Text>} style={{ borderRadius: 16 }}>
        {portfolios.length > 0 ? (
          <Table
            dataSource={portfolios}
            rowKey="token"
            pagination={false}
            size="small"
            columns={[
              { title: "Project", dataIndex: "projectName", key: "name", render: (n: string) => <Text strong>{n}</Text> },
              { title: "Created", dataIndex: "createdAt", key: "date", render: (d: string) => new Date(d).toLocaleDateString() },
              {
                title: "URL", dataIndex: "url", key: "url",
                render: (url: string) => (
                  <Space>
                    <Text code style={{ fontSize: 11, maxWidth: 300, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "inline-block" }}>{url}</Text>
                    <Button size="small" icon={<CopyOutlined />} onClick={() => copyToClipboard(url)} style={{ borderRadius: 6 }}>Copy</Button>
                  </Space>
                ),
              },
              {
                title: "Actions", key: "actions",
                render: (_: any, record: SharedPortfolio) => (
                  <Space size={4}>
                    <Button size="small" icon={<EyeOutlined />} onClick={() => window.open(record.url, "_blank")} style={{ borderRadius: 6 }}>Preview</Button>
                    <Popconfirm title="Revoke this portfolio link?" onConfirm={() => deletePortfolio(record.token)}>
                      <Button size="small" icon={<DeleteOutlined />} danger style={{ borderRadius: 6 }} />
                    </Popconfirm>
                  </Space>
                ),
              },
            ]}
          />
        ) : (
          <Empty description="No portfolio links generated yet. Click 'Generate Portfolio Link' to create one." />
        )}
      </Card>
    </div>
  );
};

export default BuyerPortfolioGenerator;
