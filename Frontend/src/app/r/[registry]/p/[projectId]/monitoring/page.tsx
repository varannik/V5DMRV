"use client";

import WorkspaceGate from "@/app/shell/WorkspaceGate";
import GhgEntriesPage from "@/app/v3/ghg-entries/GhgEntriesPage";
import PuroMonitoringPage from "@/app/shell/puro/PuroMonitoringPage";

export default function Page() {
  return (
    <WorkspaceGate>
      {({ registry, isometricProjectId, localProjectId, registryProjectId }) =>
        registry === "puro" ? (
          <PuroMonitoringPage facilityId={registryProjectId} />
        ) : (
          <GhgEntriesPage
            isometricProjectId={isometricProjectId}
            localProjectId={localProjectId}
          />
        )
      }
    </WorkspaceGate>
  );
}
