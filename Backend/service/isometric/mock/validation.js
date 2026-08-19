import {
  batchNotActive,
  creditBatchNotFound,
  insufficientCredits,
  IsometricApiError,
} from '../contract/errors.js';

const RETIREMENT_PURPOSES = new Set([
  'corporate_targets',
  'product_and_services',
  'events',
  'business_operations',
  'other',
]);

export function assertMockAuth(options = {}) {
  const token = options.accessToken;
  if (token !== undefined && token !== null && token !== '' && String(token).length < 1) {
    throw IsometricApiError.forbidden('Invalid access token');
  }
}

export function validateRetirementPayload(body, repository) {
  if (!body?.beneficiary_organisation_id) {
    throw IsometricApiError.validation('beneficiary_organisation_id is required');
  }
  if (!Array.isArray(body.retirement_purposes) || body.retirement_purposes.length === 0) {
    throw IsometricApiError.validation('retirement_purposes is required');
  }
  for (const p of body.retirement_purposes) {
    if (!RETIREMENT_PURPOSES.has(p)) {
      throw IsometricApiError.validation(`Invalid retirement purpose: ${p}`);
    }
  }
  validateBatchQuantities(body.credit_batch_quantities, repository, 'ACTIVE');
}

export function validateTransferPayload(body, repository) {
  if (!body?.to_organisation_id) {
    throw IsometricApiError.validation('to_organisation_id is required');
  }
  validateBatchQuantities(body.credit_batch_quantities, repository, 'ACTIVE');
}

export function validateDeliveryPayload(body, repository) {
  if (!body?.order_id || !/^ord_/.test(body.order_id)) {
    throw IsometricApiError.validation('order_id must match ord_* pattern');
  }
  const order = repository.orders.get(body.order_id);
  if (!order) {
    throw IsometricApiError.notFound('Order not found');
  }
  validateBatchQuantities(body.credit_batch_quantities, repository, 'ACTIVE');
}

export function validateStripeCheckoutPayload(body) {
  const kg = body?.quantity_kg;
  if (!Number.isInteger(kg) || kg < 1) {
    throw IsometricApiError.validation('quantity_kg must be a positive integer');
  }
  if (!['one_time', 'monthly', 'yearly'].includes(body?.frequency)) {
    throw IsometricApiError.validation('frequency must be one_time, monthly, or yearly');
  }
  if (body?.isometric_terms_and_conditions_accepted !== true) {
    throw IsometricApiError.validation('isometric_terms_and_conditions_accepted must be true');
  }
  if (body?.supplier_terms_and_conditions_accepted !== true) {
    throw IsometricApiError.validation('supplier_terms_and_conditions_accepted must be true');
  }
}

function validateBatchQuantities(quantities, repository, requiredStatus = 'ACTIVE') {
  if (!Array.isArray(quantities) || quantities.length === 0) {
    throw IsometricApiError.validation('credit_batch_quantities is required');
  }
  for (const item of quantities) {
    if (!item?.credit_batch_id || !/^ctb_/.test(item.credit_batch_id)) {
      throw IsometricApiError.validation('credit_batch_id must match ctb_* pattern');
    }
    const kg = item.credit_quantity_kg;
    if (!Number.isInteger(kg) || kg < 1) {
      throw IsometricApiError.validation('credit_quantity_kg must be a positive integer');
    }
    const batch = repository.creditBatches.get(item.credit_batch_id);
    if (!batch) {
      throw creditBatchNotFound(item.credit_batch_id);
    }
    if (batch.status !== requiredStatus) {
      throw batchNotActive(item.credit_batch_id);
    }
    if (kg > batch.size.credit_kgs) {
      throw insufficientCredits(kg, batch.size.credit_kgs);
    }
  }
}

export function assertEntityExists(entity, message = 'Resource not found') {
  if (!entity) throw IsometricApiError.notFound(message);
  return entity;
}
