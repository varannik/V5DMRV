import type {
  CalculationTreeNode,
  ComponentTreeGroup,
  RemovalComponent,
} from "../types";

/** Isometric opaque IDs like rvc_…, cmp_… — never show these as labels. */
export function isOpaqueIsometricId(value: string | null | undefined): boolean {
  if (!value) return true;
  const v = String(value).trim();
  if (!v) return true;
  return /^(rvc_|rca_|cmp_|rmv_|rst_|dp_|src_|prj_|tpl_)/i.test(v);
}

export function humanizeBlueprintKey(key: string): string {
  return key
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase())
    .replace(/\bCo2\b/gi, "CO₂")
    .replace(/\bCo2e\b/gi, "CO₂e");
}

function readCo2eKg(node: Record<string, unknown>): number | null {
  const candidates = [
    node.co2e_kg,
    node.co2eKg,
    (node.co2e as Record<string, unknown> | undefined)?.kg,
    node.co2e_mass_carbon_kg,
  ];
  for (const c of candidates) {
    if (c != null && !Number.isNaN(Number(c))) return Number(c);
  }
  return null;
}

export function readDisplayName(node: Record<string, unknown>): string {
  const candidates = [
    node.display_name,
    node.displayName,
    node.name,
    node.title,
  ];
  for (const c of candidates) {
    if (c != null && String(c).trim() && !isOpaqueIsometricId(String(c))) {
      return String(c).trim();
    }
  }
  const blueprint = readBlueprintKey(node);
  if (blueprint) return humanizeBlueprintKey(blueprint);
  return "Component";
}

export function readBlueprintKey(node: Record<string, unknown>): string {
  return String(
    node.blueprint_key ||
      node.component_blueprint_key ||
      node.blueprintKey ||
      (node.blueprint as Record<string, unknown> | undefined)?.key ||
      "",
  );
}

function readGroupKey(node: Record<string, unknown>): string {
  return String(
    node.component_group_key ||
      node.componentGroupKey ||
      node.group_key ||
      "miscellaneous",
  );
}

export function readInputs(node: Record<string, unknown>) {
  const raw = (node.inputs || node.component_inputs || []) as Record<string, unknown>[];
  if (!Array.isArray(raw)) return [];
  return raw.map((inp) => {
    const current =
      (inp.current_value as { magnitude?: number; unit?: string }) ||
      (inp.currentValue as { magnitude?: number; unit?: string }) ||
      (inp.value as { magnitude?: number; unit?: string }) ||
      (inp.quantity as { magnitude?: number; unit?: string }) ||
      null;
    const label = String(
      inp.display_name || inp.displayName || inp.input_key || inp.inputKey || "Input",
    );
    return {
      inputKey: String(inp.input_key || inp.inputKey || ""),
      displayName: isOpaqueIsometricId(label) ? humanizeBlueprintKey(label) : label,
      datapointId: (inp.datapoint_id || inp.datapointId || null) as string | null,
      currentValue:
        current?.magnitude != null
          ? { magnitude: Number(current.magnitude), unit: String(current.unit || "") }
          : null,
    };
  });
}

function inferScope(node: Record<string, unknown>, groupKey: string): "stored" | "emitted" {
  const scope = String(node.scope || "").toLowerCase();
  const blueprint = readBlueprintKey(node).toLowerCase();
  const group = groupKey.toLowerCase();
  if (
    scope.includes("stored") ||
    scope.includes("sequestration") ||
    group.includes("stored") ||
    group.includes("sequestration") ||
    blueprint.includes("stored") ||
    blueprint.includes("sequestration")
  ) {
    return "stored";
  }
  return "emitted";
}

function inferTags(node: Record<string, unknown>, missingInputs: boolean): string[] {
  const tags: string[] = [];
  const activity = String(node.activity_type || node.activityType || "").trim();
  const scope = String(node.scope || "").trim();
  if (activity && !isOpaqueIsometricId(activity)) tags.push(activity);
  else if (
    scope &&
    !isOpaqueIsometricId(scope) &&
    !["stored", "emitted"].includes(scope.toLowerCase())
  ) {
    tags.push(scope);
  } else {
    tags.push(
      inferScope(node, readGroupKey(node)) === "stored"
        ? "Sequestrations"
        : "Removal activities",
    );
  }
  tags.push(
    inferScope(node, readGroupKey(node)) === "stored" ? "GHG Entry" : "Removal activities",
  );
  if (missingInputs) tags.push("Missing inputs");
  return tags.filter((t) => !isOpaqueIsometricId(t));
}

