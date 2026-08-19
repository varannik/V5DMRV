"use client";

import { Suspense, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import V3PageSkeleton from "../../components/V3PageSkeleton";

function Redirect() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const removalId = params.removalId as string;

  useEffect(() => {
    const projectId =
      localStorage.getItem("selectedRegistryProjectId") ||
      localStorage.getItem("isometricProjectId") ||
      localStorage.getItem("selectedProjectId");
    const view = searchParams.get("view") || "components";
    if (projectId) {
      router.replace(
        `/r/isometric/p/${encodeURIComponent(projectId)}/monitoring/${encodeURIComponent(removalId)}?view=${view}`,
      );
    } else {
      router.replace("/projects");
    }
  }, [removalId, router, searchParams]);

  return <V3PageSkeleton rows={4} />;
}

export default function LegacyGhgEntryRedirect() {
  return (
    <Suspense fallback={<V3PageSkeleton rows={4} />}>
      <Redirect />
    </Suspense>
  );
}
