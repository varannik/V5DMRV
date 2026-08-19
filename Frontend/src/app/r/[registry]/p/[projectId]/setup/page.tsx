"use client";

import React from "react";
import { Spin } from "antd";
import { useProjectWorkspace } from "@/app/shell/ProjectWorkspaceProvider";
import WorkspaceGate from "@/app/shell/WorkspaceGate";
import PuroSetupPage from "@/app/shell/puro/PuroSetupPage";
import styles from "@/app/shell/workspace.module.css";

export default function SetupPage() {
  const { registry, loading } = useProjectWorkspace();

  if (loading) {
    return (
      <div className={styles.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }

  if (registry !== "puro") {
    return (
      <div className={styles.workspace}>
        <p>Setup is only available for Puro.earth facilities.</p>
      </div>
    );
  }

  return (
    <WorkspaceGate>
      {({ registryProjectId }) => <PuroSetupPage facilityId={registryProjectId} />}
    </WorkspaceGate>
  );
}
