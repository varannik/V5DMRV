/**
 * Stakeholder demo projects use local DB state only — not real Certify project IDs.
 * Skip live Isometric API calls to avoid 422/404 noise when browsing demo projects.
 */

/** Isometric project_id min length is 20; seed IDs use this prefix. */
export const STAKEHOLDER_DEMO_ISOMETRIC_IDS = {
  success: 'prj_stakeholder_demo_success01',
  rework: 'prj_stakeholder_demo_rework01',
};

export function isStakeholderDemoIsometricProjectId(id) {
  if (!id || typeof id !== 'string') return false;
  return (
    id.startsWith('prj_stakeholder_demo_')
    || id.startsWith('prj_demo_')
  );
}

export function extractProjectIdFromCertifyPath(path) {
  const match = String(path).match(/\/projects\/([^/?]+)/);
  return match?.[1] ?? null;
}

export function resolveDemoProjectId(path, params = {}) {
  if (params.project_id && isStakeholderDemoIsometricProjectId(params.project_id)) {
    return params.project_id;
  }
  const fromPath = extractProjectIdFromCertifyPath(path);
  if (fromPath && isStakeholderDemoIsometricProjectId(fromPath)) {
    return fromPath;
  }
  return null;
}

export function emptyIsometricListResponse() {
  return {
    nodes: [],
    page_info: { has_next_page: false, end_cursor: null },
    total_count: 0,
  };
}
