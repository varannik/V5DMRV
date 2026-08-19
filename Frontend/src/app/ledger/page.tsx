"use client";

import { Suspense, useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Spin } from "antd";
import LedgerShell from "./LedgerShell";
import { useAppContext } from "@/context/AppContext";
import {
  isLedgerTab,
  ledgerNavTab,
  type LedgerTab,
} from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";

function LedgerPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const registryParam = searchParams.get("registry");
  const activeTab: LedgerTab = isLedgerTab(tabParam) ? tabParam : "overview";
  const activeRegistry = LEDGER_ACTIVE_REGISTRY;
  const { setLedgerTab, setLedgerRegistry, setWorkspaceMode } = useAppContext();

  const canonicalUrl = useMemo(
    () => `/ledger?tab=${activeTab}&registry=${LEDGER_ACTIVE_REGISTRY}`,
    [activeTab],
  );

  useEffect(() => {
    setWorkspaceMode("ledger");
    setLedgerTab(ledgerNavTab(activeTab));
    setLedgerRegistry(LEDGER_ACTIVE_REGISTRY);
  }, [activeTab, setLedgerRegistry, setLedgerTab, setWorkspaceMode]);

  useEffect(() => {
    if (registryParam !== LEDGER_ACTIVE_REGISTRY || tabParam !== activeTab) {
      router.replace(canonicalUrl);
    }
  }, [activeTab, canonicalUrl, registryParam, router, tabParam]);

  return <LedgerShell activeTab={activeTab} activeRegistry={activeRegistry} />;
}

export default function LedgerPage() {
  return (
    <Suspense
      fallback={
        <div style={{ display: "flex", justifyContent: "center", padding: 80 }}>
          <Spin size="large" />
        </div>
      }
    >
      <LedgerPageContent />
    </Suspense>
  );
}
