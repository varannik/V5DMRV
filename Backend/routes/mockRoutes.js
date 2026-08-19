import { Router } from 'express';
import { isometricProvider } from '../service/isometric/isometricProviderRegistry.js';

const router = Router();

/**
 * GET /api/mock/health — dev/QA mock provider diagnostics.
 */
router.get('/health', (req, res) => {
  const enabled = process.env.NODE_ENV !== 'production' || process.env.ENABLE_MOCK_HEALTH === 'true';
  if (!enabled) {
    return res.status(404).json({ success: false, message: 'Not found' });
  }

  if (!isometricProvider.isMock || typeof isometricProvider.getHealthStats !== 'function') {
    return res.json({
      provider: 'real',
      message: 'Real Isometric provider is active',
    });
  }

  res.json(isometricProvider.getHealthStats());
});

export default router;
