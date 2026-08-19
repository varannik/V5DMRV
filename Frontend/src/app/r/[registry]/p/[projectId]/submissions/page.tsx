"use client";

import WorkspaceGate from "@/app/shell/WorkspaceGate";
import SubmissionsPage from "@/app/v3/submissions/SubmissionsPage";
import PuroSubmissionsPage from "@/app/shell/puro/PuroSubmissionsPage";

export default function Page() {
  return (
    <WorkspaceGate>
      {({ registry, isometricProjectId, localProjectId, registryProjectId }) =>
        registry === "puro" ? (
          <PuroSubmissionsPage facilityId={registryProjectId} />
        ) : (
          <SubmissionsPage
            isometricProjectId={isometricProjectId}
            localProjectId={localProjectId}
          />
        )
      }
    </WorkspaceGate>
  );
}
