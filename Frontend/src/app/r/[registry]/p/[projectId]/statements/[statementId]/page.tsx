"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import WorkspaceGate from "@/app/shell/WorkspaceGate";
import GhgStatementDetail from "@/app/v3/ghg-statements/GhgStatementDetail";
import V3PageSkeleton from "@/app/v3/components/V3PageSkeleton";
import type { GhgStatementView } from "@/app/v3/types/v3";

function StatementDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const statementId = params.statementId as string;
  const viewParam = searchParams.get("view") || "details";
  const view = (
    [
      "details",
      "entries",
      "monitoring",
      "emissions",
      "sensitivity",
      "submissions",
    ].includes(viewParam)
      ? viewParam
      : "details"
  ) as GhgStatementView;

  return (
    <WorkspaceGate>
      {({ isometricProjectId, localProjectId }) => (
        <GhgStatementDetail
          statementId={statementId}
          projectId={isometricProjectId}
          activeView={view}
          localProjectId={localProjectId}
        />
      )}
    </WorkspaceGate>
  );
}

export default function StatementDetailPage() {
  return (
    <Suspense fallback={<V3PageSkeleton rows={6} />}>
      <StatementDetailContent />
    </Suspense>
  );
}
