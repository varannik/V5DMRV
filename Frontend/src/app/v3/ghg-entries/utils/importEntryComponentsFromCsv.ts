/**
 * Bulk-import component inputs for an entire GHG entry from CSV.
 * Creates datapoints per row, then PATCHes each component once all its
 * blueprint inputs have datapoints (Certify full-set overwrite rule).
 */

import {
  createIsometricDatapoint,
  getIsometricComponent,
  getIsometricComponentBlueprint,
  updateIsometricComponent,
} from "@/app/services/api/isometricAPI";
import { parseApiRecord } from "../../utils/parseApi";
import type { RemovalComponent } from "../types";
import { humanizeBlueprintKey, readInputs } from "./componentTree";
import {
  groupRowsByComponent,
  type EntryComponentInputCsvRow,
} from "./parseComponentInputsCsv";
import { getRegistryAdapter } from "@/app/shell/registry/adapters";

function genRefId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function resolveRequiredInputs(
  component: RemovalComponent,
): Promise<
  Array<{ inputKey: string; displayName: string; unit?: string | null }>
> {
  if (component.inputs?.length) {
    return component.inputs.map((i) => ({
      inputKey: i.inputKey,
      displayName: i.displayName || humanizeBlueprintKey(i.inputKey),
      unit: i.currentValue?.unit || null,
    }));
  }

  let bpKey = component.blueprintKey;
  if (!bpKey) {
    const res = await getIsometricComponent(component.id);
    const raw = parseApiRecord<Record<string, unknown>>(res) || {};
    bpKey = String(raw.component_blueprint_key || raw.blueprint_key || "");
  }
  if (!bpKey) return [];

  const bpRes = await getIsometricComponentBlueprint(bpKey);
  const bp = parseApiRecord<Record<string, unknown>>(bpRes) || {};
  const bpInputs = Array.isArray(bp.inputs) ? (bp.inputs as Record<string, unknown>[]) : [];
  return bpInputs
    .map((inp) => ({
      inputKey: String(inp.input_key || inp.inputKey || ""),
      displayName: String(
        inp.display_name || inp.displayName || inp.input_key || "Input",
      ),
      unit:
        (inp.compatible_unit as string) ||
        (inp.compatibleUnit as string) ||
        null,
    }))
    .filter((i) => i.inputKey);
}

async function loadExistingDatapointMap(
  componentId: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const res = await getIsometricComponent(componentId);
    const raw = parseApiRecord<Record<string, unknown>>(res) || {};
    for (const inp of readInputs(raw)) {
      if (inp.inputKey && inp.datapointId) {
        map.set(inp.inputKey, inp.datapointId);
      }
    }
  } catch {
    // ignore — treat as empty
  }
  return map;
}

async function createDatapoint(opts: {
  projectId: string;
  componentLabel: string;
  inputKey: string;
  displayName: string;
  magnitude: number;
  unit: string;
  evidenceIds: string[];
}): Promise<string> {
  const adapter = getRegistryAdapter("isometric");
  const name = `${opts.componentLabel} — ${opts.displayName}`;
  if (adapter.createMeasuredValue) {
    const created = await adapter.createMeasuredValue({
      projectId: opts.projectId,
      displayName: name,
      description: `${opts.displayName} input for ${opts.componentLabel}`,
      magnitude: opts.magnitude,
      unit: opts.unit,
      evidenceIds: opts.evidenceIds,
      type: "REPORTED",
      quantityKind: opts.inputKey,
      supplierReferenceId: genRefId(`dp_${opts.inputKey}`),
    });
    return created.id;
  }
  const dpRes = await createIsometricDatapoint({
    project_id: opts.projectId,
    quantity: { magnitude: opts.magnitude, unit: opts.unit },
    display_name: name,
    description: `${opts.displayName} input for ${opts.componentLabel}`,
    type: "REPORTED",
    source_ids: opts.evidenceIds,
    supplier_reference_id: genRefId(`dp_${opts.inputKey}`),
  });
  const id =
    dpRes?.data?.id || dpRes?.id || parseApiRecord<{ id?: string }>(dpRes)?.id;
  if (!id) throw new Error(`No datapoint id returned for ${opts.inputKey}`);
  return String(id);
}

export interface EntryCsvImportResult {
  componentsTouched: number;
  componentsSynced: number;
  inputsCreated: number;
  skippedUnknownComponents: string[];
  unmatchedKeys: string[];
  incompleteComponents: Array<{ id: string; name: string; filled: number; required: number }>;
}

export async function importEntryComponentsFromCsv(opts: {
  projectId: string;
  components: RemovalComponent[];
  rows: EntryComponentInputCsvRow[];
  evidenceIds?: string[];
}): Promise<EntryCsvImportResult> {
  const byComponent = groupRowsByComponent(opts.rows);
  const componentById = new Map(opts.components.map((c) => [c.id, c]));
  const evidenceIds = opts.evidenceIds || [];

  const result: EntryCsvImportResult = {
    componentsTouched: 0,
    componentsSynced: 0,
    inputsCreated: 0,
    skippedUnknownComponents: [],
    unmatchedKeys: [],
    incompleteComponents: [],
  };

  for (const [componentId, rows] of byComponent) {
    const component = componentById.get(componentId);
    if (!component) {
      result.skippedUnknownComponents.push(componentId);
      continue;
    }
    if (!/^cmp_/i.test(componentId)) {
      result.skippedUnknownComponents.push(componentId);
      continue;
    }

    const required = await resolveRequiredInputs(component);
    const requiredKeys = required.map((r) => r.inputKey);
    const keyMap = new Map(requiredKeys.map((k) => [k.toLowerCase(), k]));

    const matched: Array<EntryComponentInputCsvRow & { inputKey: string }> = [];
    for (const row of rows) {
      const exact = requiredKeys.includes(row.inputKey)
        ? row.inputKey
        : keyMap.get(row.inputKey.toLowerCase());
      if (exact) {
        matched.push({ ...row, inputKey: exact });
      } else {
        result.unmatchedKeys.push(`${componentId}:${row.inputKey}`);
      }
    }
    if (matched.length === 0) continue;

    result.componentsTouched += 1;
    const existing = await loadExistingDatapointMap(componentId);
    const datapointByKey = new Map(existing);
    const label =
      component.displayName && !/^cmp_/i.test(component.displayName)
        ? component.displayName
        : humanizeBlueprintKey(component.blueprintKey || componentId);

    for (const row of matched) {
      const meta = required.find((r) => r.inputKey === row.inputKey);
      const unit = row.unit || meta?.unit || "kg";
      const displayName = meta?.displayName || humanizeBlueprintKey(row.inputKey);
      const datapointId = await createDatapoint({
        projectId: opts.projectId,
        componentLabel: label,
        inputKey: row.inputKey,
        displayName,
        magnitude: row.value,
        unit,
        evidenceIds,
      });
      datapointByKey.set(row.inputKey, datapointId);
      result.inputsCreated += 1;
    }

    const ready =
      requiredKeys.length > 0 &&
      requiredKeys.every((k) => Boolean(datapointByKey.get(k)));

    if (ready) {
      const payload = requiredKeys.map((input_key) => ({
        __typename: "CreateComponentScalarInput" as const,
        input_key,
        datapoint_id: datapointByKey.get(input_key) as string,
      }));
      await updateIsometricComponent(componentId, { inputs: payload });
      result.componentsSynced += 1;
    } else {
      result.incompleteComponents.push({
        id: componentId,
        name: label,
        filled: requiredKeys.filter((k) => datapointByKey.has(k)).length,
        required: requiredKeys.length,
      });
    }
  }

  return result;
}
