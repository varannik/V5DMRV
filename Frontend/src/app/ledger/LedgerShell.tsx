"use client";

import React from "react";
import { Alert, Button } from "antd";
import {
  AppstoreOutlined,
  DatabaseOutlined,
  SendOutlined,
  SwapOutlined,
  StopOutlined,
  HistoryOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./ledger.module.css";
import CreditOverview from "./CreditOverview";
import CreditBatches from "./CreditBatches";
import CreditActivity from "./CreditActivity";
import DeliverCreditsWizard from "./DeliverCreditsWizard";
import TransferCreditsWizard from "./TransferCreditsWizard";
import RetireCreditsWizard from "./RetireCreditsWizard";
import BuyCredits, { BuyCreditsOutcome } from "./BuyCredits";
import MockStripeCheckout from "./MockStripeCheckout";
import MockCertificate from "./MockCertificate";
import { useConnectedRegistries } from "./hooks/useConnectedRegistries";
import {
  LEDGER_NAV_TABS,
  LEDGER_TAB_LABELS,
  ledgerNavTab,
  type LedgerNavTab,
  type LedgerRegistry,
  type LedgerTab,
} from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";

interface LedgerShellProps {
  activeTab: LedgerTab;
  activeRegistry: LedgerRegistry;
}

const TAB_ICONS: Record<LedgerNavTab, React.ReactNode> = {
  overview: <AppstoreOutlined />,
  batches: <DatabaseOutlined />,
  deliver: <SendOutlined />,
  transfer: <SwapOutlined />,
  retire: <StopOutlined />,
  activity: <HistoryOutlined />,
  buy: <ShoppingCartOutlined />,
};

const TAB_SHORT_LABELS: Record<LedgerNavTab, string> = {
  overview: "Overview",
  batches: "Batches",
  deliver: "Deliver",
  transfer: "Transfer",
  retire: "Retire",
  activity: "Activity",
  buy: "Buy",
};

function TabContent(props: LedgerShellProps) {
  switch (props.activeTab) {
    case "overview":
      return <CreditOverview activeRegistry={props.activeRegistry} />;
    case "batches":
      return <CreditBatches activeRegistry={props.activeRegistry} />;
    case "deliver":
      return <DeliverCreditsWizard activeRegistry={props.activeRegistry} />;
    case "transfer":
      return <TransferCreditsWizard activeRegistry={props.activeRegistry} />;
    case "retire":
      return <RetireCreditsWizard activeRegistry={props.activeRegistry} />;
    case "activity":
      return <CreditActivity activeRegistry={props.activeRegistry} />;
    case "buy":
      return <BuyCredits activeRegistry={props.activeRegistry} />;
    case "buy-success":
      return <BuyCreditsOutcome variant="success" />;
    case "buy-cancel":
      return <BuyCreditsOutcome variant="cancel" />;
    case "mock-checkout":
      return <MockStripeCheckout />;
    case "certificate":
      return <MockCertificate />;
    default:
      return null;
  }
}

export default function LedgerShell({ activeTab, activeRegistry }: LedgerShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { connected, loading, isometricLedgerMode } = useConnectedRegistries();
  const isIsometricConnected = connected.includes("isometric");
  const selectedNavTab = ledgerNavTab(activeTab);

  const navigateToTab = (tab: LedgerNavTab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    params.set("registry", LEDGER_ACTIVE_REGISTRY);
    router.push(`/ledger?${params.toString()}`);
  };

  return (
    <div className={styles.shell}>
      <nav className={styles.tabNav} aria-label="Ledger sections">
        {LEDGER_NAV_TABS.map((tab) => {
          const isActive = tab === selectedNavTab;
          return (
            <button
              key={tab}
              type="button"
              className={`${styles.tabNavItem} ${isActive ? styles.tabNavItemActive : ""}`}
              aria-current={isActive ? "page" : undefined}
              aria-label={LEDGER_TAB_LABELS[tab]}
              title={LEDGER_TAB_LABELS[tab]}
              onClick={() => navigateToTab(tab)}
            >
              <span className={styles.tabNavIcon}>{TAB_ICONS[tab]}</span>
              <span className={styles.tabNavLabel}>{TAB_SHORT_LABELS[tab]}</span>
            </button>
          );
        })}
      </nav>

      {!loading && isIsometricConnected && (
        <Alert
          type="info"
          showIcon
          className={styles.connectionAlert}
          message={
            isometricLedgerMode === "live"
              ? "Ledger mode: live registry credits"
              : "Ledger mode: mock (no live credits yet)"
          }
          description="Credits appear here after verification and issuance on the registry. Project data submission lives under the registry workspace (/r/…), not in Ledger."
        />
      )}

      {!loading && !isIsometricConnected ? (
        <Alert
          type="info"
          showIcon
          className={styles.connectionAlert}
          message="Registry not connected"
          description="Connect a registry in Settings to manage credits here. The active registry is shown in the top bar."
          action={
            <Button type="primary" size="small" onClick={() => router.push("/settings/registries")}>
              Open Settings
            </Button>
          }
        />
      ) : (
        <TabContent activeTab={activeTab} activeRegistry={activeRegistry} />
      )}
    </div>
  );
}
