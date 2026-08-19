export type TemplateInputValues = Record<string, number | null | undefined>;

export type LcaCalculationMethod = "per_functional_unit" | "over_period";

const BLUEPRINT_FORMULAS: Record<string, (v: Record<string, number>) => number> = {
  electricity_ratio_based_emissions: (v) => v.carbon_intensity * v.energy * v.mass_feedstock,
  grid_electricity_use: (v) => v.electricity_use * v.grid_carbon_intensity,
  specific_volume_based_emissions: (v) =>
    v.emissions_factor * v.volume_material_per_mass * v.feedstock_mass * 1000,
  transport: (v) => (v.carbon_intensity * v.distance * v.mass) / 1_000_000,
  fuel_usage_by_volume: (v) => v.fuel_combustion_carbon_intensity * v.volume_of_fuel,
  off_platform_sequestration: (v) => v.off_platform_sequestration,
  mass_based_ci_emissions: (v) => v.carbon_intensity * v.mass,
  distance_based_ci_emissions: (v) => v.carbon_intensity * v.distance,
};

function getRemovalDateMs(removal: Record<string, unknown>): number {
  const completed = String(
    removal.completedOn || removal.completed_on || removal.end || "",
  );
  const started = String(removal.startedOn || removal.started_on || removal.start || "");
  const completedMs = completed ? Date.parse(completed) : NaN;
  if (!Number.isNaN(completedMs)) return completedMs;
  const startedMs = started ? Date.parse(started) : NaN;
  if (!Number.isNaN(startedMs)) return startedMs;
  return -1;
}

export function selectLatestRemoval(removals: Record<string, unknown>[]): Record<string, unknown> | null {
  if (!Array.isArray(removals) || removals.length === 0) return null;
  const sorted = [...removals].sort((a, b) => {
    const dateDiff = getRemovalDateMs(b) - getRemovalDateMs(a);
    if (dateDiff !== 0) return dateDiff;
    return String(b.id || "").localeCompare(String(a.id || ""));
  });
  return sorted[0] || null;
}

export function sanitizeTemplatePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const templates = payload.templates;
  if (!Array.isArray(templates)) return payload;

  const seen = new Set<string>();
  const deduped = templates.filter((tmpl, index) => {
    const t = tmpl as Record<string, unknown>;
    const structureSignature = JSON.stringify(
      ((t.groups as unknown[]) || []).map((group) => {
        const g = group as Record<string, unknown>;
        return {
          name: g.name || "",
          components: ((g.components as unknown[]) || []).map((comp) => {
            const c = comp as Record<string, unknown>;
            return {
              name: c.displayName || "",
              blueprintKey: c.blueprintKey || "",
              inputs: ((c.inputs as unknown[]) || []).map((inp) => {
                const i = inp as Record<string, unknown>;
                return i.inputKey || "";
              }),
            };
          }),
        };
      }),
    );
    const signature = `${t.name || "template"}::${structureSignature || t.id || index}`;
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });

  return { ...payload, templates: deduped };
}

export function normalizeLcaComponents(components: Record<string, unknown>[] = []) {
  const byRtc = new Map<string, Record<string, unknown>>();
  for (const comp of components || []) {
    const rtcId = String(
      comp.removalTemplateComponentId || comp.removal_template_component_id || "",
    );
    if (!rtcId) continue;
    const existing = byRtc.get(rtcId);
    if (!existing) {
      byRtc.set(rtcId, comp);
      continue;
    }
    if (
      (existing.co2eKg == null || Number.isNaN(Number(existing.co2eKg))) &&
      comp.co2eKg != null
    ) {
      byRtc.set(rtcId, comp);
    }
  }
  return Array.from(byRtc.values());
}

