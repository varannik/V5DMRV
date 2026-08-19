/**
 * Buyer Portfolio Controller
 *
 * Serves the `/portfolio/:token` buyer-facing page.  Public GET endpoint
 * returns the portfolio payload without requiring authentication; authed
 * POST / DELETE endpoints let a project developer create or revoke share
 * links.
 */

import crypto from 'crypto';
import { query } from '../config/dbConnection.js';
import { respondSuccess, respondError } from '../utils/apiResponse.js';
import logger from '../logger.js';

const TOKEN_BYTES = 24;

const generateToken = () => crypto.randomBytes(TOKEN_BYTES).toString('hex');

/**
 * GET /api/public/portfolio/:token
 * No auth — resolves a share token to its portfolio payload.
 */
export const getPublicPortfolio = async (req, res) => {
  try {
    const { token } = req.params;
    if (!token) {
      return respondError(res, 'token required', { status: 400, code: 'missing_token' });
    }

    const r = await query(
      `SELECT data, expires_at, revoked_at, updated_at
       FROM buyer_portfolios
       WHERE token = $1
       LIMIT 1`,
      [token]
    );
    const row = r.rows[0];
    if (!row) {
      return respondError(res, 'portfolio not found', { status: 404, code: 'not_found' });
    }
    if (row.revoked_at) {
      return respondError(res, 'portfolio link revoked', { status: 410, code: 'revoked' });
    }
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      return respondError(res, 'portfolio link expired', { status: 410, code: 'expired' });
    }

    return respondSuccess(res, row.data, {
      meta: { updatedAt: row.updated_at, expiresAt: row.expires_at },
    });
  } catch (err) {
    logger.error(`getPublicPortfolio: ${err.message}`);
    return respondError(res, err);
  }
};

/**
 * POST /api/portfolio
 * Authed — creates or upserts a shareable buyer portfolio link.
 * Body: { token?, data, projectId?, expiresAt? }
 */
export const upsertPortfolio = async (req, res) => {
  try {
    const { data, projectId, expiresAt } = req.body || {};
    let { token } = req.body || {};
    if (!data || typeof data !== 'object') {
      return respondError(res, 'data payload required', { status: 400, code: 'missing_data' });
    }
    if (!token) token = generateToken();

    const tenantId = req.user?.tenantId || req.user?.tenant_id || req.headers['x-tenant-id'] || null;
    const userSub = req.user?.sub || req.user?.email || null;

    await query(
      `INSERT INTO buyer_portfolios (token, tenant_id, project_id, data, created_by, expires_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (token)
       DO UPDATE SET data = EXCLUDED.data,
                     project_id = EXCLUDED.project_id,
                     expires_at = EXCLUDED.expires_at,
                     updated_at = NOW()`,
      [token, tenantId, projectId || null, JSON.stringify(data), userSub, expiresAt || null]
    );

    return respondSuccess(res, { token }, { status: 201 });
  } catch (err) {
    logger.error(`upsertPortfolio: ${err.message}`);
    return respondError(res, err);
  }
};

/**
 * DELETE /api/portfolio/:token
 * Authed — revokes a share link (soft delete).
 */
export const revokePortfolio = async (req, res) => {
  try {
    const { token } = req.params;
    await query(
      `UPDATE buyer_portfolios SET revoked_at = NOW(), updated_at = NOW() WHERE token = $1`,
      [token]
    );
    return respondSuccess(res, { token, revoked: true });
  } catch (err) {
    logger.error(`revokePortfolio: ${err.message}`);
    return respondError(res, err);
  }
};

export default { getPublicPortfolio, upsertPortfolio, revokePortfolio };
