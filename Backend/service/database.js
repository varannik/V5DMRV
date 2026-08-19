import pgPool from "../config/db.js";
import logger from "../logger.js";

/**
 * Fetch measurements for subproject + time range
 */
// export async function fetchMeasurements(subprojectId, startTime, endTime) {
//     const q = `
//     SELECT "timestamp", parameter, value, unit
//     FROM measurements
//     WHERE subproject_id = $1
//       AND "timestamp" >= $2 AND "timestamp" <= $3
//     ORDER BY "timestamp" ASC;
//   `;

//     try {
//         const result = await pgPool.query(q, [subprojectId, startTime, endTime]);
//         logger.info("Fetched measurements", {
//             subprojectId,
//             count: result.rows.length,
//             timeRange: { startTime, endTime }
//         });
//         return result.rows;
//     } catch (error) {
//         logger.error("Database Error: Failed to fetch measurements", {
//             subprojectId,
//             startTime,
//             endTime,
//             error: error.message,
//         });
//         throw error;
//     }
// }

// /**
//  * Save calculation artifacts in a single transaction
//  */
// export async function saveCalculationTransaction(job, dataSource, results) {
//     const client = await pgPool.connect();

//     try {
//         await client.query("BEGIN");

//         logger.info("Starting transaction", {
//             jobId: job.job_id,
//             resultsCount: results.length
//         });

//         // 1. Insert job
//         const jobQuery = `
//       INSERT INTO calculation_jobs 
//         (job_id, subproject_id, methodology_mapping_id, time_range_start, time_range_end, status, input_parameters)
//       VALUES ($1, $2, $3, $4, $5, $6, $7);
//     `;
//         await client.query(jobQuery, [
//             job.job_id,
//             job.subproject_id,
//             job.methodology_code,
//             job.time_range_start,
//             job.time_range_end,
//             job.status,
//             JSON.stringify(job.input_parameters),
//         ]);

//         logger.debug("Inserted calculation job", { jobId: job.job_id });

//         // 2. Insert data source
//         const dataSourceQuery = `
//       INSERT INTO calculation_data_sources 
//         (source_id, job_id, source_type, source_reference, filters_applied, record_count)
//       VALUES ($1, $2, $3, $4, $5, $6);
//     `;
//         await client.query(dataSourceQuery, [
//             dataSource.source_id,
//             dataSource.job_id,
//             dataSource.source_type,
//             dataSource.source_reference,
//             JSON.stringify(dataSource.filters_applied),
//             dataSource.record_count,
//         ]);

//         logger.debug("Inserted data source", { sourceId: dataSource.source_id });

//         // 3. Insert results in batch
//         if (results.length > 0) {
//             const resultQuery = `
//         INSERT INTO calculation_results 
//           (result_id, job_id, calculation_step, step_order, formula_used, input_values, calculated_value, unit)
//         VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
//       `;

//             for (const result of results) {
//                 try {
//                     await client.query(resultQuery, [
//                         result.result_id,
//                         result.job_id,
//                         result.calculation_step,
//                         result.step_order,
//                         result.formula_used,
//                         JSON.stringify(result.input_values), // Ensure JSON serialization
//                         result.calculated_value,
//                         result.unit,
//                     ]);
//                 } catch (resultError) {
//                     logger.error("Failed to insert calculation result", {
//                         resultId: result.result_id,
//                         error: resultError.message,
//                         result: JSON.stringify(result, null, 2)
//                     });
//                     throw resultError;
//                 }
//             }

//             logger.debug("Inserted calculation results", { count: results.length });
//         }

//         // 4. Update job status
//         const updateJobQuery = `
//       UPDATE calculation_jobs
//       SET status = 'completed', completed_at = NOW()
//       WHERE job_id = $1;
//     `;
//         await client.query(updateJobQuery, [job.job_id]);

//         await client.query("COMMIT");
//         logger.info("Transaction committed successfully", {
//             jobId: job.job_id,
//             resultsCount: results.length
//         });

//     } catch (error) {
//         try {
//             await client.query("ROLLBACK");
//             logger.info("Transaction rolled back", { jobId: job.job_id });
//         } catch (rollbackError) {
//             logger.error("Failed to rollback transaction", {
//                 jobId: job.job_id,
//                 rollbackError: rollbackError.message
//             });
//         }

