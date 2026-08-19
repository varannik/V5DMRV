"use client";

import React, { useState } from "react";
import { Alert, Button, Collapse, Modal, Radio, message } from "antd";
import {
  CloudDownloadOutlined,
  ReloadOutlined,
  SendOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { evaluateCompliance } from "@/app/services/api/parityAPI";
import V3PageHeader from "../components/V3PageHeader";
import V3StatusBadge from "../components/V3StatusBadge";
import { useLCASettings } from "../hooks/useLCASettings";
import type { LcaCalculationMethod } from "./utils/lcaCalculations";
import LCASettingsPanel from "./components/LCASettingsPanel";
import LCANetNegativityBar from "./components/LCANetNegativityBar";
import styles from "../v3.module.css";

interface LCAPageProps {
  isometricProjectId: string;
  localProjectId: string | null;
}

export default function LCAPage({ isometricProjectId, localProjectId }: LCAPageProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const [calculationMethod, setCalculationMethod] =
    useState<LcaCalculationMethod>("over_period");
  const [checksPassed, setChecksPassed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  const {
    lcaTemplate,
    templateInputValues,
    inputStats,
    totals,
    lcaStatus,
    loading,
    preparing,
    syncing,
    syncError,
    error,
    refresh,
    setInputValue,
    syncInputs,
  } = useLCASettings({ isometricProjectId, localProjectId });

  const handleRunDataChecks = async () => {
    if (!localProjectId) {
      messageApi.warning("Local project mapping is required for compliance checks.");
      return;
    }
    setChecking(true);
    try {
      const res = await evaluateCompliance(localProjectId, { scope: "lca" });
      const passed = res?.success !== false && (res?.passed ?? res?.data?.passed ?? true);
      setChecksPassed(passed);
      messageApi.success(passed ? "Data checks passed" : "Data checks completed with warnings");
    } catch (err) {
      setChecksPassed(false);
      messageApi.error(err instanceof Error ? err.message : "Data checks failed");
    } finally {
      setChecking(false);
    }
  };

  const handleSync = async () => {
    const result = await syncInputs();
    if (result.success) {
      messageApi.success("LCA inputs synced to Isometric");
    } else {
      messageApi.error(result.error || "Failed to sync LCA inputs");
    }
  };

  const canSubmit = checksPassed && inputStats.filled > 0 && !syncing;

  return (
    <>
      {contextHolder}
      <V3PageHeader
        title="LCA"
        subtitle="Configure life cycle assessment settings and sync inputs with Isometric."
        meta={
          <V3StatusBadge
            label={String(lcaStatus).toUpperCase()}
            variant={lcaStatus === "ready" ? "verified" : "draft"}
          />
        }
        actions={
          <>
            <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading || preparing}>
              Refresh
            </Button>
            <Button icon={<CloudDownloadOutlined />} onClick={refresh} loading={loading}>
              Pull template
            </Button>
            <Button
              icon={<ThunderboltOutlined />}
              loading={checking}
              onClick={handleRunDataChecks}
              className={styles.dataChecksButton}
            >
              Run data checks
            </Button>
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={syncing}
              disabled={!canSubmit}
              onClick={handleSync}
            >
              Submit
            </Button>
          </>
        }
      />

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
      ) : null}
      {syncError ? (
        <Alert type="warning" showIcon message={syncError} style={{ marginBottom: 16 }} />
      ) : null}

      <Collapse
        defaultActiveKey={["settings"]}
        className={styles.lcaCollapse}
        items={[
          {
            key: "settings",
            label: "Settings",
            children: (
              <>
                <p className={styles.pageSubtitle}>
                  Configure settings for your LCA. Choose a calculation method and fill in template
                  inputs.
                </p>
                <div className={styles.lcaMethodRow}>
                  <div className={styles.lcaMethodCard}>
                    <div className={styles.detailLabel}>Calculation method</div>
                    <Radio.Group
                      value={calculationMethod}
                      onChange={(e) => setCalculationMethod(e.target.value)}
                    >
                      <Radio value="per_functional_unit">Net removal per tonne</Radio>
                      <Radio value="over_period">Net removal over period</Radio>
                    </Radio.Group>
                  </div>
                  <div className={styles.lcaMethodCard}>
                    <div className={styles.detailLabel}>Inputs progress</div>
                    <strong>
                      {inputStats.filled} / {inputStats.total}
                    </strong>{" "}
                    inputs filled
                  </div>
                </div>
                <LCASettingsPanel
                  lcaTemplate={lcaTemplate}
                  templateInputValues={templateInputValues}
                  loading={loading || preparing}
                  onInputChange={setInputValue}
                />
              </>
            ),
          },
        ]}
      />

      <LCANetNegativityBar
        netTonnes={totals.bestNetTonnes}
        removalEfficiencyPct={totals.removalEfficiencyPct}
        lcaEmissionsTonnes={totals.lcaTotalTonnes + totals.localEstimateTonnes}
        onShowBreakdown={() => setBreakdownOpen(true)}
      />

      <Modal
        title="Net negativity breakdown"
        open={breakdownOpen}
        onCancel={() => setBreakdownOpen(false)}
        footer={null}
      >
        <div className={styles.detailGrid}>
          <div className={styles.detailRow}>
            <div className={styles.detailLabel}>Net removal (latest)</div>
            <div className={styles.detailValue}>{totals.bestNetTonnes.toFixed(3)} tCO₂e</div>
          </div>
          <div className={styles.detailRow}>
            <div className={styles.detailLabel}>Isometric LCA total</div>
            <div className={styles.detailValue}>{totals.lcaTotalTonnes.toFixed(3)} tCO₂e</div>
          </div>
          <div className={styles.detailRow}>
            <div className={styles.detailLabel}>Local estimates</div>
            <div className={styles.detailValue}>{totals.localEstimateTonnes.toFixed(3)} tCO₂e</div>
          </div>
          <div className={styles.detailRow}>
            <div className={styles.detailLabel}>Linked removals</div>
            <div className={styles.detailValue}>{totals.removalCount}</div>
          </div>
          <div className={styles.detailRow}>
            <div className={styles.detailLabel}>Synced components</div>
            <div className={styles.detailValue}>{totals.componentCount}</div>
          </div>
        </div>
      </Modal>
    </>
  );
}
