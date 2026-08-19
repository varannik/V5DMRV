"use client";

import React from "react";
import { Alert, Button, Spin } from "antd";
import { useRouter } from "next/navigation";
import { useProjectWorkspace } from "@/app/shell/ProjectWorkspaceProvider";
import styles from "./workspace.module.css";

export default function WorkspaceGate({
  children,
  requireRegistryProject = true,
}: {
  children: (ctx: {
    localProjectId: string;
    isometricProjectId: string;
    registryProjectId: string;
    projectName: string;
    registry: string;
  }) => React.ReactNode;
  /** @deprecated use requireRegistryProject */
  requireIsometric?: boolean;
  requireRegistryProject?: boolean;
}) {
  const router = useRouter();
  const ctx = useProjectWorkspace();
  const requireProject = requireRegistryProject;

  if (ctx.loading) {
    return (
      <div className={styles.loadingWrap}>
        <Spin size="large" />
      </div>
    );
  }

  if (requireProject && !ctx.registryProjectId) {
    return (
      <div className={styles.workspace}>
        <Alert
          className={styles.mapAlert}
          type="warning"
          showIcon
          message="No registry project selected"
          description="Choose a project from the top bar. Projects are loaded from the selected registry."
          action={
            <Button size="small" type="primary" onClick={() => router.push("/projects")}>
              Open projects
            </Button>
          }
        />
      </div>
    );
  }

  if (requireProject && ctx.registry === "isometric" && !ctx.isometricProjectId) {
    return (
      <div className={styles.workspace}>
        <Alert
          className={styles.mapAlert}
          type="warning"
          showIcon
          message="Isometric project required"
          description="Connect Isometric in Settings and select a Certify project in the top bar."
          action={
            <Button size="small" type="primary" onClick={() => router.push("/settings/registries")}>
              Open settings
            </Button>
          }
        />
      </div>
    );
  }

  if (requireProject && ctx.registry === "puro" && !ctx.registryProjectId) {
    return (
      <div className={styles.workspace}>
        <Alert
          className={styles.mapAlert}
          type="warning"
          showIcon
          message="Puro facility required"
          description="Connect Puro.earth in Settings (Partner Client Secret + redeem) and select a facility in the top bar."
          action={
            <Button size="small" type="primary" onClick={() => router.push("/settings/registries")}>
              Open settings
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.workspace}>
      {children({
        localProjectId: ctx.localProjectId,
        isometricProjectId: ctx.isometricProjectId || ctx.registryProjectId,
        registryProjectId: ctx.registryProjectId,
        projectName: ctx.projectName,
        registry: ctx.registry,
      })}
    </div>
  );
}