//         // Log detailed error information
//         logger.error("===== DATABASE TRANSACTION ERROR =====");
//         logger.error("Error Message:", error.message);
//         logger.error("Error Code:", error.code);
//         logger.error("Error Detail:", error.detail);
//         logger.error("Error Hint:", error.hint);
//         logger.error("Error Position:", error.position);
//         logger.error("Error Where:", error.where);
//         logger.error("Job Data:", JSON.stringify(job, null, 2));
//         logger.error("DataSource Data:", JSON.stringify(dataSource, null, 2));
//         logger.error("Results Count:", results.length);
//         if (results.length > 0) {
//             logger.error("Sample Result:", JSON.stringify(results[0], null, 2));
//             logger.error("All Results:", JSON.stringify(results, null, 2));
//         }
//         logger.error("==========================================");

//         // Update job status to failed
//         try {
//             const updateJobQuery = `
//         UPDATE calculation_jobs
//         SET status = 'failed', error_message = $2, completed_at = NOW()
//         WHERE job_id = $1;
//       `;
//             await pgPool.query(updateJobQuery, [job.job_id, error.message]);
//             logger.info("Updated job status to failed", { jobId: job.job_id });
//         } catch (updateError) {
//             logger.error("Failed to update job status", {
//                 jobId: job.job_id,
//                 updateError: updateError.message
//             });
//         }

//         throw error;
//     } finally {
//         client.release();
//     }
// }

// ============================================================================
// services/database.js (Enhanced with new functions)
// ============================================================================
// import { pool } from '../config/database.js';
// import logger from '../logger.js';

// export async function fetchMeasurements(subprojectId, startTime, endTime) {
//     const query = `
//         SELECT 
//             m.measurement_id,
//             m.subproject_id,
//             m.parameter,
//             m.value,
//             m.unit,
//             m.timestamp,
//             m.uncertainty,
//             m.metadata,
//             m.quality_flag
//         FROM measurements m
//         WHERE m.subproject_id = $1
//             AND m.timestamp >= $2
//             AND m.timestamp <= $3
//         ORDER BY m.timestamp ASC, m.parameter ASC
//     `;

//     try {
//         const result = await pgPool.query(query, [subprojectId, startTime, endTime]);
//         logger.info(`Fetched ${result.rows.length} measurements`, {
//             subprojectId,
//             startTime,
//             endTime
//         });
//         return result.rows;
//     } catch (error) {
//     logger.error('Failed to fetch measurements', {
//         message: error.message,
//         code: error.code,
//         detail: error.detail,
//         hint: error.hint,
//         position: error.position,
//         stack: error.stack,
//         subprojectId,
//         startTime,
//         endTime,
//         query,
//         params: [subprojectId, startTime, endTime]
//     });
//     throw error;
// }
// }

// export async function saveCalculationTransaction(job, dataSource, results) {
//     const client = await pgPool.connect();

//     try {
//         await client.query('BEGIN');

//         // Insert job
//         await client.query(`
//             INSERT INTO calculation_jobs (
//                 job_id, subproject_id, methodology_code, methodology_version,
//                 time_range_start, time_range_end, status, input_parameters,
//                 validation_summary, quality_summary, eligibility_summary,
//                 performance_summary, created_at
//             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
//         `, [
//             job.job_id,
//             job.subproject_id,
//             job.methodology_code,
//             job.methodology_version,
//             job.time_range_start,
//             job.time_range_end,
//             job.status,
//             JSON.stringify(job.input_parameters),
//             JSON.stringify(job.validation_summary),
//             JSON.stringify(job.quality_summary),
//             JSON.stringify(job.eligibility_summary),
//             JSON.stringify(job.performance_summary)
//         ]);

//         // Insert data source
//         await client.query(`
//             INSERT INTO data_sources (
//                 source_id, job_id, source_type, source_reference,
//                 filters_applied, record_count, created_at
//             ) VALUES ($1, $2, $3, $4, $5, $6, NOW())
//         `, [
//             dataSource.source_id,
//             dataSource.job_id,
//             dataSource.source_type,
//             dataSource.source_reference,
//             JSON.stringify(dataSource.filters_applied),
//             dataSource.record_count
//         ]);

//         // Insert results in batches
//         const batchSize = 100;
//         for (let i = 0; i < results.length; i += batchSize) {
//             const batch = results.slice(i, i + batchSize);
            
//             const values = batch.map((r, idx) => {
//                 const offset = i + idx;
//                 return `($${offset * 8 + 1}, $${offset * 8 + 2}, $${offset * 8 + 3}, $${offset * 8 + 4}, $${offset * 8 + 5}, $${offset * 8 + 6}, $${offset * 8 + 7}, $${offset * 8 + 8})`;
//             }).join(',');

