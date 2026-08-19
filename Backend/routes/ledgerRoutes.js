import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import creditRoleGuard from '../middleware/creditRoleGuard.js';
import {
  validateDelivery,
  validateTransfer,
  validateRetirement,
  validateStripeCheckout,
} from '../middleware/creditValidation.js';
import { resolveForLedger } from '../service/registryCredentials.js';
import {
  getConnectedRegistries,
  getLedgerSummary,
  getLedgerBalance,
  getLedgerBatches,
  getLedgerTransferees,
  getLedgerBeneficiaries,
  getLedgerTransfers,
  getLedgerTransfer,
  getLedgerTransferCreditBatches,
  getLedgerCreditBatch,
  getLedgerDeliveryCreditBatches,
  getLedgerRetirementCreditBatches,
  getLedgerDeliveries,
  getLedgerDelivery,
  getLedgerRetirements,
  getLedgerRetirement,
  getLedgerOrders,
  createLedgerDelivery,
  createLedgerTransfer,
  createLedgerRetirement,
  getLedgerStripeConfig,
  createLedgerStripeCheckout,
} from '../controllers/ledgerController.js';

const router = express.Router();

/** Apply shared registry credentials for live ledger; mock mode ignores tokens. */
router.use(async (req, _res, next) => {
  try {
    const tenantId = req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.body?.tenantId;
    const environment = req.query?.environment || req.body?.environment || 'sandbox';
    const registry = req.params?.registry || req.query?.registry || 'isometric';
    if (tenantId) {
      await resolveForLedger(registry, tenantId, environment);
    }
  } catch {
    /* non-fatal */
  }
  next();
});

router.get('/connected', authMiddleware, getConnectedRegistries);
router.get('/summary', authMiddleware, getLedgerSummary);

router.get('/:registry/balance', authMiddleware, getLedgerBalance);
router.get('/:registry/batches', authMiddleware, getLedgerBatches);
router.get('/:registry/orders', authMiddleware, getLedgerOrders);
router.get('/:registry/transferees', authMiddleware, getLedgerTransferees);
router.get('/:registry/beneficiaries', authMiddleware, getLedgerBeneficiaries);
router.get('/:registry/transfers', authMiddleware, getLedgerTransfers);
router.get('/:registry/transfers/:transferId', authMiddleware, getLedgerTransfer);
router.get('/:registry/transfers/:transferId/credit-batches', authMiddleware, getLedgerTransferCreditBatches);
router.get('/:registry/credit-batches/:batchId', authMiddleware, getLedgerCreditBatch);
router.get('/:registry/deliveries', authMiddleware, getLedgerDeliveries);
router.get('/:registry/deliveries/:deliveryId', authMiddleware, getLedgerDelivery);
router.get('/:registry/deliveries/:deliveryId/credit-batches', authMiddleware, getLedgerDeliveryCreditBatches);
router.get('/:registry/retirements', authMiddleware, getLedgerRetirements);
router.get('/:registry/retirements/:retirementId', authMiddleware, getLedgerRetirement);
router.get('/:registry/retirements/:retirementId/credit-batches', authMiddleware, getLedgerRetirementCreditBatches);

router.post('/:registry/deliveries', authMiddleware, creditRoleGuard, validateDelivery, createLedgerDelivery);
router.post('/:registry/transfers', authMiddleware, creditRoleGuard, validateTransfer, createLedgerTransfer);
router.post('/:registry/retirements', authMiddleware, creditRoleGuard, validateRetirement, createLedgerRetirement);

router.get('/:registry/stripe/config', authMiddleware, getLedgerStripeConfig);
router.post('/:registry/stripe/checkout', authMiddleware, creditRoleGuard, validateStripeCheckout, createLedgerStripeCheckout);

export default router;
