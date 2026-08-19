/**
 * DataSentinel Mode B client-credentials auth with in-memory token cache.
 * @see dq-microservice-migration/04-integration/AUTH.md
 */

import axios from 'axios';
import logger from '../../logger.js';
import { getDatasentinelConfig } from './datasentinelConfig.js';

/** @type {{ token: string, expiresAt: number } | null} */
let cached = null;

/** Refresh 60s before expiry when JWT exp is known; else cache 50 minutes. */
const DEFAULT_TTL_MS = 50 * 60 * 1000;
const SKEW_MS = 60 * 1000;

function decodeJwtExpMs(token) {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!json.exp) return null;
    return Number(json.exp) * 1000;
  } catch {
    return null;
  }
}

export function clearDatasentinelTokenCache() {
  cached = null;
}

/**
 * @returns {Promise<string>} Bearer access token
 */
export async function getClientAccessToken() {
  const cfg = getDatasentinelConfig();
  if (!cfg.configured) {
    throw new Error(
      'DataSentinel is not configured (DATASENTINEL_API_URL / CLIENT_ID / CLIENT_SECRET)',
    );
  }

  const now = Date.now();
  if (cached?.token && cached.expiresAt > now + SKEW_MS) {
    return cached.token;
  }

  const url = `${cfg.apiUrl}/api/v1/auth/client-token`;
  logger.info(`DataSentinel: requesting client token from ${cfg.apiUrl}`);

  const res = await axios.post(
    url,
    {
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
    },
    {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      timeout: 15000,
      validateStatus: () => true,
    },
  );

  if (res.status < 200 || res.status >= 300) {
    const detail =
      typeof res.data === 'object'
        ? res.data?.detail || res.data?.message || JSON.stringify(res.data)
        : String(res.data || res.statusText);
    throw new Error(`DataSentinel client-token failed (${res.status}): ${detail}`);
  }

  const accessToken = res.data?.access_token;
  if (!accessToken) {
    throw new Error('DataSentinel client-token response missing access_token');
  }

  const expMs = decodeJwtExpMs(accessToken);
  cached = {
    token: accessToken,
    expiresAt: expMs || now + DEFAULT_TTL_MS,
  };

  return accessToken;
}

export default {
  getClientAccessToken,
  clearDatasentinelTokenCache,
};
