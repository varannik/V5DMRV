"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import {
  ApiOutlined,
  CheckCircleOutlined,
  LinkOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/navigation";
import {
  getIsometricCertifyProjects,
  getIsometricConnectionStatus,
  getIsometricProjectMappings,
  mapIsometricProject,
  saveIsometricCredentials,
  testIsometricConnection,
} from "@/app/services/api/isometricAPI";
import {
  getPuroStatus,
  redeemPuroAccessToken,
  savePuroAccessToken,
  savePuroPartnerSecret,
  testPuroConnection,
  type PuroConnectionStatus,
} from "@/app/services/api/puroAPI";
import { getTenantId } from "@/app/utils/localStorage";
import { getConnectedRegistries } from "@/app/services/api/ledgerAPI";
import styles from "../../projects/projects.module.css";

const { Title, Text } = Typography;

interface CertifyProjectOption {
  id: string;
  name: string;
}

export default function RegistriesSettingsPage() {
  const router = useRouter();
  const [form] = Form.useForm();
  const [mapForm] = Form.useForm();
  const [puroSecretForm] = Form.useForm();
  const [puroRedeemForm] = Form.useForm();
  const [puroTokenForm] = Form.useForm();
  const [connected, setConnected] = useState(false);
  const [environment, setEnvironment] = useState<string>("sandbox");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mapping, setMapping] = useState(false);
  const [mappings, setMappings] = useState<Record<string, unknown>[]>([]);
  const [certifyProjects, setCertifyProjects] = useState<CertifyProjectOption[]>([]);
  const [certifyLoading, setCertifyLoading] = useState(false);
  const [puroStatus, setPuroStatus] = useState<PuroConnectionStatus | null>(null);
  const [puroStatusError, setPuroStatusError] = useState<string | null>(null);
  const [puroSaving, setPuroSaving] = useState(false);
  const [puroRedeeming, setPuroRedeeming] = useState(false);
  const [puroTokenSaving, setPuroTokenSaving] = useState(false);
  const [puroTesting, setPuroTesting] = useState(false);
  const [ledgerMode, setLedgerMode] = useState<string>("mock");
  const [messageApi, contextHolder] = message.useMessage();

  const loadCertifyProjects = useCallback(async () => {
    setCertifyLoading(true);
    try {
      const res = await getIsometricCertifyProjects({ first: 50 });
      const nodes = Array.isArray(res?.data?.nodes)
        ? res.data.nodes
        : Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.nodes)
            ? res.nodes
            : [];
      setCertifyProjects(
        nodes
          .map((p: Record<string, unknown>) => ({
            id: String(p.id || ""),
            name: String(p.name || p.id || "Untitled"),
          }))
          .filter((p: CertifyProjectOption) => p.id),
      );
    } catch {
      setCertifyProjects([]);
    } finally {
      setCertifyLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const tenantId = getTenantId() || "default";
      const [status, maps, puro, ledgerConn] = await Promise.all([
        getIsometricConnectionStatus().catch(() => null),
        getIsometricProjectMappings(tenantId).catch(() => null),
        getPuroStatus().then(
          (res) => ({ data: res?.data ?? null, error: null as string | null }),
          (err: unknown) => ({
            data: null,
            error:
              err instanceof Error
                ? err.message
                : "Could not reach the MinRV backend for Puro status",
          }),
        ),
        getConnectedRegistries().catch(() => null),
      ]);
      const ok = Boolean(status?.success || status?.connected || status?.data?.connected);
      setConnected(ok);
      setEnvironment(String(status?.data?.environment || status?.environment || "sandbox"));
      setMappings(Array.isArray(maps?.data) ? maps.data : []);
      setPuroStatus(puro.data);
      setPuroStatusError(puro.error);
      const ledgerRows = Array.isArray((ledgerConn as { data?: unknown })?.data)
        ? ((ledgerConn as { data: Array<{ registry?: string; ledgerMode?: string }> }).data)
        : [];
      const isoLedger = ledgerRows.find((r) => r.registry === "isometric");
      setLedgerMode(String(isoLedger?.ledgerMode || "mock"));
      if (ok) {
        await loadCertifyProjects();
      }
    } finally {
      setLoading(false);
    }
  }, [loadCertifyProjects]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleConnect = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      await saveIsometricCredentials({
        tenantId: getTenantId() || undefined,
        accessToken: values.accessToken,
        clientSecret: values.clientSecret,
        environment: values.environment || "sandbox",
      });
      localStorage.setItem("isometricAccessToken", values.accessToken);
      localStorage.setItem("isometricClientSecret", values.clientSecret);
      localStorage.setItem("selectedRegistry", "isometric");
      const test = await testIsometricConnection(
        values.accessToken,
        values.clientSecret,
      );
      if (test?.success === false) {
        messageApi.warning(test.message || "Saved, but connection test failed");
      } else {
        messageApi.success("Isometric connected");
      }
      await refresh();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to connect");
    } finally {
      setSaving(false);
    }
  };

  const handleMap = async () => {
    const values = await mapForm.validateFields();
    setMapping(true);
    try {
      await mapIsometricProject({
        localProjectId: values.localProjectId,
        isometricProjectId: values.isometricProjectId,
        tenantId: getTenantId() || "default",
      });
      messageApi.success("Mapping saved");
      mapForm.resetFields();
      await refresh();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Mapping failed");
    } finally {
      setMapping(false);
    }
  };

  const handleSavePuroSecret = async () => {
    const values = await puroSecretForm.validateFields();
    setPuroSaving(true);
    try {
      await savePuroPartnerSecret(values.partnerClientSecret);
      messageApi.success("Partner Client Secret validated and saved");
      await refresh();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to save secret");
    } finally {
      setPuroSaving(false);
    }
  };

  const handleRedeemPuro = async () => {
    const values = await puroRedeemForm.validateFields();
    setPuroRedeeming(true);
    try {
      await redeemPuroAccessToken(values.authorizationCode);
      localStorage.setItem("selectedRegistry", "puro");
      messageApi.success("Access token redeemed — facilities available in TopBar");
      await refresh();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Redeem failed");
    } finally {
      setPuroRedeeming(false);
    }
  };

  const handleSavePuroAccessToken = async () => {
    const values = await puroTokenForm.validateFields();
    setPuroTokenSaving(true);
    try {
      const res = await savePuroAccessToken(values.accessToken);
      localStorage.setItem("selectedRegistry", "puro");
      const count = res?.data?.facilityCount;
      messageApi.success(
        typeof count === "number"
          ? `Connected to Puro — ${count} facilit${count === 1 ? "y" : "ies"} verified live`
          : "Access token verified and saved",
      );
      puroTokenForm.resetFields();
      await refresh();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to save access token");
    } finally {
      setPuroTokenSaving(false);
    }
  };

  const handleTestPuroConnection = async () => {
    setPuroTesting(true);
    try {
      const res = await testPuroConnection();
      const data = res?.data ?? null;
      setPuroStatus(data);
      setPuroStatusError(null);
      if (data?.connected) {
        messageApi.success(data.message);
      } else {
        messageApi.warning(data?.message || "Puro is not connected");
      }
    } catch (err) {
      setPuroStatusError(
        err instanceof Error ? err.message : "Puro connection test failed",
      );
      messageApi.error(err instanceof Error ? err.message : "Puro connection test failed");
    } finally {
      setPuroTesting(false);
    }
  };

  const puroConnected = Boolean(puroStatus?.connected);
  const puroEnabled = Boolean(puroStatus?.enabled);
  const facilityCount = puroStatus?.facilityCount ?? null;

  return (
    <div className={styles.page}>
      {contextHolder}
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>
            Registries
          </Title>
          <Text type="secondary">Connect Isometric Certify and Puro.earth dMRV Connect</Text>
        </div>
        <Button onClick={() => router.push("/projects")}>Back to portfolio</Button>
      </div>

      {connected ? (
        <Alert
          type="success"
          showIcon
          icon={<CheckCircleOutlined />}
          style={{ marginBottom: 16 }}
          message={
            <span>
              Isometric connected ({environment}){" "}
              <Tag color="green">Submission ready</Tag>
              <Tag color={ledgerMode === "live" ? "blue" : "default"}>
                Ledger: {ledgerMode}
              </Tag>
            </span>
          }
          description={
            certifyProjects.length > 0
              ? `${certifyProjects.length} Certify project${certifyProjects.length === 1 ? "" : "s"} visible to this organisation. One connection serves both project submission and ledger.`
              : "Connected for Certify submission. Load Certify projects below. Ledger inventory is separate (/ledger)."
          }
        />
      ) : (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Isometric not connected"
          description="Add sandbox or production credentials for Certify (project submission). Ledger can still use mock inventory until credits are issued."
        />
      )}

      <Card style={{ borderRadius: 16, marginBottom: 20 }} loading={loading}>
        <Title level={4}>Isometric credentials</Title>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ environment: "sandbox" }}
          style={{ maxWidth: 480 }}
        >
          <Form.Item
            name="accessToken"
            label="Access token"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input.Password placeholder="Access token" autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="clientSecret"
            label="Client secret"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input.Password placeholder="Client secret" autoComplete="off" />
          </Form.Item>
          <Form.Item name="environment" label="Environment">
            <Select
              options={[
                { value: "sandbox", label: "Sandbox" },
                { value: "production", label: "Production (live)" },
              ]}
            />
          </Form.Item>
          <Button type="primary" icon={<LinkOutlined />} loading={saving} onClick={handleConnect}>
            {connected ? "Update connection" : "Connect Isometric"}
          </Button>
        </Form>
      </Card>

      <Card style={{ borderRadius: 16, marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <Title level={4} style={{ marginBottom: 4 }}>
              Map local ↔ Isometric project
            </Title>
            <Text type="secondary">
              Bind a local MinRV project to an existing Certify project. The list is loaded from
              Isometric (all pages), not a hardcoded set.
            </Text>
          </div>
          <Button
            icon={<ReloadOutlined />}
            loading={certifyLoading}
            disabled={!connected}
            onClick={() => void loadCertifyProjects()}
          >
            Refresh Certify projects
          </Button>
        </div>
        <Form form={mapForm} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            name="localProjectId"
            label="Local project ID"
            rules={[{ required: true }]}
          >
            <Input placeholder="UUID" />
          </Form.Item>
          <Form.Item
            name="isometricProjectId"
            label="Isometric Certify project"
            rules={[{ required: true }]}
          >
            <Select
              showSearch
              loading={certifyLoading}
              placeholder={
                connected
                  ? certifyProjects.length
                    ? "Select a Certify project"
                    : "No projects returned — refresh or check credentials"
                  : "Connect Isometric first"
              }
              optionFilterProp="label"
              options={certifyProjects.map((p) => ({
                value: p.id,
                label: `${p.name} (${p.id})`,
              }))}
              notFoundContent={
                certifyLoading ? "Loading…" : "No Certify projects found for this org"
              }
            />
          </Form.Item>
          <Button loading={mapping} onClick={handleMap} disabled={!connected}>
            Save mapping
          </Button>
        </Form>

        {mappings.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <Text strong>Existing mappings</Text>
            <ul style={{ marginTop: 8 }}>
              {mappings.map((m) => (
                <li key={String(m.id || m.local_project_id)}>
                  {String(m.local_project_name || m.local_project_id)} →{" "}
                  {String(m.isometric_project_id)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {puroStatusError ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Puro status unavailable"
          description={`${puroStatusError}. The connector state cannot be verified until the MinRV backend responds.`}
          action={
            <Button size="small" icon={<ReloadOutlined />} onClick={() => void refresh()}>
              Retry
            </Button>
          }
        />
      ) : (
        <Alert
          type={puroConnected ? "success" : puroEnabled ? "info" : "warning"}
          showIcon
          icon={puroConnected ? <CheckCircleOutlined /> : undefined}
          style={{ marginBottom: 16 }}
          message={
            <Space size={[8, 4]} wrap>
              <span>
                {puroConnected
                  ? "Puro.earth connected (production)"
                  : puroEnabled
                    ? "Puro.earth not connected"
                    : "Puro integration disabled"}
              </span>
              <Tag color={puroEnabled ? "green" : "red"}>
                {puroEnabled ? "Feature flag on" : "Feature flag off"}
              </Tag>
              {puroStatus?.reachable != null && (
                <Tag color={puroStatus.reachable ? "green" : "red"}>
                  {puroStatus.reachable ? "API reachable" : "API unreachable"}
                </Tag>
              )}
              <Tag color={puroConnected ? "green" : "default"}>
                {puroConnected ? "Token verified live" : "Token not verified"}
              </Tag>
              {facilityCount != null && (
                <Tag color="blue">
                  {facilityCount} facilit{facilityCount === 1 ? "y" : "ies"}
                </Tag>
              )}
              {puroStatus?.latencyMs != null && <Tag>{puroStatus.latencyMs} ms</Tag>}
            </Space>
          }
          description={
            puroStatus?.message ||
            "Checking the Puro connection against the live API…"
          }
        />
      )}

      <Card style={{ borderRadius: 16, marginBottom: 20 }} loading={loading}>
        <div
          style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
        >
          <div>
            <Title level={4} style={{ marginBottom: 4 }}>
              Puro.earth dMRV Connect <Text type="secondary">(Beta)</Text>
            </Title>
            <Text type="secondary">
              Production only — no UAT. Tokens stay on the server. Writes require{" "}
              <code>PURO_ALLOW_PRODUCTION_WRITES=true</code>.
            </Text>
          </div>
          <Button
            icon={<ApiOutlined />}
            loading={puroTesting}
            onClick={() => void handleTestPuroConnection()}
          >
            Test connection
          </Button>
        </div>

        <div style={{ marginTop: 12 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Endpoint <code>{puroStatus?.baseUrl || "https://api.portal.puro.earth"}</code>
            {puroStatus?.tokenSource && puroStatus.tokenSource !== "none" && (
              <> · token from {puroStatus.tokenSource === "env" ? "server env" : "this org"}</>
            )}
            {puroStatus?.checkedAt && (
              <> · last checked {new Date(puroStatus.checkedAt).toLocaleTimeString()}</>
            )}
            {puroStatus?.httpStatus ? <> · HTTP {puroStatus.httpStatus}</> : null}
          </Text>
        </div>

        <Title level={5} style={{ marginTop: 20 }}>
          1. Partner Client Secret (pcs_…)
        </Title>
        <Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
          From Puro as a dMRV Partner. Used only to redeem Supplier access — MinRV validates it
          with an empty POST to{" "}
          <a
            href="https://docs.api.puro.earth/dmrv/guides/getting-access/prerequisites#getting-access-as-a-drmv-partner"
            target="_blank"
            rel="noreferrer"
          >
            /v0/partners/auth/access-tokens
          </a>{" "}
          (400 = valid, 401 = invalid).
        </Text>
        <Form form={puroSecretForm} layout="vertical" style={{ maxWidth: 480 }}>
          <Form.Item
            name="partnerClientSecret"
            label="Partner Client Secret"
            rules={[
              { required: true, message: "Required" },
              {
                validator: (_, v) =>
                  !v || String(v).startsWith("pcs_")
                    ? Promise.resolve()
                    : Promise.reject(new Error("Must start with pcs_")),
              },
            ]}
          >
            <Input.Password placeholder="pcs_…" autoComplete="off" disabled={!puroEnabled} />
          </Form.Item>
          <Button
            type="primary"
            icon={<LinkOutlined />}
            loading={puroSaving}
            disabled={!puroEnabled}
            onClick={() => void handleSavePuroSecret()}
          >
            {puroStatus?.hasPartnerSecret ? "Update secret" : "Validate & save secret"}
          </Button>
        </Form>

        <Title level={5} style={{ marginTop: 24 }}>
          2. Redeem Supplier authorization code → Partner Access Token
        </Title>
        <Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
          Supplier grants Partner access in MyPuro (Settings → API Access → Add Partner Access),
          then you redeem that code for a Partner Access Token (usually <code>poa_…</code>).{" "}
          <a
            href="https://docs.api.puro.earth/dmrv/guides/getting-access/redeeming-access-tokens"
            target="_blank"
            rel="noreferrer"
          >
            Redeeming Partner Access Tokens
          </a>
        </Text>
        <Form form={puroRedeemForm} layout="vertical" style={{ maxWidth: 480 }}>
          <Form.Item
            name="authorizationCode"
            label="Authorization code from Supplier (MyPuro)"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input.Password
              placeholder="Paste Supplier auth code"
              autoComplete="off"
              disabled={!puroEnabled || !puroStatus?.hasPartnerSecret}
            />
          </Form.Item>
          <Button
            type="primary"
            loading={puroRedeeming}
            disabled={!puroEnabled || !puroStatus?.hasPartnerSecret}
            onClick={() => void handleRedeemPuro()}
          >
            {puroConnected ? "Re-redeem / reconnect" : "Redeem access token"}
          </Button>
        </Form>

        <Title level={5} style={{ marginTop: 24 }}>
          Or paste an existing API access token
        </Title>
        <Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
          If you already have a Partner Access Token (<code>poa_…</code>) or another Bearer token
          that works on Puro API calls, paste it here. MinRV verifies it live against{" "}
          <code>GET /v0/facilities</code> before saving. Do not paste the Partner Client Secret
          here unless Puro issued it as your API Bearer token.
        </Text>
        <Form form={puroTokenForm} layout="vertical" style={{ maxWidth: 480 }}>
          <Form.Item
            name="accessToken"
            label="API access token (Bearer)"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input.Password
              placeholder="poa_… or token from MyPuro / Puro"
              autoComplete="off"
              disabled={!puroEnabled}
            />
          </Form.Item>
          <Button
            type="primary"
            icon={<LinkOutlined />}
            loading={puroTokenSaving}
            disabled={!puroEnabled}
            onClick={() => void handleSavePuroAccessToken()}
          >
            Verify &amp; save access token
          </Button>
        </Form>
      </Card>

      <Alert
        type="info"
        showIcon
        message="Verra"
        description="Architecture-ready. Connector ships after Puro dMRV Connect pilot."
      />
    </div>
  );
}
