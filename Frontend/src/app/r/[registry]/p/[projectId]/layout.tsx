"use client";

import React, { use } from "react";
import { ProjectWorkspaceProvider } from "@/app/shell/ProjectWorkspaceProvider";

export default function RegistryProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ registry: string; projectId: string }>;
}) {
  const { registry, projectId } = use(params);
  return (
    <ProjectWorkspaceProvider
      registry={decodeURIComponent(registry)}
      projectId={decodeURIComponent(projectId)}
    >
      {children}
    </ProjectWorkspaceProvider>
  );
}
