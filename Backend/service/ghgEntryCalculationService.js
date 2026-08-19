/**
 * Builds a Certify-style calculation DAG for a GHG entry (removal).
 * Aggregates Isometric attributions + component details + blueprints into
 * nodes/edges suitable for React Flow (no coordinates — layout is client-side).
 *
 * @see https://docs.isometric.com/user-guides/certify/introduction
 * @see https://docs.isometric.com/api-reference/certify/get-component
 */

import logger from '../logger.js';
import isometricClient from './isometricApiClient.js';

function readCo2eKg(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const candidates = [
    obj.co2e_kg,
    obj.co2eKg,
    obj.co2e?.kg,
    obj.co2e?.magnitude,
    obj.co2e_removed?.kg,
    obj.co2e_net_removed_kg,
    obj.co2e_mass_carbon_kg,
  ];
  for (const c of candidates) {
    if (c != null && !Number.isNaN(Number(c))) return Number(c);
  }
  return null;
}

function humanizeKey(key) {
  if (!key) return 'Component';
  return String(key)
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase())
    .replace(/\bCo2e\b/gi, 'CO₂e')
    .replace(/\bCo2\b/gi, 'CO₂');
}

function mapComponentType(comp) {
  const t = String(comp.type || '').toUpperCase();
  const scope = String(comp.scope || '').toLowerCase();
  const key = String(comp.blueprint_key || comp.component_blueprint_key || '').toLowerCase();

  if (t === 'SEQUESTRATION' || key.includes('sequestr') || key.includes('stored')) {
    return 'sequestration';
  }
  if (t === 'ADJUSTMENT' || t === 'UNCERTAINTY_DISCOUNT' || t === 'LOSS') {
    return 'adjustment';
  }
  if (t === 'REMOVAL_COUNTERFACTUAL') {
    return 'activity';
  }
  if (scope.includes('stored') || scope.includes('sequestr')) return 'sequestration';
  return 'activity';
}

function classifyInput(inputKey, displayName) {
  const blob = `${inputKey} ${displayName}`.toLowerCase();
  if (
    blob.includes('emission_factor') ||
    blob.includes('emission factor') ||
    blob.includes('carbon_intensity') ||
    blob.includes('gwp') ||
    blob.includes('global_warming')
  ) {
    return 'emissionFactor';
  }
  if (blob.includes('constant') || blob.includes('ratio') || blob.includes('fraction')) {
    return 'constant';
  }
  return 'measurement';
}

function pushNode(nodes, node) {
  if (!node?.id || nodes.some((n) => n.id === node.id)) return;
  nodes.push(node);
}

function pushEdge(edges, edge) {
  if (!edge?.source || !edge?.target) return;
  const key = `${edge.source}->${edge.target}:${edge.operator || ''}`;
  if (edges.some((e) => `${e.source}->${e.target}:${e.operator || ''}` === key)) return;
  edges.push(edge);
}

/**
 * @param {string} removalId
 * @returns {Promise<{ nodes: object[], edges: object[], meta: object }>}
 */
