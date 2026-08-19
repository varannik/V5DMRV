"use client";

import React from "react";
import { Spin } from "antd";
import { useProjectWorkspace } from "@/app/shell/ProjectWorkspaceProvider";
import WorkspaceGate from "@/app/shell/WorkspaceGate";
import PuroOverviewPage from "@/app/shell/puro/PuroOverviewPage";
import IsometricOverview from "./IsometricOverview";
import styles from "@/app/shell/workspace.module.css";

export default function OverviewPage() {
  const { registry, loading } = useProjectWorkspace();

  if (loading) {
    return (
      <div className={styles.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }

  if (registry === "puro") {
    return (
      <WorkspaceGate>
        {({ registryProjectId, projectName }) => (
          <PuroOverviewPage facilityId={registryProjectId} facilityName={projectName} />
        )}
      </WorkspaceGate>
    );
  }

  return <IsometricOverview />;
}
