"use client";

import WorkspaceGate from "@/app/shell/WorkspaceGate";
import ProjectEmissionsPage from "@/app/v3/project-emissions/ProjectEmissionsPage";

export default function Page() {
  return (
    <WorkspaceGate>
      {({ isometricProjectId }) => (
        <ProjectEmissionsPage isometricProjectId={isometricProjectId} />
      )}
    </WorkspaceGate>
  );
}
