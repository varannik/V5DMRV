import type { ActivityType } from "../utils/normalizeActivity";

const LEGACY_MOCK_HOST = "mock.isometric.com";

const PATH_TYPE_MAP: Record<string, ActivityType> = {
  deliveries: "delivery",
  transfers: "transfer",
  retirements: "retirement",
};

/** Rewrite legacy mock.isometric.com certificate URLs to MinRV-hosted certificate tab. */
export function resolveCertificateHref(url: string, registry = "isometric"): string {
  try {
    const parsed = new URL(url, typeof window !== "undefined" ? window.location.origin : "http://localhost");
    if (parsed.hostname !== LEGACY_MOCK_HOST) {
      return url;
    }
    const segments = parsed.pathname.split("/").filter(Boolean);
    const type = PATH_TYPE_MAP[segments[0] || ""];
    const id = segments[1];
    if (!type || !id) return url;
    const params = new URLSearchParams({
      tab: "certificate",
      registry,
      type,
      id,
    });
    return `/ledger?${params.toString()}`;
  } catch {
    return url;
  }
}

export function isInternalCertificateHref(href: string): boolean {
  return href.startsWith("/ledger?");
}
