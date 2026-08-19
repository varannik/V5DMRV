import {
  getIsometricCredentials,
  resolveForLedger,
} from '../registryCredentials.js';

export const DEFAULT_TENANT_UUID = '00000000-0000-0000-0000-000000000000';

export function resolveTenantId(req, explicitTenantId = null) {
  const fromAuth = req.tenantId || req.user?.tenantId || req.user?.tenant_id;
  const candidate = explicitTenantId || fromAuth || req.body?.tenantId || req.params?.tenantId || req.query?.tenantId;
  if (candidate && candidate !== 'default' && candidate !== 'null' && candidate !== 'undefined') {
    return candidate;
  }
  return DEFAULT_TENANT_UUID;
}

export function resolveEnvironment(req) {
  return req.query?.environment || req.body?.environment || 'sandbox';
}

export async function ensureTenantCredentials(req) {
  const tenantId = resolveTenantId(req);
  const environment = resolveEnvironment(req);
  await resolveForLedger('isometric', tenantId, environment);
  return { tenantId, environment };
}

export async function getTenantCredentials(req) {
  const { tenantId, environment } = await ensureTenantCredentials(req);
  const creds = await getIsometricCredentials(tenantId, environment);
  return { tenantId, environment, creds };
}

export function buildStripeRedirectUrls() {
  const base = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  return {
    success_url: `${base}/ledger?tab=buy-success&registry=isometric`,
    cancel_url: `${base}/ledger?tab=buy-cancel&registry=isometric`,
  };
}

/** Strip MinRV-only query params before forwarding to registry Relay APIs. */
export function sanitizeRelayQuery(query = {}) {
  const out = {};
  if (query.first != null && query.first !== '') out.first = query.first;
  if (query.after != null && query.after !== '') out.after = query.after;
  if (query.last != null && query.last !== '') out.last = query.last;
  if (query.before != null && query.before !== '') out.before = query.before;
  return out;
}
