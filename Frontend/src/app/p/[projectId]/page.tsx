"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";

export default function LegacyProjectIndex({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = use(params);
  const router = useRouter();
  useEffect(() => {
    router.replace(`/r/isometric/p/${encodeURIComponent(projectId)}/overview`);
  }, [projectId, router]);
  return null;
}
