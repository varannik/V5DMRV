"use client";

import React, { useMemo } from "react";
import type { GhgEntryView } from "../../types/v3";
import V3TabNav from "../../components/V3TabNav";
import { monitoringEntryHref } from "@/app/shell/workspaceLinks";

const TABS: { key: GhgEntryView; label: string }[] = [
  { key: "raw-data", label: "Raw data" },
  { key: "components", label: "Components" },
  { key: "calculation", label: "Calculation view" },
  { key: "datapoints", label: "Datapoints" },
  { key: "sources", label: "Sources" },
];

interface GhgEntryTabNavProps {
  removalId: string;
  projectId: string | null;
  activeView: GhgEntryView;
  localProjectId?: string | null;
}

export default function GhgEntryTabNav({
  removalId,
  projectId,
  activeView,
  localProjectId,
}: GhgEntryTabNavProps) {
  const items = useMemo(
    () =>
      TABS.map((tab) => ({
        key: tab.key,
        label: tab.label,
        href: monitoringEntryHref(
          localProjectId,
          projectId || "",
          removalId,
          tab.key,
        ),
      })),
    [localProjectId, projectId, removalId],
  );

  return (
    <V3TabNav items={items} activeKey={activeView} ariaLabel="GHG entry detail tabs" />
  );
}
