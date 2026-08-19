/**
 * Isometric GET /removals does not accept or return project_id
 * (docs: only supplier_reference_id + pagination).
 * GET /ghg_statements also has no project_id query filter — statements
 * carry project_id on each node and must be filtered client-side.
 *
 * MinRV scopes GHG entries (removals) to a Certify project via:
 * 1. Local isometric_removals rows written on create
 * 2. GHG statements whose node.project_id matches (then removal_ids)
 * 3. Components filtered by project_id that reference a removal
 * 4. Removals whose removal_template_id belongs to that project's templates
 */

import { query } from '../config/dbConnection.js';
import isometricClient from './isometricApiClient.js';
import logger from '../logger.js';

const DEFAULT_TENANT = '00000000-0000-0000-0000-000000000000';

function asNodes(raw) {
  if (Array.isArray(raw?.nodes)) return raw.nodes;
  if (Array.isArray(raw?.data?.nodes)) return raw.data.nodes;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw)) return raw;
  return [];
}

function statementProjectId(statement) {
  if (!statement || typeof statement !== 'object') return '';
  const nested =
    statement.project && typeof statement.project === 'object'
      ? statement.project.id
      : null;
  return String(statement.project_id || nested || '').trim();
}

function safeTenantId(tenantId) {
  if (!tenantId || tenantId === 'default' || tenantId === 'null') return DEFAULT_TENANT;
  return tenantId;
}

async function listAllRemovals() {
  const nodes = [];
  let after = undefined;
  for (let page = 0; page < 20; page++) {
    const params = { first: 50 };
    if (after) params.after = after;
    const raw = await isometricClient.getRemovals(params);
    const batch = asNodes(raw);
    nodes.push(...batch);
    const pageInfo = raw?.page_info || raw?.data?.page_info;
    if (!pageInfo?.has_next_page || !pageInfo?.end_cursor) break;
    after = pageInfo.end_cursor;
  }
  return nodes;
}

/**
 * Paginate GHG statements and keep only those belonging to the project.
 * Isometric GET /ghg_statements ignores project_id query params.
 */
export async function listGhgStatementsForProject(isometricProjectId) {
  const nodes = [];
  let after = undefined;
  for (let page = 0; page < 20; page++) {
    const params = { first: 50 };
    if (after) params.after = after;
    const raw = await isometricClient.getGhgStatements(params);
    for (const s of asNodes(raw)) {
      if (statementProjectId(s) === String(isometricProjectId)) {
        nodes.push(s);
      }
    }
    const pageInfo = raw?.page_info || raw?.data?.page_info;
    if (!pageInfo?.has_next_page || !pageInfo?.end_cursor) break;
    after = pageInfo.end_cursor;
  }
  return nodes;
}

/**
 * @param {string} tenantId
 * @param {string} isometricProjectId
 * @returns {Promise<Set<string>>}
 */
export async function resolveRemovalIdsForProject(tenantId, isometricProjectId) {
  const ids = new Set();

  try {
    const { rows } = await query(
      `SELECT isometric_removal_id
       FROM isometric_removals
       WHERE isometric_project_id = $1
         AND ($2::uuid IS NULL OR tenant_id = $2 OR tenant_id IS NULL)`,
      [isometricProjectId, tenantId && tenantId !== 'default' ? tenantId : null],
    );
    for (const row of rows) {
      if (row.isometric_removal_id) ids.add(String(row.isometric_removal_id));
    }
  } catch (err) {
    logger.warn(`resolveRemovalIdsForProject DB: ${err.message}`);
  }

  // Also match without tenant filter if tenant UUID invalid / default
  if (ids.size === 0) {
    try {
      const { rows } = await query(
        `SELECT isometric_removal_id FROM isometric_removals WHERE isometric_project_id = $1`,
        [isometricProjectId],
      );
      for (const row of rows) {
        if (row.isometric_removal_id) ids.add(String(row.isometric_removal_id));
      }
    } catch {
      /* ignore */
    }
  }

  try {
    const stmts = await listGhgStatementsForProject(isometricProjectId);
    for (const s of stmts) {
      const list = [
        ...(Array.isArray(s.removal_ids) ? s.removal_ids : []),
        ...(Array.isArray(s.ghg_entry_ids) ? s.ghg_entry_ids : []),
      ];
      for (const id of list) {
        if (id) ids.add(String(id));
      }
    }
  } catch (err) {
    logger.warn(`resolveRemovalIdsForProject statements: ${err.message}`);
  }

  try {
    // Components DO support project_id query (unlike removals / statements lists)
    const comps = await isometricClient.getComponents({
      project_id: isometricProjectId,
      first: 50,
    });
    for (const c of asNodes(comps)) {
      const rid = c.removal_id || c.removal?.id;
      if (rid) ids.add(String(rid));
    }
  } catch (err) {
    logger.warn(`resolveRemovalIdsForProject components: ${err.message}`);
  }

  return ids;
}

/**
 * Template IDs belonging to this Certify project (used to scope historical removals
 * that Isometric does not tag with project_id).
 */