//             const params = batch.flatMap(r => [
//                 r.result_id,
//                 r.job_id,
//                 r.calculation_step,
//                 r.step_order,
//                 r.formula_used,
//                 JSON.stringify(r.input_values),
//                 r.calculated_value,
//                 r.unit
//             ]);

//             await client.query(`
//                 INSERT INTO calculation_results (
//                     result_id, job_id, calculation_step, step_order,
//                     formula_used, input_values, calculated_value, unit
//                 ) VALUES ${values}
//             `, params);
//         }

//         await client.query('COMMIT');
        
//         logger.info(`Saved calculation transaction`, {
//             jobId: job.job_id,
//             resultsCount: results.length
//         });

//     } catch (error) {
//         await client.query('ROLLBACK');
//         logger.error('Failed to save calculation transaction', {
//             error: error.message,
//             jobId: job.job_id
//         });
//         throw error;
//     } finally {
//         client.release();
//     }
// }

// export async function getCalculationJob(jobId) {
//     const query = `
//         SELECT * FROM calculation_jobs
//         WHERE job_id = $1
//     `;

//     try {
//         const result = await pgPool.query(query, [jobId]);
//         return result.rows[0] || null;
//     } catch (error) {
//         logger.error('Failed to fetch calculation job', {
//             error: error.message,
//             jobId
//         });
//         throw error;
//     }
// }

// export async function getCalculationResults(jobId, options = {}) {
//     const { page = 1, limit = 100 } = options;
//     const offset = (page - 1) * limit;

//     try {
//         // Get total count
//         const countResult = await pgPool.query(
//             'SELECT COUNT(*) FROM calculation_results WHERE job_id = $1',
//             [jobId]
//         );
//         const total = parseInt(countResult.rows[0].count);

//         // Get paginated results
//         const dataResult = await pgPool.query(`
//             SELECT * FROM calculation_results
//             WHERE job_id = $1
//             ORDER BY step_order ASC
//             LIMIT $2 OFFSET $3
//         `, [jobId, limit, offset]);

//         return {
//             total,
//             data: dataResult.rows
//         };

//     } catch (error) {
//         logger.error('Failed to fetch calculation results', {
//             error: error.message,
//             jobId
//         });
//         throw error;
//     }
// }


export async function fetchMeasurements(subprojectId, startTime, endTime) {
    // ✅ FIX: Query BOTH measurements and file_upload_measurements tables
    const query = `
        SELECT 
            m.measurement_id,
            m.subproject_id,
            m.parameter,
            m.value,
            m.unit,
            m.timestamp,
            m.quality_flag,
            m.uncertainty,
            m.metadata,
            'measurements' as source_table
        FROM measurements m
        WHERE m.subproject_id = $1
            AND m.timestamp >= $2
            AND m.timestamp <= $3
        
        UNION ALL
        
        SELECT 
            f.upload_id as measurement_id,
            f.subproject_id,
            f.parameter,
            f.value,
            f.unit,
            f.timestamp,
            NULL as quality_flag,
            f.uncertainty,
            f.metadata,
            'file_upload_measurements' as source_table
        FROM file_upload_measurements f
        WHERE f.subproject_id = $1
            AND f.timestamp >= $2
            AND f.timestamp <= $3
        
        ORDER BY timestamp ASC, parameter ASC
    `;

    try {
        const result = await pgPool.query(query, [subprojectId, startTime, endTime]);
        
        // ✅ Log which tables had data
        const fromMeasurements = result.rows.filter(r => r.source_table === 'measurements').length;
        const fromFileUpload = result.rows.filter(r => r.source_table === 'file_upload_measurements').length;
        
        logger.info(`✅ Fetched ${result.rows.length} measurements (measurements: ${fromMeasurements}, file_upload: ${fromFileUpload})`, {
            subprojectId,
            startTime,
            endTime,
            fromMeasurements,
            fromFileUpload
        });
        
        // 🔍 DEBUG: If no data found, check what's actually in the database
        if (result.rows.length === 0) {
            const debugQuery = `
                SELECT COUNT(*) as total, MIN(timestamp) as min_ts, MAX(timestamp) as max_ts
                FROM file_upload_measurements 
                WHERE subproject_id = $1
            `;
            const debugResult = await pgPool.query(debugQuery, [subprojectId]);
            logger.warn(`🔍 DEBUG: Database has ${debugResult.rows[0].total} rows for this subproject`, {
                dateRange: `${debugResult.rows[0].min_ts} to ${debugResult.rows[0].max_ts}`,
                queryRange: `${startTime} to ${endTime}`,
                mismatch: 'Timestamps do not overlap!'
            });
        }
        
        return result.rows;
    } catch (error) {
        logger.error('Failed to fetch measurements', {
            message: error.message,
            code: error.code,
            detail: error.detail,
            subprojectId,
            startTime,
            endTime
        });
        throw error;
    }
}

