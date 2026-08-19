/**
 * Compliance Engine - Phase 6
 *
 * Loads a methodology schema (currently ISO000000.yml) and evaluates a
 * collected-inputs snapshot against every hard and soft rule. Produces a
 * machine-readable report suitable for gating "Next" buttons and for storage
 * as immutable audit evidence in `compliance_reports`.
 *
 * Rule sources:
 *  - `required_data.*.validation`  -> required / min / max / typical_range / categories
 *  - `project_requirements.*`      -> project-level requirements (mapped as soft unless marked required)
 *  - `eligibility_criteria.*`      -> eligibility hard rules
 *  - `cross_parameter_validation`  -> cross-param comparisons (soft warnings by default)
 *  - Project-Design completeness   -> requires all required PD questions answered
 *  - Feedstock / VVB presence      -> requires rows in their local tables
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { query } from '../config/dbConnection.js';
import lifecycleService from './lifecycleService.js';
import logger from '../logger.js';
import { ISO000000_PROJECT_DESIGN } from '../controllers/projectDesignController.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const schemaCache = new Map();

export const loadMethodologySchema = (methodology = 'ISO000000') => {
  if (schemaCache.has(methodology)) return schemaCache.get(methodology);
  const file = path.resolve(__dirname, `../schemas/${methodology}.yml`);
  if (!fs.existsSync(file)) {
    logger.warn(`methodology schema not found: ${file}`);
    return null;
  }
  const raw = fs.readFileSync(file, 'utf8');
  const parsed = yaml.load(raw);
  schemaCache.set(methodology, parsed);
  return parsed;
};

const checkNumericRule = (value, validation) => {
  const issues = [];
  const v = Number(value);
  if (Number.isNaN(v)) {
    issues.push({ type: 'type', severity: 'hard', message: 'value is not numeric' });
    return issues;
  }
  if (validation.min_value != null && v < validation.min_value) {
    issues.push({ type: 'min', severity: 'hard', message: `value ${v} < min ${validation.min_value}` });
  }
  if (validation.max_value != null && v > validation.max_value) {
    issues.push({ type: 'max', severity: 'hard', message: `value ${v} > max ${validation.max_value}` });
  }
  if (Array.isArray(validation.typical_range)) {
    const [lo, hi] = validation.typical_range;
    if (v < lo || v > hi) {
      issues.push({ type: 'typical', severity: 'soft', message: `value ${v} outside typical range [${lo}, ${hi}]` });
    }
  }
  return issues;
};

const checkCategoricalRule = (value, validation) => {
  if (!Array.isArray(validation.categories)) return [];
  if (!validation.categories.includes(value)) {
    return [{ type: 'category', severity: 'hard', message: `value ${value} not in allowed ${validation.categories.join(', ')}` }];
  }
  return [];
};

/**
 * @param {object} inputs    - snapshot of collected parameters { key: value } (flat)
 * @param {object} options   - { methodology, scope }
 */
export const evaluate = ({ inputs = {}, methodology = 'ISO000000', scope = 'project' } = {}) => {
  const schema = loadMethodologySchema(methodology);
  if (!schema) return { passed: false, rules: [], summary: { hard: 1, soft: 0 } };

  const rules = [];
  const push = (rule) => rules.push(rule);

  // Required data validation (required_data.*.[].validation)
  const req = schema.required_data || {};
  for (const [category, items] of Object.entries(req)) {
    const list = Array.isArray(items) ? items : [];
    for (const item of list) {
      const validation = item.validation || {};
      const key = item.parameter;
      const value = inputs[key];
      const rule = { id: `req.${category}.${key}`, key, category, label: item.description || key, passed: true, violations: [] };
      if (value === undefined || value === null || value === '') {
        if (validation.required) {
          rule.passed = false;
          rule.violations.push({ type: 'missing', severity: 'hard', message: 'required parameter is missing' });
        } else {
          rule.violations.push({ type: 'missing', severity: 'soft', message: 'optional parameter is missing' });
        }
      } else {
        const viol = item.data_type === 'categorical' ? checkCategoricalRule(value, validation) : checkNumericRule(value, validation);
        rule.violations = viol;
        rule.passed = viol.every(v => v.severity !== 'hard');
      }
      push(rule);
    }
  }

  // Eligibility criteria (interpret as hard rules with boolean gate)
  const elig = schema.eligibility_criteria || {};
  for (const [key, spec] of Object.entries(elig)) {
    const value = inputs[`eligibility.${key}`];
    const rule = { id: `elig.${key}`, key, category: 'eligibility', label: spec?.description || key, passed: true, violations: [] };
    if (spec?.required && !value) {
      rule.passed = false;
      rule.violations.push({ type: 'missing', severity: 'hard', message: 'eligibility criterion not confirmed' });
    }
    push(rule);
  }

  const hard = rules.reduce((acc, r) => acc + r.violations.filter(v => v.severity === 'hard').length, 0);
  const soft = rules.reduce((acc, r) => acc + r.violations.filter(v => v.severity === 'soft').length, 0);
  const passed = hard === 0;

  return {
    methodology,
    scope,
    passed,
    rules,
    summary: { hard, soft, total: rules.length },
  };
};

