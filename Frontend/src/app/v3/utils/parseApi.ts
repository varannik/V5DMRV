export function parseApiNodes<T>(res: unknown): T[] {
  if (!res || typeof res !== "object") return [];
  const root = res as Record<string, unknown>;
  const data = root.data;
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const inner = data as Record<string, unknown>;
    if (Array.isArray(inner.nodes)) return inner.nodes as T[];
    if (Array.isArray(inner.results)) return inner.results as T[];
  }
  if (Array.isArray(root.nodes)) return root.nodes as T[];
  if (root.success && data && !Array.isArray(data)) {
    const payload = data as Record<string, unknown>;
    if (Array.isArray(payload.nodes)) return payload.nodes as T[];
  }
  return [];
}

export function parseApiRecord<T>(res: unknown): T | null {
  if (!res || typeof res !== "object") return null;
  const root = res as Record<string, unknown>;
  if (root.data && typeof root.data === "object" && !Array.isArray(root.data)) {
    return root.data as T;
  }
  return root as T;
}
