import type { RegistryAdapter } from "../types";

export const verraAdapter: RegistryAdapter = {
  id: "verra",
  async listProjects() {
    return [];
  },
  async listEvidenceArtifacts() {
    return [];
  },
  async listMeasuredValues() {
    return [];
  },
  async createMeasuredValue() {
    throw new Error("Verra measured values are not available yet.");
  },
  async updateMeasuredValueEvidence() {
    throw new Error("Verra evidence linking is not available yet.");
  },
};
