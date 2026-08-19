/**
 * Raw monitoring file ingest: persist an uploaded CSV/XLSX as a batch scoped to
 * one GHG entry, together with its column profile.
 *
 * The file keeps its original wide shape here. Normalization into
 * `monitoring_readings` happens in mappingService once the user has confirmed
 * which column feeds which component input.
 *
 * @see docs/monitoring-raw-data-dqa-plan.md
 */

import { query } from '../../config/dbConnection.js';
import logger from '../../logger.js';
import {
  parseUploadedFile,
  detectTimestampColumn,
  profileColumns,
  dataRange,
  MAX_ROWS,
  MAX_PREVIEW_ROWS,
} from './rawFileParser.js';

export { MAX_ROWS, MAX_PREVIEW_ROWS };

export function serializeCell(cell) {
  if (cell instanceof Date) return cell.toISOString();
  return cell === undefined || cell === null ? '' : cell;
}

export function mapBatchRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    localProjectId: row.local_project_id,
    isometricProjectId: row.isometric_project_id,
    entryId: row.isometric_removal_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    filename: row.filename,
    contentType: row.content_type,
    byteSize: row.byte_size === null ? null : Number(row.byte_size),
    rowCount: row.row_count ?? 0,
    columnCount: row.column_count ?? 0,
    storageKey: row.storage_key,
    columnProfile: row.column_profile || [],
    timestampColumn: row.timestamp_column,
    dataStart: row.data_start,
    dataEnd: row.data_end,
    isometricSourceId: row.isometric_source_id,
    status: row.status,
    periodPolicy: row.period_policy,
    mappingProfileId: row.mapping_profile_id,
    mappingRules: row.mapping_rules || [],
    dqRunId: row.dq_run_id,
    errorMessage: row.error_message,
    supersededBy: row.superseded_by,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    readingCount: row.reading_count === undefined ? undefined : Number(row.reading_count),
    appliedInputCount:
      row.applied_input_count === undefined ? undefined : Number(row.applied_input_count),
  };
}

export async function createBatchFromUpload({
  tenantId,
  localProjectId,
  isometricProjectId,
  entryId,
  periodStart,
  periodEnd,
  file,
  createdBy,
}) {
  if (!file?.buffer) {
    const err = new Error('No file uploaded');
    err.status = 400;
    throw err;
  }

  let parsed;
  try {
    parsed = await parseUploadedFile({
      buffer: file.buffer,
      filename: file.originalname,
      mimetype: file.mimetype,
    });
  } catch (parseErr) {
    const err = new Error(`Could not read the file: ${parseErr.message}`);
    err.status = 400;
    throw err;
  }

  const { headers, rows, truncated } = parsed;
  if (!rows.length) {
    const err = new Error('File has a header row but no data rows');
    err.status = 400;
    throw err;
  }

  const timestampColumn = detectTimestampColumn(headers, rows);
  const columnProfile = profileColumns(headers, rows, timestampColumn);
  const { start, end } = dataRange(headers, rows, timestampColumn);

  const inserted = await query(
    `INSERT INTO monitoring_batches (
       tenant_id, local_project_id, isometric_project_id, isometric_removal_id,
       period_start, period_end, filename, content_type, byte_size,
       row_count, column_count, column_profile, timestamp_column,
       data_start, data_end, status, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'uploaded',$16)
     RETURNING *`,
    [
      tenantId,
      localProjectId,
      isometricProjectId || null,
      entryId,
      periodStart || null,
      periodEnd || null,
      file.originalname || 'upload.csv',
      file.mimetype || null,
      file.size ?? file.buffer.length,
      rows.length,
      headers.length,
      JSON.stringify(columnProfile),
      timestampColumn,
      start ? start.toISOString() : null,
      end ? end.toISOString() : null,
      createdBy || null,
    ],
  );

  const batch = inserted.rows[0];

  // Keep the original bytes: mapping re-parses them, and evidence sync uploads them.
  await query(
    `INSERT INTO monitoring_batch_files (batch_id, filename, content_type, content)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (batch_id) DO UPDATE SET content = EXCLUDED.content`,
    [batch.id, file.originalname || 'upload.csv', file.mimetype || null, file.buffer],
  );

  // A re-upload for the same entry replaces the earlier batch as the live one.
  // Earlier batches are kept, marked superseded, so the audit trail survives.
  await query(
    `UPDATE monitoring_batches
     SET superseded_by = $1, updated_at = NOW()
     WHERE tenant_id = $2 AND isometric_removal_id = $3
       AND id <> $1 AND superseded_by IS NULL`,
    [batch.id, tenantId, entryId],
  );

  if (truncated) {
    logger.warn(`Batch ${batch.id}: file truncated at ${MAX_ROWS} rows (${file.originalname})`);
  }

  return {
    batch: mapBatchRow(batch),
    truncated,
    headers,
    preview: rows.slice(0, MAX_PREVIEW_ROWS).map((row) => row.map(serializeCell)),
  };
}

/** Fetch the stored original file for a batch. */
export async function getBatchFile(batchId) {
  const res = await query(
    `SELECT filename, content_type, content FROM monitoring_batch_files
     WHERE batch_id = $1 LIMIT 1`,
    [batchId],
  );
  const row = res.rows[0];
  if (!row) return null;
  return { filename: row.filename, contentType: row.content_type, buffer: row.content };
}

/** Re-parse the stored file back into the wide `{ headers, rows }` grid. */
export async function getBatchGrid(batchId) {
  const file = await getBatchFile(batchId);
  if (!file) return null;
  return parseUploadedFile({
    buffer: file.buffer,
    filename: file.filename,
    mimetype: file.contentType,
  });
}

export async function getBatch(tenantId, batchId) {
  const res = await query(
    `SELECT b.*,
            (SELECT COUNT(*) FROM monitoring_readings r WHERE r.batch_id = b.id) AS reading_count,
            (SELECT COUNT(*) FROM monitoring_applied_inputs a WHERE a.batch_id = b.id)
              AS applied_input_count
     FROM monitoring_batches b
     WHERE b.id = $1 AND b.tenant_id = $2
     LIMIT 1`,
    [batchId, tenantId],
  );
  return mapBatchRow(res.rows[0] || null);
}

export async function listBatches({ tenantId, localProjectId, entryId }) {
  const params = [tenantId, localProjectId];
  let sql = `
    SELECT b.*,
           (SELECT COUNT(*) FROM monitoring_readings r WHERE r.batch_id = b.id) AS reading_count,
           (SELECT COUNT(*) FROM monitoring_applied_inputs a WHERE a.batch_id = b.id)
             AS applied_input_count
    FROM monitoring_batches b
    WHERE b.tenant_id = $1 AND b.local_project_id = $2`;
  if (entryId) {
    params.push(entryId);
    sql += ` AND b.isometric_removal_id = $${params.length}`;
  }
  sql += ` ORDER BY b.created_at DESC LIMIT 50`;
  const res = await query(sql, params);
  return res.rows.map(mapBatchRow);
}

export async function updateBatch(batchId, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  sets.push('updated_at = NOW()');
  await query(`UPDATE monitoring_batches SET ${sets.join(', ')} WHERE id = $1`, [
    batchId,
    ...keys.map((k) => fields[k]),
  ]);
}

export async function deleteBatch(tenantId, batchId) {
  await query(`DELETE FROM monitoring_batches WHERE id = $1 AND tenant_id = $2`, [
    batchId,
    tenantId,
  ]);
}

export default {
  createBatchFromUpload,
  getBatch,
  getBatchFile,
  getBatchGrid,
  listBatches,
  updateBatch,
  deleteBatch,
  mapBatchRow,
};
