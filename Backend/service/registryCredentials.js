/**
 * Shared registry credentials resolver.
 *
 * Both Registry Submission (Certify / dMRV) and Registry Ledger resolve the same
 * tenant credential store through this module — they must not import each other's
 * orchestration services.
 *
 * @see docs/registry-submission-vs-ledger.md
 */

import { query } from '../config/dbConnection.js';
import isometricClient from './isometricApiClient.js';
import puroApiClient from './puroApiClient.js';
import logger from '../logger.js';

const ISOMETRIC_BASE = {
  sandbox: 'https://api.sandbox.isometric.com',
  production: 'https://api.isometric.com',
};

/**
 * @param {string} tenantId
 * @param {'sandbox'|'production'} [environment]
 */
export async function getIsometricCredentials(tenantId, environment = 'sandbox') {
  if (!tenantId) return null;
  const result = await query(
    `SELECT * FROM isometric_credentials
     WHERE tenant_id = $1 AND environment = $2 AND is_active = true`,
    [tenantId, environment],
  );
  return result.rows[0] || null;
}

/**
 * Apply Isometric tokens to the shared HTTP client (submission + live ledger).
 */
export async function resolveForSubmission(registry, tenantId, environment = 'sandbox') {
  if (registry === 'isometric' || registry == null) {
    return resolveIsometricOntoClient(tenantId, environment);
  }
  if (registry === 'puro') {
    return resolvePuroOntoClient(tenantId);
  }
  return null;
}

/**
 * Ledger credential resolution — same store as submission; applies to isometricClient
 * when ledger mode is live so RealIsometricProvider can call the Registry API.
 */
export async function resolveForLedger(registry, tenantId, environment = 'sandbox') {
  if (registry === 'isometric' || registry == null) {
    return resolveIsometricOntoClient(tenantId, environment);
  }
  if (registry === 'puro') {
    return resolvePuroOntoClient(tenantId);
  }
  return null;
}

async function resolveIsometricOntoClient(tenantId, environment) {
  if (!tenantId) return null;
  try {
    const creds = await getIsometricCredentials(tenantId, environment || 'sandbox');
    if (creds?.access_token && creds?.client_secret) {
      const env = environment || 'sandbox';
      isometricClient.applyCredentials({
        accessToken: creds.access_token,
        clientSecret: creds.client_secret,
        baseUrl: ISOMETRIC_BASE[env] || ISOMETRIC_BASE.sandbox,
      });
      logger.info(`registryCredentials: applied Isometric DB creds for tenant ${tenantId} (${env})`);
      return creds;
    }
  } catch (err) {
    logger.warn(
      `registryCredentials: Isometric resolve failed for ${tenantId}: ${err.message} — using env`,
    );
  }
  return null;
}

async function resolvePuroOntoClient(tenantId) {
  if (!tenantId) return null;
  try {
    const { rows } = await query(
      `SELECT * FROM puro_credentials WHERE tenant_id = $1 AND is_active = true LIMIT 1`,
      [tenantId],
    );
    const row = rows[0];
    if (row?.access_token || row?.partner_client_secret) {
      puroApiClient.applyCredentials({
        partnerClientSecret: row.partner_client_secret || '',
        accessToken: row.access_token || '',
      });
      return row;
    }
  } catch (err) {
    logger.warn(`registryCredentials: Puro resolve failed for ${tenantId}: ${err.message}`);
  }
  return null;
}

/**
 * Whether Isometric submission credentials exist (DB or env fallback).
 */
export async function hasIsometricSubmissionCredentials(tenantId, environment = 'sandbox') {
  const creds = await getIsometricCredentials(tenantId, environment);
  if (creds?.access_token && creds?.client_secret) return true;
  return Boolean(process.env.ISOMETRIC_ACCESS_TOKEN && process.env.ISOMETRIC_CLIENT_SECRET);
}

export default {
  getIsometricCredentials,
  resolveForSubmission,
  resolveForLedger,
  hasIsometricSubmissionCredentials,
};
