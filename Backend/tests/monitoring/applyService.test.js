/**
 * applyService is the only place that writes to Certify, so the properties that
 * matter are: it refuses to write when the DQ gate says no, it PATCHes a
 * component only with a *complete* input set, and applying the same batch twice
 * does not create a second datapoint.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

const dbState = {
  /** computation_hash -> datapoint_id, standing in for monitoring_applied_inputs. */
  applied: new Map(),
  datapointMirror: [],
};

const query = vi.fn(async (sql, params = []) => {
  if (/FROM monitoring_applied_inputs/.test(sql) && /datapoint_id IS NOT NULL/.test(sql)) {
    return {
      rows: Array.from(dbState.applied.entries()).map(([hash, id]) => ({
        component_id: 'cmp_1',
        input_key: 'mass',
        datapoint_id: id,
        computation_hash: hash,
      })),
    };
  }
  if (/INSERT INTO monitoring_applied_inputs/.test(sql)) {
    const [, , , , , , , datapointId] = params;
    const hash = params[12];
    dbState.applied.set(hash, datapointId);
    return { rows: [] };
  }
  if (/INSERT INTO isometric_datapoints/.test(sql)) {
    dbState.datapointMirror.push(params);
    return { rows: [] };
  }
  if (/FROM isometric_datapoints/.test(sql)) return { rows: [] };
  return { rows: [] };
});

const isometricClient = {
  createDatapoint: vi.fn(async () => ({ id: `dp_${dbState.datapointMirror.length + 1}` })),
  updateComponent: vi.fn(async () => ({})),
  getComponent: vi.fn(async () => ({ data: { inputs: [] } })),
  updateDatapoint: vi.fn(async () => ({})),
  createSource: vi.fn(async () => ({ id: 'src_1' })),
  getSignedUploadUrl: vi.fn(async () => ({ url: 'https://upload.example/put' })),
};

const dqRun = { id: 'run_1', status: 'completed', gatePassed: true };
const getLatestBatchDqRun = vi.fn(async () => dqRun);

const preview = {
  results: [
    {
      componentId: 'cmp_1',
      inputKey: 'mass',
      displayName: 'Mass',
      status: 'ready',
      value: 1200,
      unit: 'kg',
      aggregation: 'sum',
      rowsUsed: 48,
      computationHash: 'hash_mass',
    },
  ],
  components: [
    {
      componentId: 'cmp_1',
      componentName: 'Feedstock',
      inputs: [{ inputKey: 'mass', displayName: 'Mass' }],
    },
  ],
};
const buildAggregatePreview = vi.fn(async () => preview);

