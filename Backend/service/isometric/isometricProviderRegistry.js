/**
 * Composition root — Isometric **ledger / Registry API** provider only.
 *
 * Certify (project submission) uses isometricApiClient / isometricCertifyService directly.
 * Ledger mock vs live is controlled by ISOMETRIC_LEDGER_MODE=mock|live (default: mock).
 */

import { MockIsometricProvider } from './provider/mockIsometricProvider.js';
import { RealIsometricProvider } from './provider/realIsometricProvider.js';
import logger from '../../logger.js';

const mode = String(process.env.ISOMETRIC_LEDGER_MODE || 'mock').toLowerCase();

function createProvider() {
  if (mode === 'live' || mode === 'real') {
    logger.info('Isometric ledger provider: LIVE (RealIsometricProvider)');
    return new RealIsometricProvider();
  }
  logger.info(`Isometric ledger provider: MOCK (mode=${mode || 'mock'})`);
  return new MockIsometricProvider({
    seed: 42,
    scenario: 'C',
  });
}

export const isometricProvider = createProvider();
export const ISOMETRIC_LEDGER_MODE = isometricProvider.isMock ? 'mock' : 'live';

export default isometricProvider;
