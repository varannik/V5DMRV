/**
 * Unwrap `{ registry, data: T }` ledger adapter responses from apiClient `data`.
 * Falls back to the payload when already flat.
 */
export function unwrapLedgerEnvelope<T>(payload: unknown): T | null {
  if (payload == null || typeof payload !== "object") return null;

  const root = payload as { registry?: string; data?: T };
  if (root.registry != null && root.data !== undefined) {
    return root.data;
  }

  return payload as T;
}
