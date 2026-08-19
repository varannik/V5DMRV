"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import WorkspaceGate from "@/app/shell/WorkspaceGate";
import GhgEntryDetail from "@/app/v3/ghg-entries/GhgEntryDetail";
import V3PageSkeleton from "@/app/v3/components/V3PageSkeleton";
import type { GhgEntryView } from "@/app/v3/types/v3";

function EntryDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const entryId = params.entryId as string;
  const viewParam = searchParams.get("view") || "components";
  const view = (
    ["raw-data", "components", "calculation", "datapoints", "sources"].includes(viewParam)
      ? viewParam
      : "components"
  ) as GhgEntryView;

  return (
    <WorkspaceGate>
      {({ isometricProjectId, localProjectId }) => (
        <GhgEntryDetail
          removalId={entryId}
          projectId={isometricProjectId}
          activeView={view}
          localProjectId={localProjectId}
        />
      )}
    </WorkspaceGate>
  );
}

export default function MonitoringEntryPage() {
  return (
    <Suspense fallback={<V3PageSkeleton rows={6} />}>
      <EntryDetailContent />
    </Suspense>
  );
}
