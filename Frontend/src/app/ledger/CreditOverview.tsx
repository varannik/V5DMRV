"use client";

import React from "react";
import { Alert, Button, Col, Row, Spin, Typography } from "antd";
import {
  ReloadOutlined,
  SendOutlined,
  SwapOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./ledger.module.css";
import { useCreditBalance } from "./hooks/useCreditBalance";
import { useConnectedRegistries } from "./hooks/useConnectedRegistries";
import { REGISTRY_LABELS, type LedgerRegistry } from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";

const { Text, Title } = Typography;

interface CreditOverviewProps {
  activeRegistry: LedgerRegistry;
}

export default function CreditOverview({ activeRegistry }: CreditOverviewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const registry = activeRegistry === "all" ? LEDGER_ACTIVE_REGISTRY : activeRegistry;
  const { balance, organisationName, loading, error, refresh } = useCreditBalance(registry);
  const { isometricTokenExpiresAt } = useConnectedRegistries();

  const tokenExpiryDate = isometricTokenExpiresAt ? new Date(isometricTokenExpiresAt) : null;
  const daysUntilTokenExpiry =
    tokenExpiryDate != null
      ? Math.ceil((tokenExpiryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
      : null;
  const showTokenExpiryWarning =
    registry === "isometric" &&
    daysUntilTokenExpiry != null &&
    daysUntilTokenExpiry <= 90;

  const navigateToTab = (tab: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    params.set("registry", registry);
    router.push(`/ledger?${params.toString()}`);
  };

  if (loading) {
    return (
      <div className={styles.overviewLoading}>
        <Spin size="large" />
        <Text type="secondary">Loading credit balance…</Text>
      </div>
    );
  }

  if (error || !balance) {
    return (
      <Alert
        type="error"
        showIcon
        className={styles.connectionAlert}
        message="Could not load credit balance"
        description={error || "No balance data returned from the registry."}
        action={
          <Button size="small" icon={<ReloadOutlined />} onClick={refresh}>
            Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className={styles.overview}>
      <div className={styles.overviewHeader}>
        <div>
          <Title level={4} className={styles.overviewTitle}>
            {REGISTRY_LABELS[registry]} credits
          </Title>
          {organisationName && (
            <Text type="secondary" className={styles.overviewOrg}>
              {organisationName}
            </Text>
          )}
        </div>
        <Button icon={<ReloadOutlined />} onClick={refresh} size="small">
          Refresh
        </Button>
      </div>

      {showTokenExpiryWarning && tokenExpiryDate && (
        <Alert
          type={daysUntilTokenExpiry != null && daysUntilTokenExpiry <= 30 ? "warning" : "info"}
          showIcon
          className={styles.connectionAlert}
          message="Registry token expiry"
          description={`Isometric access token expires ${tokenExpiryDate.toLocaleDateString()} (${daysUntilTokenExpiry} days). Reconnect in DMRV → Registry Selection if needed.`}
          action={
            <Button size="small" onClick={() => router.push("/settings/registries")}>
              Registry setup
            </Button>
          }
        />
      )}

      <Row gutter={[16, 16]} className={styles.heroRow}>
        <Col xs={24} md={12}>
          <div className={`${styles.heroCard} ${styles.heroCardActive}`}>
            <Text className={styles.heroLabel}>Active credits</Text>
            <div className={styles.heroValue}>{balance.activeTotal.displayLabel}</div>
            <Text type="secondary" className={styles.heroMeta}>
              {balance.activeTotal.creditKgs.toLocaleString()} kg CO₂
            </Text>
          </div>
        </Col>
        <Col xs={24} md={12}>
          <div className={`${styles.heroCard} ${styles.heroCardRetired}`}>
            <Text className={styles.heroLabel}>Retired credits</Text>
            <div className={styles.heroValue}>{balance.retiredTotal.displayLabel}</div>
            <Text type="secondary" className={styles.heroMeta}>
              {balance.retiredTotal.creditKgs.toLocaleString()} kg CO₂
            </Text>
          </div>
        </Col>
      </Row>

      {balance.activeTotal.creditKgs === 0 && balance.retiredTotal.creditKgs === 0 && (
        <Alert
          type="info"
          showIcon
          className={styles.connectionAlert}
          message="No credits in inventory yet"
          description="Credits appear after verification and issuance on the registry. Submit monitoring data from the project workspace; use Ledger only for hold, deliver, transfer, and retire."
        />
      )}

      {balance.byProject && balance.byProject.length > 0 && (
        <div className={styles.breakdownCard}>
          <Text strong className={styles.breakdownTitle}>
            By project
          </Text>
          <div className={styles.breakdownList}>
            {balance.byProject.map((row) => (
              <div key={row.projectId} className={styles.breakdownRow}>
                <Text className={styles.breakdownName}>{row.projectId}</Text>
                <Text className={styles.breakdownAmount}>{row.active.displayLabel}</Text>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={styles.quickActions}>
        <Text strong className={styles.quickActionsTitle}>
          Quick actions
        </Text>
        <Row gutter={[12, 12]}>
          <Col xs={24} sm={8}>
            <button type="button" className={styles.actionCard} onClick={() => navigateToTab("deliver")}>
              <SendOutlined />
              <span>Deliver</span>
            </button>
          </Col>
          <Col xs={24} sm={8}>
            <button type="button" className={styles.actionCard} onClick={() => navigateToTab("transfer")}>
              <SwapOutlined />
              <span>Transfer</span>
            </button>
          </Col>
          <Col xs={24} sm={8}>
            <button type="button" className={styles.actionCard} onClick={() => navigateToTab("retire")}>
              <StopOutlined />
              <span>Retire</span>
            </button>
          </Col>
        </Row>
      </div>
    </div>
  );
}
