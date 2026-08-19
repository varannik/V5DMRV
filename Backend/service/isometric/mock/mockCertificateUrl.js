/**
 * MinRV-hosted certificate URL for mock Isometric transactions.
 * Production Registry returns real Isometric certificate URLs.
 */
export function buildMockCertificateUrl(type, id, registry = 'isometric') {
  const base = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const params = new URLSearchParams({
    tab: 'certificate',
    registry,
    type,
    id,
  });
  return `${base}/ledger?${params.toString()}`;
}