export function normalizeAttributionNode(node: Record<string, unknown>): RemovalComponent | null {
  // Certify ComponentAttribution: id = rvc_… (attribution), component_id = cmp_… (component).
  // GET /components/{id} only accepts cmp_… — never use the attribution id.
  // Docs: https://docs.isometric.com/api-reference/certify/get-removal-components
  const nested =
    node.component && typeof node.component === "object"
      ? (node.component as Record<string, unknown>)
      : null;

  const candidates = [
    node.component_id,
    node.componentId,
    nested?.id,
  ]
    .map((v) => (v != null ? String(v) : ""))
    .filter(Boolean);

  const id =
    candidates.find((c) => /^cmp_/i.test(c)) ||
    candidates.find((c) => !/^rvc_/i.test(c)) ||
    "";

  if (!id || /^rvc_/i.test(id)) return null;

  const component = nested || node;
  const inputs = readInputs(nested || {});
  const missingInputs =
    inputs.length === 0 || inputs.some((inp) => !inp.currentValue && !inp.datapointId);
  const groupKey = readGroupKey({
    ...component,
    component_group_key:
      node.component_group_key ||
      node.componentGroupKey ||
      (component as Record<string, unknown>).component_group_key,
  });
  const scope = inferScope(component, groupKey);

  // Attribution payloads often only have component_id + group key — names come after GET component.
  const displayName = nested
    ? readDisplayName(nested)
    : readDisplayName({
        ...component,
        id, // avoid falling through to rvc_ attribution id
        display_name: undefined,
        name: undefined,
      });

  return {
    id,
    displayName: isOpaqueIsometricId(displayName) ? "Component" : displayName,
    blueprintKey: readBlueprintKey(nested || {}),
    scope,
    groupKey,
    co2eKg: readCo2eKg(node) ?? readCo2eKg(component),
    tags: inferTags(
      {
        ...component,
        component_group_key: groupKey,
      },
      missingInputs,
    ),
    missingInputs,
    inputs,
    attributionId: String(node.id || ""),
    description: nested?.description != null ? String(nested.description) : undefined,
  };
}

/** Merge a full Certify component payload into a list row. */
export function mergeComponentDetail(
  base: RemovalComponent,
  detail: Record<string, unknown>,
): RemovalComponent {
  const inputs = readInputs(detail);
  const missingInputs =
    inputs.length === 0
      ? base.missingInputs
      : inputs.some((inp) => !inp.currentValue && !inp.datapointId);
  const blueprintKey = readBlueprintKey(detail) || base.blueprintKey;
  const displayName = readDisplayName({
    ...detail,
    component_blueprint_key: blueprintKey,
  });

  return {
    ...base,
    displayName: isOpaqueIsometricId(displayName) ? base.displayName : displayName,
    blueprintKey,
    co2eKg: readCo2eKg(detail) ?? base.co2eKg,
    inputs: inputs.length > 0 ? inputs : base.inputs,
    missingInputs,
    tags: inferTags(detail, missingInputs),
    description:
      detail.description != null ? String(detail.description) : base.description,
  };
}

export function buildComponentTree(components: RemovalComponent[]): ComponentTreeGroup[] {
  const stored = components.filter((c) => c.scope === "stored");
  const emitted = components.filter((c) => c.scope === "emitted");

  const groupByKey = (items: RemovalComponent[]) => {
    const map = new Map<string, RemovalComponent[]>();
    for (const item of items) {
      const list = map.get(item.groupKey) ?? [];
      list.push(item);
      map.set(item.groupKey, list);
    }
    return Array.from(map.entries()).map(([key, comps]) => ({
      key,
      label: formatGroupLabel(key),
      totalKg: comps.reduce((sum, c) => sum + (c.co2eKg ?? 0), 0),
      components: comps,
    }));
  };

  return [
    {
      key: "stored",
      label: "Stored",
      totalKg: stored.reduce((sum, c) => sum + (c.co2eKg ?? 0), 0),
      children: groupByKey(stored),
    },
    {
      key: "emitted",
      label: "Emitted",
      totalKg: emitted.reduce((sum, c) => sum + (c.co2eKg ?? 0), 0),
      children: groupByKey(emitted),
    },
  ].filter((g) => g.children.length > 0 || g.totalKg !== 0 || components.length === 0);
}

function formatGroupLabel(key: string): string {
  return key
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function buildCalculationTree(components: RemovalComponent[]): CalculationTreeNode {
  const stored = components.filter((c) => c.scope === "stored");
  const emitted = components.filter((c) => c.scope === "emitted");
  const storedKg = stored.reduce((sum, c) => sum + (c.co2eKg ?? 0), 0);
  const emittedKg = emitted.reduce((sum, c) => sum + (c.co2eKg ?? 0), 0);
  const netKg = storedKg - emittedKg;

  return {
    id: "net",
    label: "Net CO₂e Removed",
    valueKg: netKg,
    children: [
      {
        id: "sequestrations",
        label: "Sequestrations",
        valueKg: storedKg,
        children: stored.map((c) => ({
          id: c.id,
          label: c.displayName,
          valueKg: c.co2eKg,
        })),
      },
      {
        id: "activities",
        label: "Activities",
        valueKg: emittedKg,
        children: emitted.map((c) => ({
          id: c.id,
          label: c.displayName,
          valueKg: c.co2eKg,
        })),
      },
    ],
  };
}

export function filterComponents(
  components: RemovalComponent[],
  query: string,
): RemovalComponent[] {
  if (!query.trim()) return components;
  const q = query.toLowerCase();
  return components.filter(
    (c) =>
      c.displayName.toLowerCase().includes(q) ||
      c.blueprintKey.toLowerCase().includes(q) ||
      c.groupKey.toLowerCase().includes(q),
  );
}