async function resolveTemplateIdsForProject(isometricProjectId) {
  const ids = new Set();
  try {
    let after = undefined;
    for (let page = 0; page < 10; page++) {
      const params = { first: 50 };
      if (after) params.after = after;
      const raw = await isometricClient.getRemovalTemplates(isometricProjectId, params);
      for (const t of asNodes(raw)) {
        if (t?.id) ids.add(String(t.id));
      }
      const pageInfo = raw?.page_info || raw?.data?.page_info;
      if (!pageInfo?.has_next_page || !pageInfo?.end_cursor) break;
      after = pageInfo.end_cursor;
    }
  } catch (err) {
    logger.warn(`resolveTemplateIdsForProject: ${err.message}`);
  }
  return ids;
}

/**
 * List removals scoped to a Certify project. Enrich with project_id for the client.
 *
 * Isometric GET /removals has no project_id filter and removals have no project_id
 * field. Scope via: local DB map, GHG statements (filtered by body project_id),
 * components, and removal templates.
 */
export async function listRemovalsForProject(tenantId, isometricProjectId) {
  const [allNodes, allowedIds, templateIds, projectStatements] = await Promise.all([
    listAllRemovals(),
    resolveRemovalIdsForProject(tenantId, isometricProjectId),
    resolveTemplateIdsForProject(isometricProjectId),
    listGhgStatementsForProject(isometricProjectId),
  ]);

  const statementProject = new Map();
  for (const s of projectStatements) {
    if (s.id) statementProject.set(String(s.id), isometricProjectId);
  }

  const filtered = allNodes.filter((n) => {
    const id = n?.id ? String(n.id) : '';
    if (id && allowedIds.has(id)) return true;

    const templateId = n?.removal_template_id || n?.removal_template?.id || null;
    if (templateId && templateIds.has(String(templateId))) return true;

    const ggs = n?.ghg_statement_id ? String(n.ghg_statement_id) : '';
    if (ggs && statementProject.has(ggs)) return true;
    return false;
  });

  const nodes = filtered.map((n) => ({
    ...n,
    project_id: isometricProjectId,
  }));

  logger.info(
    `listRemovalsForProject ${isometricProjectId}: ${nodes.length}/${allNodes.length} ` +
      `(db/stmt/comp ids=${allowedIds.size}, templates=${templateIds.size}, stmts=${projectStatements.length})`,
  );

  return {
    nodes,
    total_count: nodes.length,
    page_info: {
      has_previous_page: false,
      has_next_page: false,
      start_cursor: null,
      end_cursor: null,
    },
  };
}

/**
 * Persist Certify removal → project mapping so draft entries stay project-scoped.
 */
export async function trackRemovalForProject(
  tenantId,
  isometricProjectId,
  removal,
  { templateId, localProjectId } = {},
) {
  if (!isometricProjectId || !removal?.id) return;
  const tid = safeTenantId(tenantId);
  try {
    await query(
      `INSERT INTO isometric_removals
         (tenant_id, local_project_id, isometric_removal_id, isometric_project_id,
          removal_template_id, vintage_start, vintage_end, co2e_removed_kg,
          co2e_removed_with_uncertainty_kg, status, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
       ON CONFLICT DO NOTHING`,
      [
        tid,
        localProjectId || null,
        String(removal.id),
        String(isometricProjectId),
        templateId || removal.removal_template_id || null,
        removal.started_on || null,
        removal.completed_on || null,
        removal.co2e_net_removed_kg ?? null,
        removal.co2e_net_removed_without_discount_kg ?? null,
        removal.ghg_statement_id ? 'submitted' : 'draft',
        JSON.stringify(removal),
      ],
    );
  } catch (err) {
    // Table may lack unique constraint on isometric_removal_id — upsert manually
    try {
      const existing = await query(
        `SELECT id FROM isometric_removals WHERE isometric_removal_id = $1 LIMIT 1`,
        [String(removal.id)],
      );
      if (existing.rows[0]) {
        await query(
          `UPDATE isometric_removals
           SET isometric_project_id = $2, updated_at = NOW(), metadata = $3::jsonb
           WHERE isometric_removal_id = $1`,
          [String(removal.id), String(isometricProjectId), JSON.stringify(removal)],
        );
      } else {
        await query(
          `INSERT INTO isometric_removals
             (tenant_id, isometric_removal_id, isometric_project_id, removal_template_id,
              vintage_start, vintage_end, co2e_removed_kg, status, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
          [
            tid,
            String(removal.id),
            String(isometricProjectId),
            templateId || null,
            removal.started_on || null,
            removal.completed_on || null,
            removal.co2e_net_removed_kg ?? null,
            removal.ghg_statement_id ? 'submitted' : 'draft',
            JSON.stringify(removal),
          ],
        );
      }
    } catch (err2) {
      logger.warn(`trackRemovalForProject failed: ${err2.message}`);
    }
  }
}

export default {
  listRemovalsForProject,
  listGhgStatementsForProject,
  resolveRemovalIdsForProject,
  trackRemovalForProject,
};