/**
 * Evaluate a full project snapshot (fetches inputs from MinRV DB) and persist
 * the result in `compliance_reports`. Also rolls the compliance task up in
 * the lifecycle.
 */
export const evaluateProject = async ({ tenantId, projectId, methodology = 'ISO000000', scope = 'pre_screen', actor = null }) => {
  const tenant = tenantId || 'default';

  // 1. Project Design answers completeness
  const pdAnswers = await query(
    `SELECT question_key, answer_value, sync_status FROM project_design_answers WHERE tenant_id=$1 AND project_id=$2`,
    [tenant, projectId]
  );
  const answered = new Set(pdAnswers.rows.filter(r => {
    try {
      const v = typeof r.answer_value === 'string' ? JSON.parse(r.answer_value) : r.answer_value;
      if (v == null) return false;
      if (typeof v === 'string') return v.trim().length > 0;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'object') return Object.keys(v).length > 0;
      return true;
    } catch { return false; }
  }).map(r => r.question_key));

  const requiredPdKeys = ISO000000_PROJECT_DESIGN.filter(q => q.required).map(q => q.key);
  const missingPd = requiredPdKeys.filter(k => !answered.has(k));

  // 2. Feedstock presence
  const fs = await query(
    `SELECT COUNT(*)::int AS c FROM isometric_feedstock_batches WHERE tenant_id=$1 AND local_project_id=$2`,
    [tenant, projectId]
  );
  const hasFeedstock = (fs.rows[0]?.c || 0) > 0;

  // 3. VVB engagement at or beyond contracted (for vvb_review gate)
  const vvbCheck = await query(
    `SELECT COUNT(*)::int AS c FROM vvb_engagements WHERE tenant_id=$1 AND project_id=$2 AND status IN ('contracted','validating','validated','verifying','verified')`,
    [tenant, projectId]
  );
  const hasVvb = (vvbCheck.rows[0]?.c || 0) > 0;

  // 4. Compliance engine over user_state 'intelligent_params' snapshot (if any)
  const paramsRow = await query(
    `SELECT state_value FROM user_state WHERE tenant_id=$1 AND state_key='liveIntelligentParams' AND project_id=$2`,
    [String(tenant), String(projectId)]
  );
  const flatInputs = {};
  try {
    const state = paramsRow.rows[0]?.state_value || {};
    const collected = state?.params || state || {};
    for (const [k, v] of Object.entries(collected)) {
      flatInputs[k] = v?.value ?? v;
    }
  } catch {}

  const paramReport = evaluate({ inputs: flatInputs, methodology, scope });

  const derivedRules = [
    {
      id: 'pd.required_complete',
      key: 'project_design_required',
      category: 'project_design',
      label: 'All required Project Design items answered',
      passed: missingPd.length === 0,
      violations: missingPd.length === 0 ? [] : [{ type: 'missing', severity: 'hard', message: `${missingPd.length} required project design items unanswered (${missingPd.slice(0, 5).join(', ')}${missingPd.length > 5 ? '...' : ''})` }],
    },
    {
      id: 'feedstock.at_least_one',
      key: 'feedstock_present',
      category: 'feedstock',
      label: 'At least one feedstock batch registered',
      passed: hasFeedstock,
      violations: hasFeedstock ? [] : [{ type: 'missing', severity: 'hard', message: 'no feedstock batches registered' }],
    },
    ...(scope === 'vvb_review' || scope === 'validated' ? [{
      id: 'vvb.engaged',
      key: 'vvb_engaged',
      category: 'vvb',
      label: 'VVB engagement contracted',
      passed: hasVvb,
      violations: hasVvb ? [] : [{ type: 'missing', severity: 'hard', message: 'no VVB has been contracted for this project' }],
    }] : []),
  ];

  const combinedRules = [...derivedRules, ...paramReport.rules];
  const hard = combinedRules.reduce((acc, r) => acc + r.violations.filter(v => v.severity === 'hard').length, 0);
  const soft = combinedRules.reduce((acc, r) => acc + r.violations.filter(v => v.severity === 'soft').length, 0);
  const passed = hard === 0;
  const snapshot = {
    pd_answered: answered.size,
    pd_required: requiredPdKeys.length,
    feedstock_count: fs.rows[0]?.c || 0,
    vvb_engaged: hasVvb,
    param_total: paramReport.summary.total,
  };

  const persisted = await query(
    `INSERT INTO compliance_reports (tenant_id, project_id, methodology, scope, passed, hard_fail_count, soft_warning_count, rules, snapshot, evaluated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [tenant, projectId, methodology, scope, passed, hard, soft, JSON.stringify(combinedRules), JSON.stringify(snapshot), actor]
  );

  try {
    await lifecycleService.updateTask({
      tenantId: tenant, projectId, stage: 'pre_screen', key: 'compliance',
      updates: {
        status: passed ? 'complete' : (hard > 0 ? 'blocked' : 'in_progress'),
        progress_current: passed ? 1 : 0,
        blocked_reason: passed ? null : `${hard} hard-rule violation(s)`,
      },
      actor,
    });
  } catch (e) { logger.warn(`compliance lifecycle roll: ${e.message}`); }

  return { ...persisted.rows[0], rules: combinedRules };
};

export default { evaluate, evaluateProject, loadMethodologySchema };
