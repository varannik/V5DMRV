"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spin } from "antd";

/**
 * P4 — /process wizard removed from the product surface.
 * Always redirect into the Certify portfolio.
 */
export default function ProcessRetiredPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/projects");
  }, [router]);

  return (
    <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
      <Spin size="large" tip="Redirecting to Certify workspace…" />
    </div>
  );
}
