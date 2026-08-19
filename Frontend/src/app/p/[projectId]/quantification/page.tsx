"use client";

import { use, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

function RedirectInner({
  params,
}: {
  params: Promise<{ projectId: string; entryId?: string; statementId?: string }>;
}) {
  const resolved = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  useEffect(() => {
    const projectId = encodeURIComponent(resolved.projectId);
    let target = `/r/isometric/p/${projectId}/quantification`;
    if (resolved.entryId) {
      target = `/r/isometric/p/${projectId}/monitoring/${encodeURIComponent(resolved.entryId)}`;
    }
    if (resolved.statementId) {
      target = `/r/isometric/p/${projectId}/statements/${encodeURIComponent(resolved.statementId)}`;
    }
    const qs = searchParams?.toString();
    if (qs) target += `?${qs}`;
    router.replace(target);
  }, [resolved, router, searchParams, pathname]);

  return null;
}

export default function LegacyRedirect({
  params,
}: {
  params: Promise<{ projectId: string; entryId?: string; statementId?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <RedirectInner params={params} />
    </Suspense>
  );
}
