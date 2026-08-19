"use client";

import { Suspense, use, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function Inner({
  params,
}: {
  params: Promise<{ projectId: string; statementId: string }>;
}) {
  const { projectId, statementId } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  useEffect(() => {
    const qs = searchParams?.toString();
    const base = `/r/isometric/p/${encodeURIComponent(projectId)}/statements/${encodeURIComponent(statementId)}`;
    router.replace(qs ? `${base}?${qs}` : base);
  }, [projectId, statementId, router, searchParams]);
  return null;
}

export default function LegacyStatementRedirect({
  params,
}: {
  params: Promise<{ projectId: string; statementId: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Inner params={params} />
    </Suspense>
  );
}
