/**
 * Parse a CSV that fills inputs across ALL components on a GHG entry.
 *
 * Required columns (case-insensitive):
 *   component_id | component | cmp_id   → Certify component id (cmp_…)
 *   input_key | parameter | key         → blueprint input key
 *   value | magnitude                   → number
 * Optional:
 *   unit
 *   blueprint_key (ignored if component_id present; used only for template readability)
 */

export interface EntryComponentInputCsvRow {
  componentId: string;
  inputKey: string;
  value: number;
  unit: string;
  blueprintKey?: string;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, "_");
}

export function parseEntryComponentsInputsCsv(text: string): EntryComponentInputCsvRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one data row");
  }

  const headers = splitCsvLine(lines[0]).map(normalizeHeader);
  const componentIdx = headers.findIndex((h) =>
    ["component_id", "component", "cmp_id", "componentid"].includes(h),
  );
  const keyIdx = headers.findIndex((h) =>
    ["input_key", "parameter", "key", "inputkey", "blueprint_input"].includes(h),
  );
  const valueIdx = headers.findIndex((h) =>
    ["value", "magnitude", "amount", "qty", "quantity"].includes(h),
  );
  const unitIdx = headers.findIndex((h) => ["unit", "units", "uom"].includes(h));
  const blueprintIdx = headers.findIndex((h) =>
    ["blueprint_key", "blueprint", "component_blueprint_key"].includes(h),
  );

  if (componentIdx < 0 || keyIdx < 0 || valueIdx < 0) {
    throw new Error(
      "CSV must include columns: component_id, input_key, value. Optional: unit, blueprint_key",
    );
  }

  const rows: EntryComponentInputCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const componentId = String(cells[componentIdx] || "").trim();
    const inputKey = String(cells[keyIdx] || "").trim();
    const rawValue = String(cells[valueIdx] || "").trim();
    const unit = unitIdx >= 0 ? String(cells[unitIdx] || "").trim() : "";
    const blueprintKey =
      blueprintIdx >= 0 ? String(cells[blueprintIdx] || "").trim() : undefined;

    // Allow template rows with empty value
    if (!componentId || !inputKey) continue;
    if (rawValue === "") continue;

    const value = Number(rawValue);
    if (!Number.isFinite(value)) {
      throw new Error(
        `Row ${i + 1}: invalid value "${rawValue}" for ${componentId}/${inputKey}`,
      );
    }
    rows.push({ componentId, inputKey, value, unit, blueprintKey });
  }

  if (rows.length === 0) {
    throw new Error("CSV contained no rows with values to import");
  }

  return rows;
}

export function groupRowsByComponent(
  rows: EntryComponentInputCsvRow[],
): Map<string, EntryComponentInputCsvRow[]> {
  const map = new Map<string, EntryComponentInputCsvRow[]>();
  for (const row of rows) {
    const list = map.get(row.componentId) || [];
    list.push(row);
    map.set(row.componentId, list);
  }
  return map;
}

/** Build a fillable template from current GHG entry components. */
export function buildComponentsInputsTemplateCsv(
  components: Array<{
    id: string;
    displayName?: string;
    blueprintKey?: string;
    inputs?: Array<{ inputKey: string; displayName?: string; currentValue?: { unit?: string } | null }>;
  }>,
): string {
  const header = "component_id,blueprint_key,component_name,input_key,value,unit";
  const lines = [header];
  for (const c of components) {
    const inputs = c.inputs?.length
      ? c.inputs
      : [{ inputKey: "", displayName: "", currentValue: null }];
    for (const inp of inputs) {
      if (!inp.inputKey) continue;
      const name = (c.displayName || "").replace(/,/g, " ");
      const unit = inp.currentValue?.unit || "";
      lines.push(
        `${c.id},${c.blueprintKey || ""},${name},${inp.inputKey},,${unit}`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
