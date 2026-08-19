/**
 * Isometric-shaped API errors for mock provider (matches isometricApiClient throw shape).
 */
export class IsometricApiError extends Error {
  constructor(status, message, body = null) {
    super(message);
    this.name = 'IsometricApiError';
    this.status = status;
    this.body = body ?? { error: { message } };
  }

  static notFound(message = 'Resource not found') {
    return new IsometricApiError(404, message, { error: { message } });
  }

  static validation(message = 'Validation error') {
    return new IsometricApiError(422, message, { error: { message } });
  }

  static forbidden(message = 'Forbidden') {
    return new IsometricApiError(403, message, { error: { message } });
  }
}

export function creditBatchNotFound(batchId) {
  return IsometricApiError.notFound(`Credit batch not found`);
}

export function insufficientCredits(requestedKg, availableKg) {
  return IsometricApiError.validation(
    `Insufficient credits: requested ${requestedKg} kg but only ${availableKg} kg available`,
  );
}

export function batchNotActive(batchId) {
  return IsometricApiError.validation(`Credit batch ${batchId} is not ACTIVE`);
}