export function computeComponentEstimateKg(
  comp: Record<string, unknown>,
  inputValues: TemplateInputValues,
): number | null {
  const blueprintKey = String(comp.blueprintKey || "");
  const formula = BLUEPRINT_FORMULAS[blueprintKey];
  if (!formula) return null;

  const vals: Record<string, number> = {};
  for (const inp of (comp.inputs as Record<string, unknown>[]) || []) {
    const key = String(inp.inputKey || inp.input_key || "");
    const userVal = inputValues[`${comp.id}_${key}`];
    const isoVal = (inp.currentValue as Record<string, unknown> | undefined)?.magnitude;
    const mag = userVal ?? isoVal ?? null;
    if (mag == null || Number.isNaN(Number(mag))) return null;
    vals[key] = Number(mag);
  }

  try {
    const result = formula(vals);
    return Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

export function buildTemplateInputStats(
  lcaTemplate: Record<string, unknown> | null,
  templateInputValues: TemplateInputValues,
) {
  if (!lcaTemplate) return { total: 0, filled: 0 };
  let total = 0;
  let filled = 0;
  for (const tmpl of (lcaTemplate.templates as Record<string, unknown>[]) || []) {
    for (const group of (tmpl.groups as Record<string, unknown>[]) || []) {
      for (const comp of (group.components as Record<string, unknown>[]) || []) {
        for (const inp of (comp.inputs as Record<string, unknown>[]) || []) {
          total += 1;
          const key = `${comp.id}_${inp.inputKey || inp.input_key}`;
          if (templateInputValues[key] !== null && templateInputValues[key] !== undefined) {
            filled += 1;
          }
        }
      }
    }
  }
  return { total, filled };
}

export function buildTemplateTotals(
  lcaTemplate: Record<string, unknown> | null,
  templateInputValues: TemplateInputValues,
) {
  const empty = {
    lcaTotalTonnes: 0,
    bestNetTonnes: 0,
    removalCount: 0,
    componentCount: 0,
    localEstimateTonnes: 0,
    localEstimateCount: 0,
    removalEfficiencyPct: 0,
  };
  if (!lcaTemplate) return empty;

  const removals = (lcaTemplate.removals as Record<string, unknown>[]) || [];
  const bestRemoval = selectLatestRemoval(removals);
  const bestNetKg = bestRemoval ? Number(bestRemoval.co2eNetRemovedKg || 0) : 0;
  const bestNetTonnes = bestNetKg / 1000;

  const existComps = normalizeLcaComponents(
    (lcaTemplate.existingComponents as Record<string, unknown>[]) || [],
  );
  const apiComps = existComps.filter(
    (c) => c.removalTemplateComponentId && c.co2eKg != null,
  );
  const lcaTotalKg = apiComps.reduce((s, c) => s + Number(c.co2eKg || 0), 0);

  const apiRtcIds = new Set(apiComps.map((c) => String(c.removalTemplateComponentId)));
  let localEstimateKg = 0;
  let localEstimateCount = 0;
  for (const tmpl of (lcaTemplate.templates as Record<string, unknown>[]) || []) {
    for (const group of (tmpl.groups as Record<string, unknown>[]) || []) {
      for (const comp of (group.components as Record<string, unknown>[]) || []) {
        if (apiRtcIds.has(String(comp.id))) continue;
        const existing = existComps.find(
          (c) => String(c.removalTemplateComponentId) === String(comp.id),
        );
        if (existing?.localEstimateKg != null) {
          localEstimateKg += Number(existing.localEstimateKg);
          localEstimateCount += 1;
          continue;
        }
        const est = computeComponentEstimateKg(comp, templateInputValues);
        if (est !== null) {
          localEstimateKg += est;
          localEstimateCount += 1;
        }
      }
    }
  }

  const grossTonnes = (lcaTotalKg + localEstimateKg) / 1000;
  const removalEfficiencyPct =
    grossTonnes > 0 ? Math.min(100, (bestNetTonnes / grossTonnes) * 100) : 0;

  return {
    lcaTotalTonnes: lcaTotalKg / 1000,
    bestNetTonnes,
    removalCount: removals.length,
    componentCount: apiComps.length,
    localEstimateTonnes: localEstimateKg / 1000,
    localEstimateCount,
    removalEfficiencyPct,
  };
}

export function extractPrefilledInputs(
  sanitizedData: Record<string, unknown>,
): TemplateInputValues {
  const prefilled: TemplateInputValues = {};
  for (const tmpl of (sanitizedData.templates as Record<string, unknown>[]) || []) {
    for (const group of (tmpl.groups as Record<string, unknown>[]) || []) {
      for (const comp of (group.components as Record<string, unknown>[]) || []) {
        for (const inp of (comp.inputs as Record<string, unknown>[]) || []) {
          const inputKey = String(inp.inputKey || inp.input_key || "");
          const key = `${comp.id}_${inputKey}`;
          const magnitude = (inp.currentValue as Record<string, unknown> | undefined)?.magnitude;
          if (magnitude !== undefined && magnitude !== null) {
            prefilled[key] = Number(magnitude);
          }
        }
      }
    }
  }
  return prefilled;
}
