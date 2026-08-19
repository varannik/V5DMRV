"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { registryProjectPath } from "@/app/shell/types";
import type { RegistryId } from "@/app/shell/registry/types";
import { isRegistryId } from "@/app/shell/registry/types";

export default function RegistryProjectIndex({
  params,
}: {
  params: Promise<{ registry: string; projectId: string }>;
}) {
  const { registry, projectId } = use(params);
  const router = useRouter();
  useEffect(() => {
    const reg: RegistryId = isRegistryId(registry) ? registry : "isometric";
    router.replace(registryProjectPath(reg, decodeURIComponent(projectId), "overview"));
  }, [registry, projectId, router]);
  return null;
}
