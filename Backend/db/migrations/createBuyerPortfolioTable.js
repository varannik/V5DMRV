/**
 * Migration: buyer_portfolios table.
 *
 * Stores data for public, token-keyed buyer-facing portfolio pages
 * (`/portfolio/:token` on the frontend).  This is the authoritative source
 * for shared portfolio links — anything stored only in the creator's
 * localStorage is NOT shareable and is therefore unsuitable for external
 * buyers.
 */

import { query } from '../../config/dbConnection.js';

export const createBuyerPortfolioTable = async () => {
  await query(`
    CREATE TABLE IF NOT EXISTS buyer_portfolios (
      token        TEXT PRIMARY KEY,
      tenant_id    TEXT,
      project_id   TEXT,
      data         JSONB NOT NULL,
      created_by   TEXT,
      created_at   TIMESTAMPTZ DEFAULT NOW(),
      updated_at   TIMESTAMPTZ DEFAULT NOW(),
      expires_at   TIMESTAMPTZ,
      revoked_at   TIMESTAMPTZ
    );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS idx_buyer_portfolios_tenant
      ON buyer_portfolios (tenant_id);
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS idx_buyer_portfolios_project
      ON buyer_portfolios (project_id);
  `);
};

export default { createBuyerPortfolioTable };
