/**
 * Resolve the component inputs a GHG entry needs filled, so raw columns can be
 * mapped onto them. Mirrors the traversal in ghgEntryCalculationService:
 * removal → attributions → components → blueprint inputs.
 *
 * @see https://docs.isometric.com/api-reference/certify/get-component
 */

import isometricClient from '../isometricApiClient.js';
import logger from '../../logger.js';

function asNodes(res) {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.nodes)) return res.nodes;
  if (Array.isArray(res.data)) return res.data;
  if (Array.isArray(res.data?.nodes)) return res.data.nodes;
  return [];
}

export function humanizeKey(key) {
  return String(key || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/** Inputs already present on the component, keyed by input_key. */
function readComponentInputs(component) {
  const raw = component?.inputs || component?.data?.inputs || [];
  const list = Array.isArray(raw) ? raw : [];
  const map = new Map();
  for (const inp of list) {
    const key = inp?.input_key || inp?.inputKey;
    if (!key) continue;
    const datapointId =
      inp?.datapoint_id ||
      inp?.datapointId ||
      inp?.datapoint?.id ||
      inp?.current_value?.datapoint_id ||
      null;
    map.set(String(key), {
      datapointId: datapointId ? String(datapointId) : null,
      unit: inp?.current_value?.unit || inp?.currentValue?.unit || null,
    });
  }
  return map;
}

/**
 * @returns {Promise<Array<{componentId, componentName, blueprintKey, inputs: Array}>>}
 */
export async function listEntryComponentTargets(entryId, options = {}) {
  const attributionsRes = await isometricClient
    .getRemovalComponents(entryId, options)
    .catch((err) => {
      logger.warn(`entryTargets: attributions for ${entryId} failed: ${err.message}`);
      return { nodes: [] };
    });

  const componentIds = [
    ...new Set(
      asNodes(attributionsRes)
        .map((a) => a.component_id || a.componentId)
        .filter((id) => typeof id === 'string' && /^cmp_/i.test(id)),
    ),
  ];

  const components = await Promise.all(
    componentIds.map(async (id) => {
      try {
        const res = await isometricClient.getComponent(id, options);
        return res?.data || res || { id };
      } catch (err) {
        logger.warn(`entryTargets: getComponent ${id} failed: ${err.message}`);
        return { id };
      }
    }),
  );

  const blueprintKeys = [
    ...new Set(
      components
        .map((c) => c.component_blueprint_key || c.blueprint_key || c.componentBlueprintKey)
        .filter(Boolean),
    ),
  ];

  const blueprintByKey = new Map();
  await Promise.all(
    blueprintKeys.map(async (key) => {
      try {
        const bp = await isometricClient.getComponentBlueprint(key, options);
        blueprintByKey.set(key, bp?.data || bp || null);
      } catch (err) {
        logger.warn(`entryTargets: blueprint ${key} failed: ${err.message}`);
      }
    }),
  );

  return components.map((component) => {
    const componentId = String(component.id || '');
    const blueprintKey =
      component.component_blueprint_key ||
      component.blueprint_key ||
      component.componentBlueprintKey ||
      null;
    const bp = blueprintKey ? blueprintByKey.get(blueprintKey) : null;
    const bpInputs = Array.isArray(bp?.inputs) ? bp.inputs : [];
    const existing = readComponentInputs(component);

    // Blueprint is authoritative for which keys are required; fall back to
    // whatever the component already carries when the blueprint is unavailable.
    const inputSpecs = bpInputs.length
      ? bpInputs.map((inp) => ({
          inputKey: String(inp.input_key || inp.inputKey || ''),
          displayName: String(
            inp.display_name || inp.displayName || humanizeKey(inp.input_key || inp.inputKey),
          ),
          unit: inp.compatible_unit || inp.compatibleUnit || null,
        }))
      : [...existing.keys()].map((key) => ({
          inputKey: key,
          displayName: humanizeKey(key),
          unit: existing.get(key)?.unit || null,
        }));

    const displayName =
      component.display_name && !/^cmp_/i.test(component.display_name)
        ? component.display_name
        : humanizeKey(blueprintKey || componentId);

    return {
      componentId,
      componentName: displayName,
      blueprintKey,
      inputs: inputSpecs
        .filter((i) => i.inputKey)
        .map((i) => ({
          ...i,
          hasDatapoint: Boolean(existing.get(i.inputKey)?.datapointId),
        })),
    };
  });
}

export default { listEntryComponentTargets, humanizeKey };
