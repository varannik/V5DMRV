"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import V3PageSkeleton from "./components/V3PageSkeleton";
import { V3_TAB_TO_NAV, projectPath } from "@/app/shell/types";
import { isV3Tab, DEFAULT_V3_TAB } from "./types/v3";

/**
 * Legacy /v3 entry — redirect into the Certify project workspace.
 */
function V3Redirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    const tab = isV3Tab(tabParam) ? tabParam : DEFAULT_V3_TAB;
    const surface = V3_TAB_TO_NAV[tab] || "overview";
    const isoProject = searchParams.get("project");
    const projectId =
      isoProject ||
      (typeof window !== "undefined" &&
        (localStorage.getItem("selectedRegistryProjectId") ||
          localStorage.getItem("isometricProjectId") ||
          localStorage.getItem("selectedProjectId"))) ||
      null;

    if (projectId) {
      if (isoProject) localStorage.setItem("isometricProjectId", isoProject);
      router.replace(projectPath(projectId, surface));
      return;
    }

    router.replace("/projects");
  }, [router, searchParams]);

  return <V3PageSkeleton rows={6} />;
}

export default function V3Page() {
  return (
    <Suspense fallback={<V3PageSkeleton rows={6} />}>
      <V3Redirect />
    </Suspense>
  );
}
