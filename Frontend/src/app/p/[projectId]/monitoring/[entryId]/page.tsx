"use client";

import { Suspense, use, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function Inner({
  params,
}: {
  params: Promise<{ projectId: string; entryId: string }>;
}) {
  const { projectId, entryId } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  useEffect(() => {
    const qs = searchParams?.toString();
    const base = `/r/isometric/p/${encodeURIComponent(projectId)}/monitoring/${encodeURIComponent(entryId)}`;
    router.replace(qs ? `${base}?${qs}` : base);
  }, [projectId, entryId, router, searchParams]);
  return null;
}

export default function LegacyEntryRedirect({
  params,
}: {
  params: Promise<{ projectId: string; entryId: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Inner params={params} />
    </Suspense>
  );
}