vi.mock('../../config/dbConnection.js', () => ({ query: (...a) => query(...a) }));
vi.mock('../../logger.js', () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('../../service/isometricApiClient.js', () => ({ default: isometricClient }));
vi.mock('../../service/monitoring/batchAggregateService.js', () => ({
  buildAggregatePreview: (...a) => buildAggregatePreview(...a),
}));
vi.mock('../../service/monitoring/rawIngestService.js', () => ({
  updateBatch: vi.fn(async () => ({})),
  getBatchFile: vi.fn(async () => ({
    filename: 'raw.csv',
    contentType: 'text/csv',
    buffer: Buffer.from('a,b\n1,2\n'),
  })),
}));
vi.mock('../../service/monitoring/batchDqService.js', () => ({
  getLatestBatchDqRun: (...a) => getLatestBatchDqRun(...a),
}));

const { applyBatch, syncBatchEvidence } = await import(
  '../../service/monitoring/applyService.js'
);

const batch = {
  id: 'batch_1',
  tenantId: 'tenant_1',
  localProjectId: 'proj_1',
  isometricProjectId: 'prj_iso_1',
  entryId: 'rem_1',
  filename: 'raw.csv',
  isometricSourceId: null,
};

beforeEach(() => {
  dbState.applied.clear();
  dbState.datapointMirror = [];
  vi.clearAllMocks();
  dqRun.status = 'completed';
  dqRun.gatePassed = true;
  isometricClient.createDatapoint.mockImplementation(async () => ({
    id: `dp_${dbState.datapointMirror.length + 1}`,
  }));
  isometricClient.getComponent.mockImplementation(async () => ({ data: { inputs: [] } }));
});

describe('applyBatch gate', () => {
  it('refuses to write when no DQ run has completed', async () => {
    dqRun.status = 'running';
    await expect(applyBatch({ tenantId: 'tenant_1', batch })).rejects.toThrow(
      /data quality check before applying/i,
    );
    expect(isometricClient.createDatapoint).not.toHaveBeenCalled();
  });

  it('refuses to write when the gate failed and no reason was given', async () => {
    dqRun.gatePassed = false;
    await expect(applyBatch({ tenantId: 'tenant_1', batch })).rejects.toThrow(
      /gate did not pass/i,
    );
    expect(isometricClient.createDatapoint).not.toHaveBeenCalled();
  });

  it('writes when the gate failed but an override reason is recorded', async () => {
    dqRun.gatePassed = false;
    const out = await applyBatch({
      tenantId: 'tenant_1',
      batch,
      overrideReason: 'Commissioning run excluded, calibration certificate attached.',
    });
    expect(out.datapointsCreated).toBe(1);
    const insert = query.mock.calls.find(([sql]) =>
      /INSERT INTO monitoring_applied_inputs/.test(sql),
    );
    expect(insert[1][13]).toMatch(/Commissioning run/);
  });

  it('requires a linked Isometric project', async () => {
    await expect(
      applyBatch({ tenantId: 'tenant_1', batch: { ...batch, isometricProjectId: null } }),
    ).rejects.toThrow(/not linked to an Isometric project/i);
  });
});

describe('applyBatch component sync', () => {
  it('PATCHes the component with the full input set', async () => {
    const out = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(out.componentsSynced).toBe(1);
    expect(isometricClient.updateComponent).toHaveBeenCalledWith('cmp_1', {
      inputs: [
        {
          __typename: 'CreateComponentScalarInput',
          input_key: 'mass',
          datapoint_id: 'dp_1',
        },
      ],
    });
  });

  it('leaves a component unsynced when an input is still empty', async () => {
    buildAggregatePreview.mockImplementationOnce(async () => ({
      results: preview.results,
      components: [
        {
          componentId: 'cmp_1',
          componentName: 'Feedstock',
          inputs: [
            { inputKey: 'mass', displayName: 'Mass' },
            { inputKey: 'moisture', displayName: 'Moisture' },
          ],
        },
      ],
    }));

    const out = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(out.datapointsCreated).toBe(1);
    expect(out.componentsSynced).toBe(0);
    expect(isometricClient.updateComponent).not.toHaveBeenCalled();
    expect(out.incompleteComponents[0]).toMatchObject({ filled: 1, required: 2 });
  });

  it('keeps manually entered inputs that the batch does not fill', async () => {
    isometricClient.getComponent.mockImplementation(async () => ({
      data: { inputs: [{ input_key: 'moisture', datapoint_id: 'dp_manual' }] },
    }));
    buildAggregatePreview.mockImplementationOnce(async () => ({
      results: preview.results,
      components: [
        {
          componentId: 'cmp_1',
          componentName: 'Feedstock',
          inputs: [
            { inputKey: 'mass', displayName: 'Mass' },
            { inputKey: 'moisture', displayName: 'Moisture' },
          ],
        },
      ],
    }));

    const out = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(out.componentsSynced).toBe(1);
    const [, body] = isometricClient.updateComponent.mock.calls[0];
    expect(body.inputs).toHaveLength(2);
    expect(body.inputs.find((i) => i.input_key === 'moisture').datapoint_id).toBe('dp_manual');
  });

  it('skips aggregates whose component has left the entry', async () => {
    buildAggregatePreview.mockImplementationOnce(async () => ({
      results: [{ ...preview.results[0], componentId: 'cmp_gone' }],
      components: [],
    }));
    const out = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(out.datapointsCreated).toBe(0);
    expect(out.errors[0].message).toMatch(/no longer on this GHG entry/i);
  });
});

describe('applyBatch idempotency', () => {
  it('reuses the datapoint when the same batch is applied twice', async () => {
    const first = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(first.datapointsCreated).toBe(1);
    expect(first.datapointsReused).toBe(0);

    const second = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(second.datapointsCreated).toBe(0);
    expect(second.datapointsReused).toBe(1);
    expect(isometricClient.createDatapoint).toHaveBeenCalledTimes(1);
    expect(second.componentsSynced).toBe(1);
  });

  it('creates a new datapoint when the computation changes', async () => {
    await applyBatch({ tenantId: 'tenant_1', batch });

    buildAggregatePreview.mockImplementationOnce(async () => ({
      results: [{ ...preview.results[0], value: 1300, computationHash: 'hash_mass_v2' }],
      components: preview.components,
    }));

    const second = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(second.datapointsCreated).toBe(1);
    expect(second.datapointsReused).toBe(0);
    expect(isometricClient.createDatapoint).toHaveBeenCalledTimes(2);
  });

  it('reports an error instead of throwing when Certify rejects a datapoint', async () => {
    isometricClient.createDatapoint.mockImplementationOnce(async () => {
      throw new Error('422 Unprocessable Entity');
    });
    const out = await applyBatch({ tenantId: 'tenant_1', batch });
    expect(out.datapointsCreated).toBe(0);
    expect(out.errors[0]).toMatchObject({ componentId: 'cmp_1', inputKey: 'mass' });
    expect(out.componentsSynced).toBe(0);
  });
});

describe('syncBatchEvidence', () => {
  it('reuses an existing source instead of uploading twice', async () => {
    const out = await syncBatchEvidence({
      tenantId: 'tenant_1',
      batch: { ...batch, isometricSourceId: 'src_existing' },
    });
    expect(out).toMatchObject({ sourceId: 'src_existing', reused: true });
    expect(isometricClient.createSource).not.toHaveBeenCalled();
  });

  it('creates a source, uploads the file, and backfills derived datapoints', async () => {
    dbState.applied.set('hash_mass', 'dp_1');
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK' }));
    vi.stubGlobal('fetch', fetchMock);

    const out = await syncBatchEvidence({ tenantId: 'tenant_1', batch });

    expect(out).toMatchObject({ sourceId: 'src_1', reused: false });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://upload.example/put',
      expect.objectContaining({ method: 'PUT' }),
    );
    vi.unstubAllGlobals();
  });
});
