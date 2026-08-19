import type { RegistryAdapter, RegistryId } from "../types";
import { isometricAdapter } from "./isometric";
import { puroAdapter } from "./puro";
import { verraAdapter } from "./stubs";

const ADAPTERS: Record<RegistryId, RegistryAdapter> = {
  isometric: isometricAdapter,
  puro: puroAdapter,
  verra: verraAdapter,
};

export function getRegistryAdapter(registryId: RegistryId): RegistryAdapter {
  return ADAPTERS[registryId] ?? isometricAdapter;
}