export async function buildGhgEntryCalculationGraph(removalId) {
  const [removal, attributionsRes] = await Promise.all([
    isometricClient.getRemoval(removalId).catch((err) => {
      logger.warn(`calculation: getRemoval failed: ${err.message}`);
      return null;
    }),
    isometricClient.getRemovalComponents(removalId).catch((err) => {
      logger.warn(`calculation: attributions failed: ${err.message}`);
      return { nodes: [] };
    }),
  ]);

  const attributions = attributionsRes?.nodes || attributionsRes?.data?.nodes || [];
  const componentIds = [
    ...new Set(
      attributions
        .map((a) => a.component_id || a.componentId)
        .filter((id) => typeof id === 'string' && /^cmp_/i.test(id)),
    ),
  ];

  const componentDetails = await Promise.all(
    componentIds.map(async (id) => {
      try {
        return await isometricClient.getComponent(id);
      } catch (err) {
        logger.warn(`calculation: getComponent ${id} failed: ${err.message}`);
        return { id };
      }
    }),
  );

  const byId = new Map(componentDetails.filter(Boolean).map((c) => [c.id, c]));
  const blueprintKeys = [
    ...new Set(
      componentDetails
        .map((c) => c?.blueprint_key || c?.component_blueprint_key)
        .filter(Boolean),
    ),
  ];

  const blueprintByKey = new Map();
  await Promise.all(
    blueprintKeys.map(async (key) => {
      try {
        const bp = await isometricClient.getComponentBlueprint(key);
        if (bp) blueprintByKey.set(key, bp);
      } catch {
        /* ignore */
      }
    }),
  );

  const nodes = [];
  const edges = [];

  const sequestered = [];
  const activities = [];
  const adjustments = [];

  for (const attr of attributions) {
    const cmpId = attr.component_id || attr.componentId;
    if (!cmpId || !/^cmp_/i.test(cmpId)) continue;
    const comp = byId.get(cmpId) || { id: cmpId };
    const kind = mapComponentType(comp);
    const value = readCo2eKg(comp) ?? readCo2eKg(attr);
    const label =
      comp.display_name ||
      humanizeKey(comp.blueprint_key || comp.component_blueprint_key) ||
      'Component';
    const bpKey = comp.blueprint_key || comp.component_blueprint_key || '';
    const bp = blueprintByKey.get(bpKey);
    const formula =
      bp?.calculation_formula || bp?.formula || (bpKey ? `${bpKey} = ${bpKey}` : null);

    const nodeType =
      kind === 'sequestration'
        ? 'sequestration'
        : kind === 'adjustment'
          ? 'adjustment'
          : 'activity';

    const componentNodeId = `comp:${cmpId}`;
    pushNode(nodes, {
      id: componentNodeId,
      type: nodeType,
      label,
      value: value ?? 0,
      unit: 'kgCO₂e',
      children: [],
      meta: {
        componentId: cmpId,
        attributionId: attr.id || null,
        attributionFactor: attr.attribution_factor ?? 1,
        groupKey: attr.component_group_key || 'miscellaneous',
        blueprintKey: bpKey || null,
        formula,
        description: comp.description || bp?.description || null,
        scope: comp.scope || null,
        componentType: comp.type || null,
        inputs: Array.isArray(comp.inputs) ? comp.inputs : [],
        lastUpdated: comp.updated_at || comp.activity_completed_at || null,
      },
    });

    if (kind === 'sequestration') sequestered.push({ id: componentNodeId, value: value ?? 0 });
    else if (kind === 'adjustment') adjustments.push({ id: componentNodeId, value: value ?? 0 });
    else activities.push({ id: componentNodeId, value: value ?? 0 });

    if (formula || bpKey) {
      const formulaId = `formula:${cmpId}`;
      pushNode(nodes, {
        id: formulaId,
        type: 'formula',
        label: 'Calculation',
        value: value ?? 0,
        unit: 'kgCO₂e',
        children: [],
        meta: {
          formula,
          blueprintKey: bpKey,
          description: bp?.description || null,
          parentComponentId: cmpId,
        },
      });
      pushEdge(edges, { source: formulaId, target: componentNodeId, operator: '=' });
      const parent = nodes.find((n) => n.id === componentNodeId);
      if (parent) parent.children.push(formulaId);

      const inputs = Array.isArray(comp.inputs) ? comp.inputs : [];
      const bpInputs = Array.isArray(bp?.inputs) ? bp.inputs : [];
      const inputDefs =
        inputs.length > 0
          ? inputs
          : bpInputs.map((bi) => ({
              input_key: bi.input_key,
              display_name: bi.display_name,
              datapoint_id: null,
            }));

      for (const inp of inputDefs) {
        const inputKey = inp.input_key || inp.inputKey || 'input';
        const displayName = inp.display_name || inp.displayName || humanizeKey(inputKey);
        const inputType = classifyInput(inputKey, displayName);
        const inputNodeId = `input:${cmpId}:${inputKey}`;
        const magnitude =
          inp.current_value?.magnitude ??
          inp.quantity?.magnitude ??
          inp.value?.magnitude ??
          null;
        const unit =
          inp.current_value?.unit ||
          inp.quantity?.unit ||
          inp.value?.unit ||
          inp.compatible_unit ||
          '';

        pushNode(nodes, {
          id: inputNodeId,
          type: inputType,
          label: displayName,
          value: magnitude != null ? Number(magnitude) : 0,
          unit: unit || '—',
          children: [],
          meta: {
            inputKey,
            datapointId: inp.datapoint_id || inp.datapointId || null,
            parentComponentId: cmpId,
            description: `Input "${displayName}" for ${label}`,
            source: inp.datapoint_id ? `Datapoint ${inp.datapoint_id}` : 'Unset',
          },
        });
        pushEdge(edges, {
          source: inputNodeId,
          target: formulaId,
          operator: inputType === 'emissionFactor' ? '×' : undefined,
        });
        const fNode = nodes.find((n) => n.id === formulaId);
        if (fNode) fNode.children.push(inputNodeId);
      }
    }
  }

  const sum = (arr) => arr.reduce((s, x) => s + (x.value || 0), 0);
  const seqTotal = sum(sequestered);
  const actTotal = sum(activities);
  const adjTotal = sum(adjustments);
  const netFromParts = seqTotal - actTotal + adjTotal;
  const netFromRemoval = readCo2eKg(removal);
  const netValue = netFromRemoval != null ? netFromRemoval : netFromParts;

  pushNode(nodes, {
    id: 'agg:sequestrations',
    type: 'aggregation',
    label: 'Sequestrations',
    value: seqTotal,
    unit: 'kgCO₂e',
    children: sequestered.map((s) => s.id),
    meta: {
      description: 'Sum of sequestration components attributed to this GHG entry',
      formula: 'Σ sequestration components',
    },
  });
  pushNode(nodes, {
    id: 'agg:activities',
    type: 'aggregation',
    label: 'Activities',
    value: actTotal,
    unit: 'kgCO₂e',
    children: activities.map((s) => s.id),
    meta: {
      description: 'Sum of activity / emission components attributed to this GHG entry',
      formula: 'Σ activity components',
    },
  });

  if (adjustments.length > 0) {
    pushNode(nodes, {
      id: 'agg:adjustments',
      type: 'aggregation',
      label: 'Adjustments',
      value: adjTotal,
      unit: 'kgCO₂e',
      children: adjustments.map((s) => s.id),
      meta: {
        description: 'Uncertainty discounts, losses, and other adjustments',
        formula: 'Σ adjustment components',
      },
    });
  }

  pushNode(nodes, {
    id: 'result:net',
    type: 'result',
    label: 'Net CO₂e Removed',
    value: netValue,
    unit: 'kgCO₂e',
    children: [
      'agg:sequestrations',
      'agg:activities',
      ...(adjustments.length > 0 ? ['agg:adjustments'] : []),
    ],
    meta: {
      description: 'Net CO₂e Removed = Sequestrations − Activities (± Adjustments)',
      formula: 'Sequestrations − Activities',
      removalId,
      displayName: removal?.display_name || removal?.name || removalId,
    },
  });

  for (const s of sequestered) {
    pushEdge(edges, { source: s.id, target: 'agg:sequestrations', operator: '+' });
  }
  for (const a of activities) {
    pushEdge(edges, { source: a.id, target: 'agg:activities', operator: '+' });
  }
  for (const a of adjustments) {
    pushEdge(edges, { source: a.id, target: 'agg:adjustments', operator: '+' });
  }
  pushEdge(edges, { source: 'agg:sequestrations', target: 'result:net', operator: '+' });
  pushEdge(edges, { source: 'agg:activities', target: 'result:net', operator: '−' });
  if (adjustments.length > 0) {
    pushEdge(edges, { source: 'agg:adjustments', target: 'result:net', operator: '±' });
  }

  return {
    nodes,
    edges,
    meta: {
      removalId,
      componentCount: componentIds.length,
      generatedAt: new Date().toISOString(),
    },
  };
}

export default { buildGhgEntryCalculationGraph };
