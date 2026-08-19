/** Scenario keys A–D map to seeded dataset sizes. */
export const SCENARIO_ALIASES = {
  A: 'empty',
  B: 'minimal',
  C: 'multi',
  D: 'enterprise',
  empty: 'empty',
  minimal: 'minimal',
  multi: 'multi',
  enterprise: 'enterprise',
};

export const SCENARIO_CONFIG = {
  empty: { projects: 0, issuances: 0, batches: 0, retirements: 0, orders: 0, deliveries: 0, transfers: 0, removals: 0 },
  minimal: { projects: 1, issuances: 1, batches: 1, retirements: 0, orders: 1, deliveries: 0, transfers: 0, removals: 1 },
  multi: { projects: 5, issuances: 15, batches: 40, retirements: 10, orders: 8, deliveries: 5, transfers: 3, removals: 10 },
  enterprise: { projects: 25, issuances: 200, batches: 500, retirements: 100, orders: 50, deliveries: 30, transfers: 20, removals: 50 },
};

export function resolveScenario(scenario = 'C') {
  const key = SCENARIO_ALIASES[scenario] ?? SCENARIO_ALIASES.C;
  return { key, config: SCENARIO_CONFIG[key] };
}
