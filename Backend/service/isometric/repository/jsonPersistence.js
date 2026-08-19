import fs from 'fs';
import path from 'path';

let persistTimer = null;

/**
 * @typedef {object} IsometricStore
 * @property {number} seed
 * @property {string} scenario
 * @property {object} organisation
 * @property {object} supplier
 * @property {Map<string, object>} projects
 * @property {Map<string, object>} issuances
 * @property {Map<string, object>} creditBatches
 * @property {Map<string, object>} retirements
 * @property {Map<string, object>} deliveries
 * @property {Map<string, object>} transfers
 * @property {Map<string, object>} orders
 * @property {Map<string, object>} transferees
 * @property {Map<string, object>} beneficiaries
 * @property {Map<string, object>} removals
 * @property {Map<string, string[]>} retirementBatchLinks
 * @property {Map<string, string[]>} transferBatchLinks
 * @property {Map<string, string[]>} deliveryBatchLinks
 */

export function serializeStore(store) {
  return {
    seed: store.seed,
    scenario: store.scenario,
    organisation: store.organisation,
    supplier: store.supplier,
    projects: [...store.projects.entries()],
    issuances: [...store.issuances.entries()],
    creditBatches: [...store.creditBatches.entries()],
    retirements: [...store.retirements.entries()],
    deliveries: [...store.deliveries.entries()],
    transfers: [...store.transfers.entries()],
    orders: [...store.orders.entries()],
    transferees: [...store.transferees.entries()],
    beneficiaries: [...store.beneficiaries.entries()],
    removals: [...store.removals.entries()],
    retirementBatchLinks: [...store.retirementBatchLinks.entries()],
    transferBatchLinks: [...store.transferBatchLinks.entries()],
    deliveryBatchLinks: [...store.deliveryBatchLinks.entries()],
  };
}

export function deserializeStore(raw) {
  return {
    seed: raw.seed,
    scenario: raw.scenario,
    organisation: raw.organisation,
    supplier: raw.supplier,
    projects: new Map(raw.projects),
    issuances: new Map(raw.issuances),
    creditBatches: new Map(raw.creditBatches),
    retirements: new Map(raw.retirements),
    deliveries: new Map(raw.deliveries),
    transfers: new Map(raw.transfers),
    orders: new Map(raw.orders),
    transferees: new Map(raw.transferees),
    beneficiaries: new Map(raw.beneficiaries),
    removals: new Map(raw.removals),
    retirementBatchLinks: new Map(raw.retirementBatchLinks),
    transferBatchLinks: new Map(raw.transferBatchLinks),
    deliveryBatchLinks: new Map(raw.deliveryBatchLinks),
  };
}

export function loadPersistedStore(persistPath) {
  if (!persistPath || !fs.existsSync(persistPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(persistPath, 'utf8'));
    return deserializeStore(raw);
  } catch {
    return null;
  }
}

export function schedulePersist(store, persistPath, debounceMs = 500) {
  if (!persistPath || process.env.NODE_ENV === 'test') return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      const dir = path.dirname(persistPath);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(persistPath, JSON.stringify(serializeStore(store), null, 2));
    } catch {
      /* best-effort persistence */
    }
  }, debounceMs);
}
