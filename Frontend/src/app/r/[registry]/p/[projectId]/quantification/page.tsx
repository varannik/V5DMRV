"use client";

import WorkspaceGate from "@/app/shell/WorkspaceGate";
import LCAPage from "@/app/v3/lca/LCAPage";
import PuroQuantificationPage from "@/app/shell/puro/PuroQuantificationPage";

export default function Page() {
  return (
    <WorkspaceGate>
      {({ registry, isometricProjectId, localProjectId, registryProjectId }) =>
        registry === "puro" ? (
          <PuroQuantificationPage facilityId={registryProjectId} />
        ) : (
          <LCAPage
            isometricProjectId={isometricProjectId}
            localProjectId={localProjectId}
          />
        )
      }
    </WorkspaceGate>
  );
}
