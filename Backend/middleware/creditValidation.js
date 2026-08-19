import { body, validationResult } from 'express-validator';

const RETIREMENT_PURPOSES = new Set([
  'corporate_targets',
  'product_and_services',
  'events',
  'business_operations',
  'other',
]);

const CHECKOUT_FREQUENCIES = ['one_time', 'monthly', 'yearly'];

/** express-validator v7 `.equals(true)` rejects boolean true — use strict custom check. */
function requireAcceptedTerms(field) {
  return body(field)
    .custom((value) => value === true || value === 'true')
    .withMessage(`${field} must be accepted`);
}

const batchQuantityRules = [
  body('credit_batch_quantities').isArray({ min: 1 }),
  body('credit_batch_quantities.*.credit_batch_id').isString().notEmpty(),
  body('credit_batch_quantities.*.credit_quantity_kg').isInt({ min: 1 }),
];

function runValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ success: false, errors: errors.array() });
  }
  next();
}

function validateRegistryBatchIds(req, res, next) {
  const registry = req.params.registry || 'isometric';
  const batches = req.body.credit_batch_quantities || [];

  if (registry === 'isometric') {
    for (const item of batches) {
      if (!/^ctb_/.test(item.credit_batch_id || '')) {
        return res.status(422).json({
          success: false,
          message: 'credit_batch_id must match Isometric ctb_* pattern',
          errors: [{ type: 'field', path: 'credit_batch_quantities', msg: 'Invalid batch ID for isometric registry' }],
        });
      }
    }
  }

  next();
}

export const validateDelivery = [
  body('order_id').isString().matches(/^ord_/),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 256 }),
  ...batchQuantityRules,
  validateRegistryBatchIds,
  runValidation,
];

export const validateTransfer = [
  body('to_organisation_id').isString().notEmpty(),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 256 }),
  ...batchQuantityRules,
  validateRegistryBatchIds,
  runValidation,
];

export const validateRetirement = [
  body('beneficiary_organisation_id').isString().notEmpty(),
  body('retirement_purposes').isArray({ min: 1 }),
  body('retirement_purposes.*').custom((value) => RETIREMENT_PURPOSES.has(value)),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 256 }),
  ...batchQuantityRules,
  validateRegistryBatchIds,
  runValidation,
];

export const validateStripeCheckout = [
  body('quantity_kg').toInt().isInt({ min: 1 }),
  body('frequency').isIn(CHECKOUT_FREQUENCIES),
  requireAcceptedTerms('isometric_terms_and_conditions_accepted'),
  requireAcceptedTerms('supplier_terms_and_conditions_accepted'),
  runValidation,
];
