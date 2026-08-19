/**
 * DataSentinel Platform API configuration (server-only).
 * UI must never receive client_secret — only talk to MinRV BFF.
 */

export function isDatasentinelEnabled() {
  const flag = String(process.env.DATASENTINEL_ENABLED || '').toLowerCase();
  if (flag === 'true' || flag === '1' || flag === 'yes') return true;
  return false;
}

export function getDatasentinelConfig() {
  const apiUrl = String(process.env.DATASENTINEL_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const clientId = String(process.env.DATASENTINEL_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.DATASENTINEL_CLIENT_SECRET || '').trim();
  const pollIntervalMs = Math.max(
    500,
    Number(process.env.DATASENTINEL_RUN_POLL_INTERVAL_MS) || 2000,
  );
  const pollMaxAttempts = Math.max(
    1,
    Number(process.env.DATASENTINEL_RUN_POLL_MAX_ATTEMPTS) || 90,
  );

  return {
    enabled: isDatasentinelEnabled(),
    apiUrl,
    clientId,
    clientSecret,
    pollIntervalMs,
    pollMaxAttempts,
    configured: Boolean(apiUrl && clientId && clientSecret),
  };
}

export default {
  isDatasentinelEnabled,
  getDatasentinelConfig,
};
