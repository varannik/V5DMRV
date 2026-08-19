"use client";

import { Suspense, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import V3PageSkeleton from "../../components/V3PageSkeleton";

function Redirect() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const statementId = params.statementId as string;

  useEffect(() => {
    const projectId =
      localStorage.getItem("selectedRegistryProjectId") ||
      localStorage.getItem("isometricProjectId") ||
      localStorage.getItem("selectedProjectId");
    const view = searchParams.get("view") || "details";
    if (projectId) {
      router.replace(
        `/r/isometric/p/${encodeURIComponent(projectId)}/statements/${encodeURIComponent(statementId)}?view=${view}`,
      );
    } else {
      router.replace("/projects");
    }
  }, [statementId, router, searchParams]);

  return <V3PageSkeleton rows={4} />;
}

export default function LegacyGhgStatementRedirect() {
  return (
    <Suspense fallback={<V3PageSkeleton rows={4} />}>
      <Redirect />
    </Suspense>
  );
}
