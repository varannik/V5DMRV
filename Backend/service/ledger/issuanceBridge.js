/**
 * Issuance Bridge — the **only** allowed cross-link between
 * Registry Submission (Certify / dMRV) and Registry Ledger.
 *
 * Submission never calls ledger adapters. Ledger never calls Certify orchestration.
 * This module defines the event shape when credits appear on a registry after
 * verification / issuance.
 *
 * @typedef {object} IssuanceBridgeEvent
 * @property {'isometric'|'puro'|'verra'} registry
 * @property {string} projectId              Local or registry project id (MinRV lifecycle key)
 * @property {string} [registryProjectId]    Registry project id (e.g. prj_…)
 * @property {string} issuanceId
 * @property {string[]} creditBatchIds
 * @property {string|null} [issuedAt]
 * @property {number|null} [tonnes]
 * @property {number|null} [vintageYear]
 */

/**
 * Normalize a poller discovery into the bridge event contract.
 * @param {Partial<IssuanceBridgeEvent> & { registry: string, projectId: string, issuanceId: string }} raw
 * @returns {IssuanceBridgeEvent}
 */
export function toIssuanceBridgeEvent(raw) {
  return {
    registry: raw.registry || 'isometric',
    projectId: String(raw.projectId),
    registryProjectId: raw.registryProjectId ? String(raw.registryProjectId) : undefined,
    issuanceId: String(raw.issuanceId),
    creditBatchIds: Array.isArray(raw.creditBatchIds)
      ? raw.creditBatchIds.map(String)
      : [],
    issuedAt: raw.issuedAt || null,
    tonnes: raw.tonnes != null ? Number(raw.tonnes) : null,
    vintageYear: raw.vintageYear != null ? Number(raw.vintageYear) : null,
  };
}

/**
 * When ISOMETRIC_LEDGER_MODE=mock and no live credits exist, the bridge still
 * mirrors issuances into DB tables for lifecycle UX, but ledger inventory stays mock.
 */
export function bridgeNotes() {
  return {
    role: 'issuanceBridge',
    owns: ['issuance mirror', 'credit batch mirror', 'lifecycle credits.issued'],
    mustNot: ['create deliveries', 'submit GHG statements', 'upload evidence'],
    ledgerMode: process.env.ISOMETRIC_LEDGER_MODE || 'mock',
  };
}

export default { toIssuanceBridgeEvent, bridgeNotes };
