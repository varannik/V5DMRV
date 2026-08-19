"use client";

import React, { useMemo } from "react";
import type { GhgStatementView } from "../../types/v3";
import { GHG_STATEMENT_VIEWS } from "../types";
import V3TabNav from "../../components/V3TabNav";
import { statementDetailHref } from "@/app/shell/workspaceLinks";

interface GhgStatementTabNavProps {
  statementId: string;
  projectId: string | null;
  activeView: GhgStatementView;
  localProjectId?: string | null;
}

export default function GhgStatementTabNav({
  statementId,
  projectId,
  activeView,
  localProjectId,
}: GhgStatementTabNavProps) {
  const items = useMemo(
    () =>
      GHG_STATEMENT_VIEWS.map((tab) => ({
        key: tab.key,
        label: tab.label,
        href: statementDetailHref(
          localProjectId,
          projectId || "",
          statementId,
          tab.key,
        ),
      })),
    [localProjectId, projectId, statementId],
  );

  return (
    <V3TabNav
      items={items}
      activeKey={activeView}
      ariaLabel="GHG statement detail tabs"
    />
  );
}
