/**
 * Thin REST client for DataSentinel Platform API `/api/v1`.
 * Never call private engines, SQS, or platform S3 from MinRV.
 */

import axios from 'axios';
import FormData from 'form-data';
import logger from '../../logger.js';
import { getDatasentinelConfig } from './datasentinelConfig.js';
import { getClientAccessToken, clearDatasentinelTokenCache } from './datasentinelAuth.js';

async function authHeaders(extra = {}) {
  const token = await getClientAccessToken();
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    ...extra,
  };
}

async function request(method, path, { body, headers, timeout = 30000 } = {}) {
  const cfg = getDatasentinelConfig();
  if (!cfg.apiUrl) throw new Error('DATASENTINEL_API_URL is not set');

  const url = `${cfg.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const doCall = async (hdrs) =>
    axios({
      method,
      url,
      data: body,
      headers: hdrs,
      timeout,
      validateStatus: () => true,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    });

  let hdrs = await authHeaders(headers);
  let res = await doCall(hdrs);

  // One retry on 401 with fresh token
  if (res.status === 401) {
    clearDatasentinelTokenCache();
    hdrs = await authHeaders(headers);
    res = await doCall(hdrs);
  }

  if (res.status === 202 || (res.status >= 200 && res.status < 300)) {
    return res.data;
  }

  const detail =
    typeof res.data === 'object'
      ? res.data?.detail || res.data?.message || JSON.stringify(res.data)
      : String(res.data || res.statusText);
  const err = new Error(`DataSentinel ${method.toUpperCase()} ${path} → ${res.status}: ${detail}`);
  err.status = res.status;
  err.data = res.data;
  throw err;
}

/**
 * Unauthenticated platform health probe.
 * @returns {Promise<{ ok: boolean, status?: string, raw?: unknown, error?: string }>}
 */
export async function probeHealth() {
  const cfg = getDatasentinelConfig();
  if (!cfg.apiUrl) {
    return { ok: false, error: 'DATASENTINEL_API_URL not set' };
  }
  try {
    const res = await axios.get(`${cfg.apiUrl}/api/health`, {
      timeout: 8000,
      validateStatus: () => true,
    });
    const ok = res.status >= 200 && res.status < 300 && (res.data?.status === 'ok' || !res.data?.status);
    return {
      ok,
      status: res.data?.status || (ok ? 'ok' : 'unhealthy'),
      raw: res.data,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function listProjects() {
  return request('get', '/api/v1/projects/');
}

export async function createProject({ name, description, domain = 'co2_sequestration', config = {} }) {
  return request('post', '/api/v1/projects/', {
    body: { name, description, domain, config },
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function getProject(projectId) {
  return request('get', `/api/v1/projects/${projectId}`);
}

/** Idempotent seed of default CO₂ rules. */
export async function seedRules(projectId) {
  return request('post', `/api/v1/rules/seed/${projectId}`);
}

/**
 * Upload CSV/Excel dataset.
 * @param {string} projectId
 * @param {Buffer|string} fileContent
 * @param {string} filename
 */
export async function uploadDataset(projectId, fileContent, filename = 'preflight.csv') {
  const cfg = getDatasentinelConfig();
  const form = new FormData();
  form.append('project_id', projectId);
  const buf = Buffer.isBuffer(fileContent) ? fileContent : Buffer.from(String(fileContent), 'utf8');
  form.append('file', buf, {
    filename,
    contentType: filename.endsWith('.xlsx')
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/csv',
  });

  const token = await getClientAccessToken();
  const url = `${cfg.apiUrl}/api/v1/datasets/upload`;

  const doUpload = async (bearer) =>
    axios.post(url, form, {
      headers: {
        ...form.getHeaders(),
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
      },
      timeout: 60000,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      validateStatus: () => true,
    });

  let res = await doUpload(token);
  if (res.status === 401) {
    clearDatasentinelTokenCache();
    res = await doUpload(await getClientAccessToken());
  }

  if (res.status < 200 || res.status >= 300) {
    const detail =
      typeof res.data === 'object'
        ? res.data?.detail || res.data?.message || JSON.stringify(res.data)
        : String(res.data || res.statusText);
    throw new Error(`DataSentinel dataset upload failed (${res.status}): ${detail}`);
  }

  return res.data;
}

export async function createRun({ datasetId, projectId }) {
  return request('post', '/api/v1/runs/', {
    body: { dataset_id: datasetId, project_id: projectId },
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function getRun(runId) {
  return request('get', `/api/v1/runs/${runId}`);
}

export async function getRunReport(runId) {
  return request('get', `/api/v1/runs/${runId}/report`);
}

export async function getRunViolations(runId) {
  return request('get', `/api/v1/runs/${runId}/violations`);
}

/**
 * Poll until completed/failed or max attempts.
 * @returns {Promise<object>} final RunOut
 */
export async function pollRunUntilDone(runId, { onProgress } = {}) {
  const cfg = getDatasentinelConfig();
  let last = null;
  for (let i = 0; i < cfg.pollMaxAttempts; i += 1) {
    last = await getRun(runId);
    const status = String(last?.status || '').toLowerCase();
    if (typeof onProgress === 'function') onProgress(last, i);
    if (status === 'completed' || status === 'failed') return last;
    await new Promise((r) => setTimeout(r, cfg.pollIntervalMs));
  }
  logger.warn(`DataSentinel run ${runId} poll timed out after ${cfg.pollMaxAttempts} attempts`);
  const err = new Error(`DataSentinel run ${runId} timed out while polling`);
  err.run = last;
  throw err;
}

export default {
  probeHealth,
  listProjects,
  createProject,
  getProject,
  seedRules,
  uploadDataset,
  createRun,
  getRun,
  getRunReport,
  getRunViolations,
  pollRunUntilDone,
};
