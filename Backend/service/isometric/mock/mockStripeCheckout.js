import { buildStripeRedirectUrls } from '../../ledger/ledgerContext.js';

/**
 * Mock Isometric Stripe checkout — returns a MinRV-hosted page instead of an
 * external URL (real Registry returns a Stripe-hosted session URL).
 */
export function buildMockStripeCheckoutUrl(body, sessionId) {
  const { success_url: successUrl, cancel_url: cancelUrl } = buildStripeRedirectUrls();
  const base = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const params = new URLSearchParams({
    tab: 'mock-checkout',
    registry: 'isometric',
    session: sessionId,
    kg: String(body.quantity_kg),
    frequency: body.frequency,
    success_url: successUrl,
    cancel_url: cancelUrl,
  });
  return `${base}/ledger?${params.toString()}`;
}