export async function saveCalculationTransaction(job, dataSource, results) {
    const client = await pgPool.connect();

    try {
        await client.query('BEGIN');

        // Insert job - YOUR ACTUAL SCHEMA (from document 15)
        await client.query(`
            INSERT INTO calculation_jobs (
                job_id, subproject_id, methodology_mapping_id,
                time_range_start, time_range_end, status, input_parameters,
                started_at, completed_at, created_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW(), NOW())
        `, [
            job.job_id,
            job.subproject_id,
            job.methodology_code,  // Using as methodology_mapping_id
            job.time_range_start,
            job.time_range_end,
            job.status,
            JSON.stringify({
                validation_summary: job.validation_summary,
                quality_summary: job.quality_summary,
                eligibility_summary: job.eligibility_summary,
                performance_summary: job.performance_summary,
                ...job.input_parameters
            })
        ]);

        // Insert data source - YOUR ACTUAL SCHEMA
        await client.query(`
            INSERT INTO calculation_data_sources (
                source_id, job_id, source_type, source_reference,
                record_count, filters_applied, created_at
            ) VALUES ($1, $2, $3, $4, $5, $6, NOW())
        `, [
            dataSource.source_id,
            dataSource.job_id,
            dataSource.source_type,
            dataSource.source_reference,
            dataSource.record_count,
            JSON.stringify(dataSource.filters_applied)
        ]);

        // Insert results in batches - YOUR ACTUAL SCHEMA
        const batchSize = 100;
        for (let i = 0; i < results.length; i += batchSize) {
            const batch = results.slice(i, i + batchSize);
            
            const values = batch.map((_, idx) => {
                const offset = i + idx;
                return `($${offset * 8 + 1}, $${offset * 8 + 2}, $${offset * 8 + 3}, $${offset * 8 + 4}, $${offset * 8 + 5}, $${offset * 8 + 6}, $${offset * 8 + 7}, $${offset * 8 + 8})`;
            }).join(',');

            const params = batch.flatMap(r => [
                r.result_id,
                r.job_id,
                r.calculation_step,
                r.step_order,
                r.formula_used,
                JSON.stringify(r.input_values),
                r.calculated_value,
                r.unit
            ]);

            await client.query(`
                INSERT INTO calculation_results (
                    result_id, job_id, calculation_step, step_order,
                    formula_used, input_values, calculated_value, unit
                ) VALUES ${values}
            `, params);
        }

        await client.query('COMMIT');
        
        logger.info(`Saved calculation transaction`, {
            jobId: job.job_id,
            resultsCount: results.length
        });

    } catch (error) {
        await client.query('ROLLBACK');
        logger.error('Failed to save calculation transaction', {
            error: error.message,
            jobId: job.job_id,
            stack: error.stack
        });
        throw error;
    } finally {
        client.release();
    }
}

export async function getCalculationJob(jobId) {
    const query = `
        SELECT * FROM calculation_jobs
        WHERE job_id = $1
    `;

    try {
        const result = await pgPool.query(query, [jobId]);
        return result.rows[0] || null;
    } catch (error) {
        logger.error('Failed to fetch calculation job', {
            error: error.message,
            jobId
        });
        throw error;
    }
}

export async function getCalculationResults(jobId, options = {}) {
    const { page = 1, limit = 100 } = options;
    const offset = (page - 1) * limit;

    try {
        // Get total count
        const countResult = await pgPool.query(
            'SELECT COUNT(*) FROM calculation_results WHERE job_id = $1',
            [jobId]
        );
        const total = parseInt(countResult.rows[0].count);

        // Get paginated results
        const dataResult = await pgPool.query(`
            SELECT * FROM calculation_results
            WHERE job_id = $1
            ORDER BY step_order ASC
            LIMIT $2 OFFSET $3
        `, [jobId, limit, offset]);

        return {
            total,
            data: dataResult.rows
        };

    } catch (error) {
        logger.error('Failed to fetch calculation results', {
            error: error.message,
            jobId
        });
        throw error;
    }
}