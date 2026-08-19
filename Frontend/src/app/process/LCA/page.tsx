"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spin } from "antd";

/** Legacy /process/LCA → Quantification (or portfolio if no project). */
export default function ProcessLcaRedirect() {
  const router = useRouter();
  useEffect(() => {
    const projectId =
      typeof window !== "undefined"
        ? localStorage.getItem("selectedRegistryProjectId") ||
          localStorage.getItem("isometricProjectId") ||
          localStorage.getItem("selectedProjectId")
        : null;
    router.replace(
      projectId
        ? `/r/isometric/p/${encodeURIComponent(projectId)}/quantification`
        : "/projects",
    );
  }, [router]);
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
      <Spin size="large" />
    </div>
  );
}
