"use client";

import React from "react";
import Link from "next/link";
import { Alert, Button } from "antd";
import V3PageSkeleton from "../components/V3PageSkeleton";
import { useGhgEntryDetail } from "../hooks/useGhgEntryDetail";
import type { GhgEntryView } from "../types/v3";
import GhgEntryHeader from "./components/GhgEntryHeader";
import GhgEntryTabNav from "./components/GhgEntryTabNav";
import ComponentsTab from "./components/ComponentsTab";
import DatapointsTab from "./components/DatapointsTab";
import CalculationViewTab from "./components/CalculationViewTab";
import SourcesTab from "./components/SourcesTab";
import RawDataTab from "../monitoring-data/RawDataTab";
import styles from "../v3.module.css";
import { monitoringListHref } from "@/app/shell/workspaceLinks";
import { registryProjectPath } from "@/app/shell/types";
import { getRegistryManifest } from "@/app/shell/registry/manifests";

const VALID_VIEWS: GhgEntryView[] = [
  "raw-data",
  "components",
  "calculation",
  "datapoints",
  "sources",
];

interface GhgEntryDetailProps {
  removalId: string;
  projectId: string | null;
  activeView: GhgEntryView;
  localProjectId?: string | null;
}

export default function GhgEntryDetail({
  removalId,
  projectId,
  activeView,
  localProjectId,
}: GhgEntryDetailProps) {
  const { removal, components, datapoints, sources, projectSources, loading, error, refresh } =
    useGhgEntryDetail({
      removalId,
      isometricProjectId: projectId,
    });

  const backHref = monitoringListHref(localProjectId, projectId);
  const view = VALID_VIEWS.includes(activeView) ? activeView : "components";
  const evidenceHref = projectId
    ? registryProjectPath("isometric", projectId, "evidence")
    : null;
  const canLink = getRegistryManifest("isometric").supports.datapointSourceLink;

  return (
    <div className={styles.page}>
      <Link href={backHref}>
        <Button type="link" style={{ paddingLeft: 0, marginBottom: 8 }}>
          ← Back to monitoring
        </Button>
      </Link>

      <GhgEntryHeader removal={removal} backHref={backHref} />
      <GhgEntryTabNav
        removalId={removalId}
        projectId={projectId}
        activeView={view}
        localProjectId={localProjectId}
      />

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
      ) : null}

      {loading && !removal ? (
        <V3PageSkeleton rows={5} showHeader={false} />
      ) : (
        <div
          className={styles.entryTabPanel}
          role="tabpanel"
          id={`v3-tabpanel-${view}`}
          aria-labelledby={`v3-tab-${view}`}
        >
          {view === "raw-data" ? (
            <RawDataTab
              entryId={removalId}
              projectId={projectId}
              localProjectId={localProjectId ?? null}
              onEntryChanged={refresh}
            />
          ) : null}
          {view === "components" && projectId ? (
            <ComponentsTab
              removalId={removalId}
              projectId={projectId}
              localProjectId={localProjectId ?? null}
              components={components}
              loading={loading}
              onRefresh={refresh}
            />
          ) : null}
          {view === "components" && !projectId ? (
            <Alert
              type="info"
              showIcon
              message="Project context is required to manage components."
            />
          ) : null}
          {view === "calculation" ? (
            <CalculationViewTab
              removalId={removalId}
              components={components}
              loading={loading}
              refreshToken={components.map((c) => `${c.id}:${c.missingInputs}:${c.co2eKg}`).join("|")}
            />
          ) : null}
          {view === "datapoints" ? (
            <DatapointsTab
              datapoints={datapoints}
              loading={loading}
              projectSources={projectSources}
              canLinkSources={canLink}
              removalId={removalId}
              localProjectId={localProjectId ?? null}
              onChanged={refresh}
            />
          ) : null}
          {view === "sources" ? (
            <SourcesTab sources={sources} loading={loading} evidenceHref={evidenceHref} />
          ) : null}
        </div>
      )}
    </div>
  );
}
