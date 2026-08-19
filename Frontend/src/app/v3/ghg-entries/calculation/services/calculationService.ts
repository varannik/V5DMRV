import { getIsometricRemovalCalculation } from "@/app/services/api/isometricAPI";
import type { CalculationGraphPayload } from "../types/calculation";

export async function fetchCalculationGraph(
  removalId: string,
): Promise<CalculationGraphPayload> {
  const res = await getIsometricRemovalCalculation(removalId);
  const data = (res?.data || res) as CalculationGraphPayload;
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
    throw new Error("Invalid calculation graph response");
  }
  return {
    nodes: data.nodes,
    edges: data.edges,
    meta: data.meta,
  };
}
