"use client";

import React from "react";
import { Alert, Button } from "antd";
import { useRouter } from "next/navigation";
import { useConnectedRegistries } from "@/app/ledger/hooks/useConnectedRegistries";
import ledgerStyles from "@/app/ledger/ledger.module.css";
import ProjectSelector from "./components/ProjectSelector";
import V3EmptyState from "./components/V3EmptyState";
import V3ErrorBoundary from "./components/V3ErrorBoundary";
import V3PageSkeleton from "./components/V3PageSkeleton";
import ProjectEmissionsPage from "./project-emissions/ProjectEmissionsPage";
import GhgEntriesPage from "./ghg-entries/GhgEntriesPage";
import GhgStatementsPage from "./ghg-statements/GhgStatementsPage";
import LCAPage from "./lca/LCAPage";
import SubmissionsPage from "./submissions/SubmissionsPage";
import { useIsometricProjects } from "./hooks/useIsometricProjects";
import { useV3ProjectContext } from "./hooks/useV3ProjectContext";
import styles from "./v3.module.css";
import { type V3Tab } from "./types/v3";

interface V3ShellProps {
  activeTab: V3Tab;
}

function TabContent({
  activeTab,
  isometricProjectId,
  localProjectId,
}: {
  activeTab: V3Tab;
  isometricProjectId: string;
  localProjectId: string | null;
}) {
  switch (activeTab) {
    case "project-emissions":
      return (
        <ProjectEmissionsPage isometricProjectId={isometricProjectId} />
      );
    case "ghg-entries":
      return <GhgEntriesPage isometricProjectId={isometricProjectId} />;
    case "ghg-statements":
      return <GhgStatementsPage isometricProjectId={isometricProjectId} />;
    case "lca":
      return (
        <LCAPage
          isometricProjectId={isometricProjectId}
          localProjectId={localProjectId}
        />
      );
    case "submissions":
      return (
        <SubmissionsPage
          isometricProjectId={isometricProjectId}
          localProjectId={localProjectId}
        />
      );
    default:
      return null;
  }
}

export default function V3Shell({ activeTab }: V3ShellProps) {
  const router = useRouter();
  const { connected, loading: registryLoading } = useConnectedRegistries();
  const { projects, loading: projectsLoading, error: projectsError, refresh: refreshProjects } = useIsometricProjects();
  const projectContext = useV3ProjectContext(projects, projectsLoading);

  const isIsometricConnected = connected.includes("isometric");

  const handleProjectChange = (projectId: string) => {
    projectContext.setProject(projectId);
  };

  const hasProject = Boolean(projectContext.isometricProjectId);
  const isStaleProject =
    hasProject &&
    !projectsLoading &&
    projects.length > 0 &&
    !projects.some((p) => p.isometricProjectId === projectContext.isometricProjectId);

  return (
    <div className={ledgerStyles.shell}>
      <a href="#v3-main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <div className={styles.contextToolbar}>
        <ProjectSelector
          value={projectContext.isometricProjectId}
          loading={projectsLoading}
          projects={projects}
          onChange={handleProjectChange}
          onOpen={refreshProjects}
        />
      </div>

      {!registryLoading && !isIsometricConnected ? (
        <Alert
          type="info"
          showIcon
          className={ledgerStyles.connectionAlert}
          message="Isometric not connected"
          description="Connect Isometric in Settings → Registries to manage Certify data here."
          action={
            <Button type="primary" size="small" onClick={() => router.push("/settings/registries")}>
              Connect registry
            </Button>
          }
        />
      ) : projectsError ? (
        <Alert
          type="error"
          showIcon
          message={projectsError}
          action={
            <Button size="small" onClick={() => window.location.reload()}>
              Retry
            </Button>
          }
        />
      ) : projectsLoading ? (
        <V3PageSkeleton rows={6} />
      ) : !projectsLoading && projects.length === 0 ? (
        <V3EmptyState
          title="No Isometric projects found"
          description="Connect Isometric in Settings and ensure your organisation has projects in Certify."
          actionLabel="Open settings"
          actionHref="/settings/registries"
        />
      ) : !hasProject ? (
        <V3EmptyState
          title="Select a project to continue"
          description="Choose a project from your Isometric Certify account using the toolbar above."
        />
      ) : (
        <div className={styles.contentArea} id="v3-main-content" tabIndex={-1}>
          {isStaleProject ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="Project may be out of sync"
              description="The selected project is no longer in your imported Isometric list. Re-map it in Settings or choose another project."
              action={
                <Button size="small" onClick={() => router.push("/settings/registries")}>
                  Open settings
                </Button>
              }
            />
          ) : null}
          <div className={styles.tabOutlet} role="main">
            <V3ErrorBoundary title="Tab failed to load">
              <TabContent
                activeTab={activeTab}
                isometricProjectId={projectContext.isometricProjectId!}
                localProjectId={projectContext.localProjectId}
              />
            </V3ErrorBoundary>
          </div>
        </div>
      )}
    </div>
  );
}
