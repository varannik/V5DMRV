"use client";

/**
 * SandboxVerificationRequest
 * --------------------------
 * Sandbox projects cannot be pre-screened, VVB-assigned, or issued credits
 * through the public Certify API — those are internal Isometric operations.
 * This page auto-fills a support email template with every identifier the
 * Isometric ops team needs (MinRV project id, Certify project id, supplier
 * id, sandbox stage, created removals / GHG statements) so the user can copy
 * it straight into their mail client in one click.
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  Card, Typography, Button, Input, Space, Tag, Alert, Divider, message, Tooltip, Row, Col,
} from "antd";
import {
  MailOutlined, CopyOutlined, CheckCircleOutlined, SendOutlined, ReloadOutlined, InfoCircleOutlined,
} from "@ant-design/icons";
import {
  getSandboxStatus,
  getVVBReadiness,
  listMirroredIssuances,
  type SandboxStatus,
  type VVBReadinessResponse,
} from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

const SUPPORT_EMAIL = "support@isometric.com";

const SandboxVerificationRequest: React.FC = () => {
  const [projectId, setProjectId] = useState<string>("");
  const [projectName, setProjectName] = useState<string>("");
  const [certifyProjectId, setCertifyProjectId] = useState<string>("");
  const [supplierId, setSupplierId] = useState<string>("");
  const [sandbox, setSandbox] = useState<SandboxStatus | null>(null);
  const [vvb, setVvb] = useState<VVBReadinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<"subject" | "body" | null>(null);

  const loadContext = async () => {
    setLoading(true);
    try {
      const pid = typeof window !== "undefined" ? localStorage.getItem("selectedProjectId") || "" : "";
      const pname = typeof window !== "undefined"
        ? (localStorage.getItem("selectedProjectName") || localStorage.getItem("isometricProjectName") || "")
        : "";
      const cpid = typeof window !== "undefined" ? localStorage.getItem("isometricProjectId") || "" : "";
      const sid = typeof window !== "undefined" ? localStorage.getItem("isometricSupplierId") || "" : "";
      setProjectId(pid);
      setProjectName(pname);
      setCertifyProjectId(cpid);
      setSupplierId(sid);

      if (pid) {
        const [s, v] = await Promise.allSettled([
          getSandboxStatus(pid),
          getVVBReadiness(pid),
        ]);
        if (s.status === "fulfilled") setSandbox(s.value);
        if (v.status === "fulfilled") setVvb(v.value);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadContext(); }, []);

  const subject = useMemo(() => {
    const tag = sandbox?.isSandbox ? "[Sandbox]" : "[Production]";
    return `${tag} Request for sandbox verification + credit issuance — ${projectName || "MinRV Project"}`;
  }, [projectName, sandbox]);

  const body = useMemo(() => {
    const lines: string[] = [];
    lines.push("Hi Isometric team,");
    lines.push("");
    lines.push(`We're testing end-to-end issuance on the Isometric Certify sandbox from our dMRV platform (MinRV). Our project's dMRV data, LCA, and GHG statement have been submitted through the public API, but VVB assignment / pre-screen approval / credit issuance are internal Isometric operations.`);
    lines.push("");
    lines.push("Could you please:");
    lines.push("  1. Pre-screen this project on the sandbox registry");
    lines.push("  2. Assign a sandbox verifier (or mark it self-attested)");
    lines.push("  3. Issue a sandbox credit batch so we can verify the MinRV → Certify pipeline end-to-end");
    lines.push("");
    lines.push("Project identifiers:");
    lines.push(`  • MinRV Project ID:       ${projectId || "—"}`);
    lines.push(`  • MinRV Project Name:     ${projectName || "—"}`);
    lines.push(`  • Certify Project ID:     ${certifyProjectId || "—"}`);
    lines.push(`  • Certify Supplier ID:    ${supplierId || "—"}`);
    lines.push(`  • Sandbox flag:           ${sandbox?.isSandbox ? "TRUE" : "FALSE"}`);
    lines.push(`  • MinRV lifecycle stage:  ${sandbox?.stage || "—"}`);
    lines.push(`  • Sandbox marked at:      ${sandbox?.markedAt || "—"}`);
    lines.push(`  • Sandbox marked by:      ${sandbox?.markedBy || "—"}`);
    lines.push("");
    lines.push("Verification status (MinRV side):");
    lines.push(`  • Mode:                   ${vvb?.mode || "none"}`);
    lines.push(`  • Label:                  ${vvb?.label || "—"}`);
    lines.push(`  • VVB name:               ${vvb?.vvbName || "—"}`);
    lines.push(`  • Self-attested:          ${vvb?.selfAttested ? "YES" : "NO"}`);
    lines.push(`  • Certify Source pushed:  ${vvb?.certifySynced ? "YES" : "NO"}`);
    lines.push(`  • Certify Source ID:      ${vvb?.certifySourceId || "—"}`);
    lines.push(`  • Self-attested at:       ${vvb?.selfAttestedAt || "—"}`);
    lines.push("");
    lines.push("On the Certify dashboard you should see the audit Source documents we've pushed for every internal lifecycle advance.");
    lines.push("");
    lines.push("Once you've issued the sandbox credit batch, MinRV's issuance poller will pick it up automatically (60s interval) and mirror it into the Registry Hub.");
    lines.push("");
    lines.push("Please reply to this thread with the issuance ID / batch ID so we can confirm on our side.");
    lines.push("");
    lines.push("Thanks!");
    return lines.join("\n");
  }, [projectId, projectName, certifyProjectId, supplierId, sandbox, vvb]);

  const mailto = useMemo(() => {
    const qs = new URLSearchParams({ subject, body }).toString();
    // mailto uses '+' for space decoding by convention; keep it URLSearchParams-ish.
    return `mailto:${SUPPORT_EMAIL}?${qs}`;
  }, [subject, body]);

  const copyToClipboard = async (text: string, which: "subject" | "body") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      message.success(`${which === "subject" ? "Subject" : "Body"} copied to clipboard`);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      message.error("Clipboard copy failed");
    }
  };

  return (
    <div style={{ width: "100%" }}>
      <Card
        style={{ borderRadius: 16, marginBottom: 16 }}
        bodyStyle={{ padding: "24px 28px" }}
      >
        <Title level={3} style={{ margin: 0, fontWeight: 800 }}>
          <MailOutlined style={{ color: "#f97316", marginRight: 10 }} />
          Request sandbox verification + issuance from Isometric
        </Title>
        <Paragraph style={{ color: "#64748b", marginTop: 6, marginBottom: 0 }}>
          Sandbox pre-screen, VVB assignment, and credit issuance are <b>internal Isometric operations</b> and cannot be triggered from the public API.
          Use the auto-filled email below to request them from Isometric ops — MinRV will automatically mirror any issuances they create.
        </Paragraph>
      </Card>

      <Alert
        type={sandbox?.isSandbox ? "warning" : "info"}
        showIcon
        style={{ marginBottom: 16, borderRadius: 12 }}
        message={sandbox?.isSandbox ? "This project is flagged as sandbox" : "Project is not flagged as sandbox"}
        description={sandbox?.isSandbox
          ? "Any credits Isometric issues on this project will appear in the Registry Hub as sandbox (non-tradable) credits."
          : "Mark this project as sandbox in Project Settings before requesting sandbox issuance from Isometric, otherwise any credits they mint will be treated as production."}
      />

      <Row gutter={16}>
        <Col xs={24} lg={12}>
          <Card size="small" title={<><InfoCircleOutlined /> Context being sent</>} style={{ borderRadius: 14, marginBottom: 16 }}>
            <Space direction="vertical" size="small" style={{ width: "100%" }}>
              <div><Tag color="blue">MinRV Project ID</Tag> <Text code>{projectId || "—"}</Text></div>
              <div><Tag color="blue">Certify Project ID</Tag> <Text code>{certifyProjectId || "—"}</Text></div>
              <div><Tag color="blue">Certify Supplier ID</Tag> <Text code>{supplierId || "—"}</Text></div>
              <div><Tag color="orange">Sandbox Stage</Tag> <Text code>{sandbox?.stage || "—"}</Text></div>
              <div><Tag color={vvb?.tone === "green" ? "green" : vvb?.tone === "amber" ? "gold" : "red"}>
                Verifier: {vvb?.label || "—"}
              </Tag></div>
              {vvb?.certifySourceId && (
                <div><Tag color="geekblue">Certify Source ID</Tag> <Text code>{vvb.certifySourceId}</Text></div>
              )}
            </Space>
            <div style={{ marginTop: 12 }}>
              <Button icon={<ReloadOutlined />} onClick={loadContext} loading={loading}>
                Refresh context
              </Button>
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card size="small" title="Send with one click" style={{ borderRadius: 14, marginBottom: 16 }}>
            <Paragraph style={{ color: "#64748b", marginBottom: 12 }}>
              Opens your default email client with the subject and body pre-filled.
              If it fails (common for webmail-only setups) copy the two fields below manually.
            </Paragraph>
            <Space direction="vertical" style={{ width: "100%" }}>
              <Button
                type="primary"
                icon={<SendOutlined />}
                size="large"
                block
                href={mailto}
                style={{ borderRadius: 10, fontWeight: 700, background: "linear-gradient(135deg, #f97316 0%, #ea580c 100%)", border: "none" }}
              >
                Open email to {SUPPORT_EMAIL}
              </Button>
              <Text style={{ fontSize: 12, color: "#94a3b8" }}>
                Recipient: <Text code>{SUPPORT_EMAIL}</Text>
              </Text>
            </Space>
          </Card>
        </Col>
      </Row>

      <Card size="small" title="Email preview (editable)" style={{ borderRadius: 14 }}>
        <div style={{ marginBottom: 12 }}>
          <Text strong style={{ display: "block", marginBottom: 4 }}>Subject</Text>
          <Space.Compact style={{ width: "100%" }}>
            <Input value={subject} readOnly />
            <Tooltip title="Copy subject">
              <Button
                icon={copied === "subject" ? <CheckCircleOutlined /> : <CopyOutlined />}
                onClick={() => copyToClipboard(subject, "subject")}
              />
            </Tooltip>
          </Space.Compact>
        </div>
        <Divider style={{ margin: "12px 0" }} />
        <div>
          <Text strong style={{ display: "block", marginBottom: 4 }}>Body</Text>
          <TextArea rows={16} value={body} readOnly style={{ fontFamily: "ui-monospace, SFMono-Regular, monospace", fontSize: 12 }} />
          <div style={{ marginTop: 8, textAlign: "right" }}>
            <Button
              icon={copied === "body" ? <CheckCircleOutlined /> : <CopyOutlined />}
              onClick={() => copyToClipboard(body, "body")}
            >
              {copied === "body" ? "Copied" : "Copy body"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default SandboxVerificationRequest;
