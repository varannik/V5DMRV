/**
 * Migration: Add Isometric-shaped columns to `projects`
 *
 * Mirrors the fields the Isometric Certify "Create new project" wizard
 * captures (pathway → protocol → modules → country) and adds bookkeeping
 * columns used by the deep-link + auto-link handshake (because Isometric's
 * public API does not yet expose project create today — see
 * Backend/docs/isometric-endpoint-matrix.md).
 *
 *   certify_link_status ∈ unlinked | pending_link | linked | manually_linked
 *   selected_modules    jsonb  — [{ key, name, version, group, required }]
 *   certify_pending_payload jsonb — last clipboard payload + deep link, kept
 *                                   so the post-create handoff modal can
 *                                   still be reopened from the project card.
 */

import { query } from '../../config/dbConnection.js';

export const createProjectCertifyColumns = async () => {
  console.log('🪪 Adding Isometric-shaped columns to projects table...');

  await query(`
    ALTER TABLE projects
      ADD COLUMN IF NOT EXISTS pathway                 TEXT,
      ADD COLUMN IF NOT EXISTS protocol_slug           TEXT,
      ADD COLUMN IF NOT EXISTS protocol_version        TEXT,
      ADD COLUMN IF NOT EXISTS protocol_name           TEXT,
      ADD COLUMN IF NOT EXISTS country_code            TEXT,
      ADD COLUMN IF NOT EXISTS selected_modules        JSONB DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS certify_link_status     TEXT DEFAULT 'unlinked',
      ADD COLUMN IF NOT EXISTS certify_pending_payload JSONB,
      ADD COLUMN IF NOT EXISTS certify_link_attempts_at TIMESTAMPTZ;
  `);

  // Partial index: only the rows we actively poll. Keeps the index tiny even
  // when most projects are linked or local-only.
  try {
    await query(`
      CREATE INDEX IF NOT EXISTS projects_certify_link_status_idx
        ON projects(certify_link_status)
        WHERE certify_link_status = 'pending_link';
    `);
  } catch (e) {
    console.warn(`  ⚠️ Could not create projects_certify_link_status_idx: ${e.message}`);
  }

  console.log('  ✅ projects table augmented with Certify-link columns');
};

export default createProjectCertifyColumns;
