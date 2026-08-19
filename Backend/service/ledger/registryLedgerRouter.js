import isometricLedgerAdapter from './isometricLedgerAdapter.js';

const adapters = {
  isometric: isometricLedgerAdapter,
  // Puro / Verra ledger adapters slot in here when Registry Connect / CORC ships.
};

export function getLedgerAdapter(registry) {
  return adapters[registry] || null;
}

export function listLedgerRegistries() {
  return Object.keys(adapters);
}

export default { getLedgerAdapter, listLedgerRegistries };
