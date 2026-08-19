/**
 * Unified API response envelope for MinRV.
 *
 * Every controller should call `respondSuccess(res, data, …)` or
 * `respondError(res, err, …)` so that callers can rely on a stable
 * `{ success, data, error }` shape.
 *
 * The helper is opt-in: legacy controllers that return their own shape keep
 * working. New code should default to these helpers.
 */

/**
 * Send a successful response.
 * @param {import('express').Response} res
 * @param {*} data            Payload to return under `data`.
 * @param {Object} [opts]
 * @param {number} [opts.status=200]
 * @param {string} [opts.message]
 * @param {Object} [opts.meta] Optional pagination / lifecycle metadata.
 */
export const respondSuccess = (res, data = null, opts = {}) => {
  const { status = 200, message, meta } = opts;
  const body = { success: true, data };
  if (message) body.message = message;
  if (meta) body.meta = meta;
  return res.status(status).json(body);
};

/**
 * Send an error response.
 * @param {import('express').Response} res
 * @param {Error|string|{message: string, code?: string}} err
 * @param {Object} [opts]
 * @param {number} [opts.status=500]
 * @param {string} [opts.code]    Optional machine-readable error code.
 */
export const respondError = (res, err, opts = {}) => {
  const { status = 500, code } = opts;
  const message =
    typeof err === 'string'
      ? err
      : err?.message || 'Unexpected error';
  const body = {
    success: false,
    error: {
      message,
      ...(code ? { code } : {}),
      ...(err?.code && !code ? { code: err.code } : {}),
    },
  };
  return res.status(status).json(body);
};

/**
 * Convenience wrapper for `201 Created` responses.
 */
export const respondCreated = (res, data, opts = {}) =>
  respondSuccess(res, data, { ...opts, status: 201 });

/**
 * Convenience wrapper for `204 No Content`.
 */
export const respondNoContent = (res) => res.status(204).end();

export default {
  respondSuccess,
  respondError,
  respondCreated,
  respondNoContent,
};
