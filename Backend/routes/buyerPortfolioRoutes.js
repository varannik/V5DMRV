/**
 * Buyer Portfolio routes.
 *
 * Public:
 *   GET    /api/public/portfolio/:token
 * Authed:
 *   POST   /api/portfolio
 *   DELETE /api/portfolio/:token
 */

import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import {
  getPublicPortfolio,
  upsertPortfolio,
  revokePortfolio,
} from '../controllers/buyerPortfolioController.js';

const publicRouter = express.Router();
publicRouter.get('/:token', getPublicPortfolio);

const authedRouter = express.Router();
authedRouter.post('/', authMiddleware, upsertPortfolio);
authedRouter.delete('/:token', authMiddleware, revokePortfolio);

export { publicRouter as buyerPortfolioPublicRouter };
export default authedRouter;
