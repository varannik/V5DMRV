"use client";

import { getRegistryManifest } from "./registry/manifests";
import type { RegistryId, RegistryManifest } from "./registry/types";
import { useRegistryOptional } from "./registry/RegistryContext";

export type { RegistryManifest };

/**
 * Manifest for the active registry (from RegistryProvider) or an explicit id.
 */
export function useRegistryManifest(registryId?: RegistryId): RegistryManifest {
  const ctx = useRegistryOptional();
  const id = registryId ?? ctx?.registry ?? "isometric";
  return getRegistryManifest(id);
}
