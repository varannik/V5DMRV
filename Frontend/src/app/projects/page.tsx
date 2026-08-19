"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Button, Table, Tag, message, Space, Alert } from "antd";
import { SettingOutlined, ReloadOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { getLedgerSummary } from "@/app/services/api/ledgerAPI";
import { useRegistry } from "@/app/shell/registry/RegistryContext";
import { registryProjectPath } from "@/app/shell/types";
import styles from "./projects.module.css";

interface PortfolioRow {
  id: string;
  name: string;
  registry: string;
  status: string;
  nextAction: string;
}

export default function ProjectsPage() {
  const router = useRouter();
  const {
    registry,
    manifest,
    projects,
    projectsLoading,
    projectsError,
    refreshProjects,
    setSelectedProjectId,
  } = useRegistry();
  const [creditsYtd, setCreditsYtd] = useState<number | null>(null);
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    void (async () => {
      try {
        const summaryRes = await getLedgerSummary().catch(() => null);
        if (summaryRes?.success && summaryRes.data) {
          const data = summaryRes.data as Record<string, unknown>;
          const issued =
            (typeof data.totalIssuedKg === "number" ? data.totalIssuedKg : null) ??
            (typeof data.total_credits === "number" ? data.total_credits : null) ??
            (typeof data.balanceKg === "number" ? data.balanceKg : null);
          setCreditsYtd(typeof issued === "number" ? issued / 1000 : null);
        }
      } catch {
        /* soft fail */
      }
    })();
  }, []);

  useEffect(() => {
    if (projectsError) messageApi.warning(projectsError);
  }, [projectsError, messageApi]);

  const rows: PortfolioRow[] = useMemo(
    () =>
      projects.map((p) => ({
        id: p.id,
        name: p.name,
        registry: manifest.label,
        status: p.status || "—",
        nextAction: "Open overview",
      })),
    [projects, manifest.label],
  );

  const kpis = useMemo(
    () => ({
      projects: rows.length,
      credits: creditsYtd,
    }),
    [rows.length, creditsYtd],
  );

  const openProject = (id: string) => {
    setSelectedProjectId(id);
    router.push(registryProjectPath(registry, id, "overview"));
  };

  return (
    <div className={styles.page}>
      {contextHolder}
      <div className={styles.heroRow}>
        <div className={styles.hero}>
          <h1 className={styles.heroTitle}>Portfolio</h1>
          <p className={styles.heroSub}>
            Projects from {manifest.label}. Select one to open the MRV workspace.
          </p>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void refreshProjects()} loading={projectsLoading}>
            Refresh
          </Button>
          <Button icon={<SettingOutlined />} onClick={() => router.push("/settings/registries")}>
            Registries
          </Button>
        </Space>
      </div>

      {!manifest.enabled && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={`${manifest.label} is coming soon`}
          description="Switch registry in the top bar to Isometric to browse live Certify projects."
        />
      )}

      <div className={styles.kpiRow}>
        <div className={styles.kpi}>
          <div className={styles.kpiValue}>{kpis.projects}</div>
          <div className={styles.kpiLabel}>Projects</div>
        </div>
        <div className={styles.kpi}>
          <div className={styles.kpiValue}>{manifest.label}</div>
          <div className={styles.kpiLabel}>Registry</div>
        </div>
        <div className={styles.kpi}>
          <div className={styles.kpiValue}>
            {kpis.credits != null
              ? kpis.credits.toLocaleString(undefined, { maximumFractionDigits: 0 })
              : "—"}
          </div>
          <div className={styles.kpiLabel}>Credits (tCO₂e)</div>
        </div>
      </div>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Projects</h2>
        <div className={styles.tableWrap}>
          <Table
            loading={projectsLoading}
            rowKey="id"
            dataSource={rows}
            pagination={{ pageSize: 10 }}
            onRow={(record) => ({
              onClick: () => openProject(record.id),
              style: { cursor: "pointer" },
            })}
            columns={[
              { title: "Project", dataIndex: "name", key: "name" },
              {
                title: "Registry",
                dataIndex: "registry",
                key: "registry",
                render: (v: string) => <span className={styles.registryPill}>{v}</span>,
              },
              {
                title: "Status",
                dataIndex: "status",
                key: "status",
                render: (s: string) => <Tag>{s}</Tag>,
              },
              { title: "Next action", dataIndex: "nextAction", key: "next" },
            ]}
            locale={{
              emptyText: (
                <div className={styles.empty}>
                  {manifest.enabled
                    ? "No projects in this registry yet. Connect credentials under Registries, then refresh."
                    : `${manifest.label} support is coming soon.`}
                </div>
              ),
            }}
          />
        </div>
      </section>
    </div>
  );
}
