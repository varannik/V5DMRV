"use client";

import WorkspaceGate from "@/app/shell/WorkspaceGate";
import GhgStatementsPage from "@/app/v3/ghg-statements/GhgStatementsPage";

export default function Page() {
  return (
    <WorkspaceGate>
      {({ isometricProjectId, localProjectId }) => (
        <GhgStatementsPage
          isometricProjectId={isometricProjectId}
          localProjectId={localProjectId}
        />
      )}
    </WorkspaceGate>
  );
}
