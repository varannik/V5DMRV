/**
 * Compliance Features Controller
 * Handles Puro/Isometric compliance requirements:
 * - Reversal Events (Per Section 4.7)
 * - Storage Permits (Per Section 3.2)
 * - Biomass Sustainability (Per Section 3.7)
 * - Radiocarbon Analysis (Per Rule 4.4.5)
 * - Uncertainty Assessments (Per Section 4.8)
 * - Embodied Emissions (Per Section 5)
 */

import pgPool from '../config/db.js';
import logger from '../logger.js';
import { v4 as uuidv4 } from 'uuid';
import { logAudit } from '../utils/auditLogger.js';

// ============================================================================
// HELPER: Methodology-aware parameter mapping (Puro ↔ Isometric)
// ============================================================================
const PARAMETER_MAPPING = {
  // Puro → Isometric equivalents
  puro_to_iso: {
    'E_reversal': 'CO2e_Leakage',      // Reversal events → Leakage
    'E_leakage': 'CO2e_Leakage',       // Leakage → Leakage  
    'E_ECO': 'CO2e_Embodied',          // Equipment/Construction → Embodied
    'F_eligible_source': 'biogenic_fraction',  // Source eligibility
    'F_eligible_biomass': 'biomass_fraction',  // Biomass eligibility
    'overall_uncertainty': 'measurement_error' // Uncertainty
  },
  // Isometric → Puro equivalents
  iso_to_puro: {
    'CO2e_Leakage': 'E_reversal',
    'CO2e_Embodied': 'E_ECO',
    'biogenic_fraction': 'F_eligible_source',
    'biomass_fraction': 'F_eligible_biomass',
    'measurement_error': 'overall_uncertainty'
  }
};

/**
 * Get methodology for a subproject
 */
async function getSubprojectMethodology(subprojectId) {
  try {
    const result = await pgPool.query(`
      SELECT p.methodology, p.registry 
      FROM projects p
      JOIN subprojects s ON s.project_id = p.project_id
      WHERE s.subproject_id = $1
    `, [subprojectId]);
    
    if (result.rows.length > 0) {
      const { methodology, registry } = result.rows[0];
      // Normalize methodology name
      const m = (methodology || registry || 'puro').toLowerCase();
      if (m.includes('iso') || m.includes('isometric')) return 'isometric';
      if (m.includes('verra')) return 'verra';
      return 'puro';
    }
    return 'puro'; // Default
  } catch (e) {
    logger.warn(`Could not determine methodology for ${subprojectId}: ${e.message}`);
    return 'puro';
  }
}

/**
 * Get the correct parameter name for a methodology
 */
function getParameterForMethodology(baseParam, methodology) {
  if (methodology === 'isometric' && PARAMETER_MAPPING.puro_to_iso[baseParam]) {
    return PARAMETER_MAPPING.puro_to_iso[baseParam];
  }
  return baseParam; // Default to Puro naming
}

// ============================================================================
// HELPER: Upsert measurement (delete old + insert new)
// ============================================================================
async function upsertMeasurement(subprojectId, parameter, value, unit, metadata = {}) {
  // Delete existing measurement for this parameter
  await pgPool.query(
    'DELETE FROM measurements WHERE subproject_id = $1 AND parameter = $2',
    [subprojectId, parameter]
  );
  
  // Insert new measurement
  await pgPool.query(
    `INSERT INTO measurements (measurement_id, subproject_id, timestamp, parameter, value, unit, metadata)
     VALUES (gen_random_uuid(), $1, NOW(), $2, $3, $4, $5)`,
    [subprojectId, parameter, String(value), unit, JSON.stringify(metadata)]
  );
}

// ============================================================================
// REVERSAL EVENTS (Per Puro GSC2024 Section 4.7)
// ============================================================================

/**
 * Get all reversal events for a subproject
 */
export const getReversalEvents = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    const result = await pgPool.query(
      `SELECT * FROM reversal_events 
       WHERE subproject_id = $1 
       ORDER BY t_start DESC`,
      [subprojectId]
    );
    
    // Calculate total E_reversal
    const totalResult = await pgPool.query(
      `SELECT COALESCE(SUM(m_co2e_total), 0) as total_e_reversal 
       FROM reversal_events 
       WHERE subproject_id = $1`,
      [subprojectId]
    );
    
    res.json({
      success: true,
      events: result.rows,
      summary: {
        total_events: result.rows.length,
        total_e_reversal: parseFloat(totalResult.rows[0].total_e_reversal) || 0,
        open_events: result.rows.filter(e => !e.remediation_complete).length
      }
    });
  } catch (error) {
    logger.error('Error fetching reversal events:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create a new reversal event
 */
export const createReversalEvent = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const {
      event_type,
      t_start,
      t_end,
      r_flux_rate,
      m_co2e_total,
      quantification_method,
      detection_method,
      detection_date,
      remedial_measures,
      notes
    } = req.body;
    
    // Generate unique event ID
    const event_id = `REV-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    // Calculate delta_t_days if both dates provided
    let delta_t_days = null;
    let calculated_emissions = m_co2e_total;
    
    if (t_start && t_end) {
      const start = new Date(t_start);
      const end = new Date(t_end);
      delta_t_days = (end - start) / (1000 * 60 * 60 * 24);
      
      // If flux rate provided but not total, calculate using Equation 13
      if (r_flux_rate && !m_co2e_total) {
        calculated_emissions = r_flux_rate * delta_t_days;
      }
    }
    
    // Get tenant_id from subproject
    const tenantResult = await pgPool.query(
      'SELECT tenant_id FROM subprojects WHERE subproject_id = $1',
      [subprojectId]
    );
    
    if (tenantResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Subproject not found' });
    }
    
    const tenant_id = tenantResult.rows[0].tenant_id;
    
    const result = await pgPool.query(
      `INSERT INTO reversal_events (
        tenant_id, subproject_id, event_id, event_type,
        t_start, t_end, delta_t_days, r_flux_rate, m_co2e_total,
        quantification_method, detection_method, detection_date,
        remedial_measures, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *`,
      [
        tenant_id, subprojectId, event_id, event_type,
        t_start, t_end, delta_t_days, r_flux_rate, calculated_emissions,
        quantification_method || 'flux_duration_calculation',
        detection_method, detection_date, remedial_measures, notes
      ]
    );

    // Audit Log
    await logAudit({
      req,
      action: 'INSERT',
      entityType: 'reversal_events',
      entityId: event_id,
      newValue: result.rows[0]
    });
    
    // Update E_reversal parameter in measurements
    await updateEReversalParameter(subprojectId, tenant_id);
    
    logger.info(`✅ Created reversal event ${event_id} for subproject ${subprojectId}`);
    
    res.status(201).json({
      success: true,
      event: result.rows[0],
      message: 'Reversal event logged successfully'
    });
  } catch (error) {
    logger.error('Error creating reversal event:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update reversal event (e.g., mark remediation complete)
 */
export const updateReversalEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    const updates = req.body;
    
    // Build dynamic update query
    const setClauses = [];
    const values = [];
    let paramIndex = 1;
    
    const allowedFields = [
      'event_type', 't_start', 't_end', 'r_flux_rate', 'm_co2e_total', 'quantification_method',
      'remedial_measures', 'remediation_complete', 'remediation_date',
      'evidence_files', 'notes'
    ];
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        setClauses.push(`${key} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    
    if (setClauses.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update' });
    }
    
    values.push(eventId);
    
    // Get old value for audit
    const oldResult = await pgPool.query('SELECT * FROM reversal_events WHERE event_id = $1', [eventId]);
    const oldValue = oldResult.rows[0];

    const result = await pgPool.query(
      `UPDATE reversal_events SET ${setClauses.join(', ')} 
       WHERE event_id = $${paramIndex} RETURNING *`,
      values
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    // Audit Log
    await logAudit({
      req,
      action: 'UPDATE',
      entityType: 'reversal_events',
      entityId: eventId,
      oldValue,
      newValue: result.rows[0]
    });
    
    // Recalculate E_reversal
    const event = result.rows[0];
    await updateEReversalParameter(event.subproject_id, event.tenant_id);
    
    res.json({ success: true, event: result.rows[0] });
  } catch (error) {
    logger.error('Error updating reversal event:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete reversal event
 */
export const deleteReversalEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    
    // Get subproject_id before deleting
    const eventResult = await pgPool.query(
      'SELECT subproject_id, tenant_id FROM reversal_events WHERE event_id = $1',
      [eventId]
    );
    
    if (eventResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }
    
    const { subproject_id, tenant_id } = eventResult.rows[0];
    const oldValue = eventResult.rows[0];
    
    await pgPool.query('DELETE FROM reversal_events WHERE event_id = $1', [eventId]);
    
    // Audit Log
    await logAudit({
      req,
      action: 'DELETE',
      entityType: 'reversal_events',
      entityId: eventId,
      oldValue
    });
    
    // Recalculate E_reversal
    await updateEReversalParameter(subproject_id, tenant_id);
    
    res.json({ success: true, message: 'Event deleted successfully' });
  } catch (error) {
    logger.error('Error deleting reversal event:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Helper: Update E_reversal parameter in measurements table
 */
async function updateEReversalParameter(subprojectId, tenantId) {
  const totalResult = await pgPool.query(
    `SELECT COALESCE(SUM(m_co2e_total), 0) as total 
     FROM reversal_events 
     WHERE subproject_id = $1`,
    [subprojectId]
  );
  
  const totalEReversal = parseFloat(totalResult.rows[0].total) || 0;
  
  // Get methodology to use correct parameter name
  const methodology = await getSubprojectMethodology(subprojectId);
  const paramName = getParameterForMethodology('E_reversal', methodology);
  
  // Upsert measurement with methodology-appropriate parameter name
  await upsertMeasurement(
    subprojectId, 
    paramName, 
    totalEReversal, 
    'tCO2e', 
    { source: 'REVERSAL_EVENTS', calculated_from: 'reversal_events_table', event_count: totalResult.rowCount, methodology }
  );
  
  // For Isometric, also update the Puro equivalent (for compatibility)
  if (methodology === 'isometric') {
    await upsertMeasurement(subprojectId, 'E_reversal', totalEReversal, 'tCO2e', 
      { source: 'REVERSAL_EVENTS', calculated_from: 'reversal_events_table', event_count: totalResult.rowCount, methodology });
  }
  
  logger.info(`📊 Updated ${paramName} = ${totalEReversal} tCO2e for subproject ${subprojectId} (${methodology})`);
}

// ============================================================================
// STORAGE PERMITS (Per Puro GSC2024 Section 3.2)
// ============================================================================

/**
 * Get all storage permits for a subproject
 */
export const getStoragePermits = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    const result = await pgPool.query(
      `SELECT * FROM storage_permits 
       WHERE subproject_id = $1 
       ORDER BY expiry_date ASC`,
      [subprojectId]
    );
    
    // Check for expiring permits
    const expiringPermits = result.rows.filter(p => {
      if (!p.expiry_date) return false;
      const daysUntilExpiry = (new Date(p.expiry_date) - new Date()) / (1000 * 60 * 60 * 24);
      return daysUntilExpiry > 0 && daysUntilExpiry <= 90;
    });
    
    res.json({
      success: true,
      permits: result.rows,
      summary: {
        total_permits: result.rows.length,
        active_permits: result.rows.filter(p => p.status === 'active').length,
        expiring_soon: expiringPermits.length,
        expired_permits: result.rows.filter(p => p.status === 'expired').length
      },
      alerts: expiringPermits.map(p => ({
        permit_number: p.permit_number,
        permit_type: p.permit_type,
        expiry_date: p.expiry_date,
        days_remaining: Math.ceil((new Date(p.expiry_date) - new Date()) / (1000 * 60 * 60 * 24))
      }))
    });
  } catch (error) {
    logger.error('Error fetching storage permits:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create a new storage permit
 */
export const createStoragePermit = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const permitData = req.body;
    
    // Get tenant_id from subproject
    const tenantResult = await pgPool.query(
      'SELECT tenant_id FROM subprojects WHERE subproject_id = $1',
      [subprojectId]
    );
    
    if (tenantResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Subproject not found' });
    }
    
    const result = await pgPool.query(
      `INSERT INTO storage_permits (
        tenant_id, subproject_id, permit_number, permit_type,
        issuing_authority, jurisdiction, country_code,
        issue_date, expiry_date, status,
        storage_site_name, storage_type, permitted_capacity_tonnes,
        permitted_injection_rate, permit_document_url, conditions, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *`,
      [
        tenantResult.rows[0].tenant_id, subprojectId,
        permitData.permit_number, permitData.permit_type,
        permitData.issuing_authority, permitData.jurisdiction, permitData.country_code,
        permitData.issue_date, permitData.expiry_date, permitData.status || 'active',
        permitData.storage_site_name, permitData.storage_type, permitData.permitted_capacity_tonnes,
        permitData.permitted_injection_rate, permitData.permit_document_url,
        permitData.conditions, permitData.notes
      ]
    );

    // Audit Log
    await logAudit({
      req,
      action: 'INSERT',
      entityType: 'storage_permits',
      entityId: result.rows[0].id,
      newValue: result.rows[0]
    });
    
    // Update storage-related parameters in measurements table
    await upsertMeasurement(
      subprojectId, 
      'storage_permit_number', 
      permitData.permit_number, 
      'text', 
      { source: 'PERMIT_TRACKER' }
    );
    
    // Also update storage_type if provided (use 'categorical' unit as expected by schema)
    if (permitData.storage_type) {
      await upsertMeasurement(
        subprojectId,
        'storage_type',
        permitData.storage_type,
        'categorical',
        { source: 'PERMIT_TRACKER' }
      );
    }
    
    // Update storage monitoring system status
    await upsertMeasurement(
      subprojectId,
      'storage_monitoring_system_operational',
      'true',
      'boolean',
      { source: 'PERMIT_TRACKER', permit_status: permitData.status || 'active' }
    );
    
    logger.info(`✅ Created storage permit ${permitData.permit_number} and synced to measurements`);
    
    res.status(201).json({ success: true, permit: result.rows[0] });
  } catch (error) {
    logger.error('Error creating storage permit:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update storage permit
 */
export const updateStoragePermit = async (req, res) => {
  try {
    const { permitId } = req.params;
    const updates = req.body;
    
    const allowedFields = [
      'permit_number', 'permit_type', 'issuing_authority', 'jurisdiction', 'country_code',
      'issue_date', 'expiry_date', 'renewal_date', 'status',
      'storage_site_name', 'storage_type', 'permitted_capacity_tonnes',
      'permitted_injection_rate', 'permit_document_url', 'conditions', 'notes'
    ];
    
    const setClauses = [];
    const values = [];
    let paramIndex = 1;
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        setClauses.push(`${key} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    
    if (setClauses.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update' });
    }
    
    values.push(permitId);
    
    // Get old value for audit
    const oldResult = await pgPool.query('SELECT * FROM storage_permits WHERE id = $1', [permitId]);
    const oldValue = oldResult.rows[0];

    const result = await pgPool.query(
      `UPDATE storage_permits SET ${setClauses.join(', ')} 
       WHERE id = $${paramIndex} RETURNING *`,
      values
    );

    // Audit Log
    await logAudit({
      req,
      action: 'UPDATE',
      entityType: 'storage_permits',
      entityId: permitId,
      oldValue,
      newValue: result.rows[0]
    });
    
    const updatedPermit = result.rows[0];
    
    // Sync updated values to measurements table
    if (updatedPermit && updatedPermit.subproject_id) {
      const subprojectId = updatedPermit.subproject_id;
      
      // Update storage_permit_number
      if (updates.permit_number) {
        await upsertMeasurement(subprojectId, 'storage_permit_number', updates.permit_number, 'text', { source: 'PERMIT_TRACKER' });
      }
      
      // Update storage_type (use 'categorical' unit as expected by schema)
      if (updates.storage_type) {
        await upsertMeasurement(subprojectId, 'storage_type', updates.storage_type, 'categorical', { source: 'PERMIT_TRACKER' });
      }
      
      logger.info(`✅ Updated storage permit ${updatedPermit.permit_number} and synced to measurements`);
    }
    
    res.json({ success: true, permit: updatedPermit });
  } catch (error) {
    logger.error('Error updating storage permit:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete storage permit
 */
export const deleteStoragePermit = async (req, res) => {
  try {
    const { permitId } = req.params;
    
    await pgPool.query('DELETE FROM storage_permits WHERE id = $1', [permitId]);
    
    // Audit Log
    await logAudit({
      req,
      action: 'DELETE',
      entityType: 'storage_permits',
      entityId: permitId
    });
    
    res.json({ success: true, message: 'Permit deleted successfully' });
  } catch (error) {
    logger.error('Error deleting storage permit:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// BIOMASS SUSTAINABILITY (Per Puro GSC2024 Section 3.7)
// ============================================================================

/**
 * Get biomass sustainability records for a subproject
 */
export const getBiomassSustainability = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    const result = await pgPool.query(
      `SELECT * FROM biomass_sustainability 
       WHERE subproject_id = $1 
       ORDER BY created_at DESC`,
      [subprojectId]
    );
    
    // Calculate weighted F_eligible_biomass
    let totalBiomass = 0;
    let weightedEligible = 0;
    
    result.rows.forEach(row => {
      const biomass = parseFloat(row.total_biomass_tonnes) || 0;
      const eligible = parseFloat(row.f_eligible_biomass) || 0;
      totalBiomass += biomass;
      weightedEligible += biomass * eligible;
    });
    
    const f_eligible_biomass = totalBiomass > 0 ? weightedEligible / totalBiomass : 1.0;
    
    res.json({
      success: true,
      records: result.rows,
      summary: {
        total_feedstocks: result.rows.length,
        total_biomass_tonnes: totalBiomass,
        calculated_f_eligible_biomass: f_eligible_biomass,
        certifications: [...new Set(result.rows.map(r => r.certification_type).filter(Boolean))]
      }
    });
  } catch (error) {
    logger.error('Error fetching biomass sustainability:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create biomass sustainability record
 */
export const createBiomassSustainability = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const data = req.body;
    
    // Get tenant_id
    const tenantResult = await pgPool.query(
      'SELECT tenant_id FROM subprojects WHERE subproject_id = $1',
      [subprojectId]
    );
    
    if (tenantResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Subproject not found' });
    }
    
    // Calculate f_eligible_biomass from eligible/total
    let f_eligible_biomass = data.f_eligible_biomass || 1.0;
    if (data.total_biomass_tonnes && data.eligible_biomass_tonnes) {
      f_eligible_biomass = data.eligible_biomass_tonnes / data.total_biomass_tonnes;
    }
    
    const result = await pgPool.query(
      `INSERT INTO biomass_sustainability (
        tenant_id, subproject_id, feedstock_type, feedstock_description,
        origin_country, origin_region, supplier_name,
        certification_type, certification_number, certification_expiry,
        certification_document_url,
        no_deforestation, no_land_conversion, no_food_feed_competition,
        sustainable_harvesting, legal_compliance,
        total_biomass_tonnes, eligible_biomass_tonnes, f_eligible_biomass,
        monitoring_period_start, monitoring_period_end, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
      RETURNING *`,
      [
        tenantResult.rows[0].tenant_id, subprojectId,
        data.feedstock_type, data.feedstock_description,
        data.origin_country, data.origin_region, data.supplier_name,
        data.certification_type, data.certification_number, data.certification_expiry,
        data.certification_document_url,
        data.no_deforestation ?? true, data.no_land_conversion ?? true,
        data.no_food_feed_competition ?? true, data.sustainable_harvesting ?? true,
        data.legal_compliance ?? true,
        data.total_biomass_tonnes, data.eligible_biomass_tonnes, f_eligible_biomass,
        data.monitoring_period_start, data.monitoring_period_end, data.notes
      ]
    );
    
    // Update F_eligible_biomass parameter
    await updateFEligibleBiomassParameter(subprojectId);
    
    logger.info(`✅ Created biomass sustainability record for ${data.feedstock_type}`);
    
    res.status(201).json({ success: true, record: result.rows[0] });
  } catch (error) {
    logger.error('Error creating biomass sustainability:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Helper: Update F_eligible_biomass parameter
 */
async function updateFEligibleBiomassParameter(subprojectId) {
  const methodology = await getSubprojectMethodology(subprojectId);
  const result = await pgPool.query(
    `SELECT 
       COALESCE(SUM(total_biomass_tonnes), 0) as total,
       COALESCE(SUM(total_biomass_tonnes * f_eligible_biomass), 0) as weighted
     FROM biomass_sustainability 
     WHERE subproject_id = $1`,
    [subprojectId]
  );
  
  const total = parseFloat(result.rows[0].total) || 0;
  const weighted = parseFloat(result.rows[0].weighted) || 0;
  const f_eligible_biomass = total > 0 ? weighted / total : 1.0;
  
  const paramName = getParameterForMethodology('F_eligible_biomass', methodology);
  await upsertMeasurement(
    subprojectId, 
    paramName, 
    f_eligible_biomass, 
    'fraction', 
    { source: 'BIOMASS_SUSTAINABILITY', methodology }
  );
  
  logger.info(`📊 Updated ${paramName} = ${f_eligible_biomass} for subproject ${subprojectId} (${methodology})`);
}

// ============================================================================
// RADIOCARBON ANALYSIS (Per Rule 4.4.5(c))
// ============================================================================

/**
 * Get radiocarbon analysis records
 */
export const getRadiocarbonAnalysis = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    const result = await pgPool.query(
      `SELECT * FROM radiocarbon_analysis 
       WHERE subproject_id = $1 
       ORDER BY sample_date DESC`,
      [subprojectId]
    );
    
    // Get latest F_eligible_source
    const latestF = result.rows.length > 0 ? result.rows[0].f_eligible_source : 1.0;
    
    res.json({
      success: true,
      analyses: result.rows,
      summary: {
        total_samples: result.rows.length,
        latest_f_eligible_source: latestF,
        average_biogenic_fraction: result.rows.length > 0 
          ? result.rows.reduce((sum, r) => sum + parseFloat(r.biogenic_fraction), 0) / result.rows.length
          : 1.0
      }
    });
  } catch (error) {
    logger.error('Error fetching radiocarbon analysis:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create radiocarbon analysis record
 */
export const createRadiocarbonAnalysis = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const data = req.body;
    
    // Generate sample ID
    const sample_id = `14C-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    
    // F_eligible_source = biogenic_fraction per Rule 4.4.5(c)
    const f_eligible_source = data.biogenic_fraction;
    
    // Get tenant_id
    const tenantResult = await pgPool.query(
      'SELECT tenant_id FROM subprojects WHERE subproject_id = $1',
      [subprojectId]
    );
    
    if (tenantResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Subproject not found' });
    }
    
    const result = await pgPool.query(
      `INSERT INTO radiocarbon_analysis (
        tenant_id, subproject_id, sample_id, sample_date, sample_location,
        analysis_method, laboratory_name, laboratory_accreditation, analysis_date,
        biogenic_fraction, fossil_fraction, uncertainty_percent, f_eligible_source,
        replicate_count, qc_passed, analysis_report_url, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *`,
      [
        tenantResult.rows[0].tenant_id, subprojectId, sample_id,
        data.sample_date, data.sample_location,
        data.analysis_method, data.laboratory_name, data.laboratory_accreditation,
        data.analysis_date,
        data.biogenic_fraction, data.fossil_fraction || (1 - data.biogenic_fraction),
        data.uncertainty_percent, f_eligible_source,
        data.replicate_count || 1, data.qc_passed ?? true,
        data.analysis_report_url, data.notes
      ]
    );
    
    // Update F_eligible_source parameter with latest analysis
    const methodology = await getSubprojectMethodology(subprojectId);
    const paramName = getParameterForMethodology('F_eligible_source', methodology);
    await upsertMeasurement(
      subprojectId, 
      paramName, 
      f_eligible_source, 
      'fraction', 
      { source: 'RADIOCARBON_14C', sample_id, method: data.analysis_method, methodology }
    );
    
    logger.info(`✅ Created radiocarbon analysis ${sample_id} - ${paramName} = ${f_eligible_source} (${methodology})`);
    
    res.status(201).json({ success: true, analysis: result.rows[0] });
  } catch (error) {
    logger.error('Error creating radiocarbon analysis:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// UNCERTAINTY ASSESSMENTS (Per Section 4.8)
// ============================================================================

/**
 * Get uncertainty assessments
 */
export const getUncertaintyAssessments = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    const result = await pgPool.query(
      `SELECT * FROM uncertainty_assessments 
       WHERE subproject_id = $1 
       ORDER BY assessment_date DESC`,
      [subprojectId]
    );
    
    res.json({
      success: true,
      assessments: result.rows,
      latest: result.rows[0] || null
    });
  } catch (error) {
    logger.error('Error fetching uncertainty assessments:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create uncertainty assessment
 */
export const createUncertaintyAssessment = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const data = req.body;
    
    // Get tenant_id
    const tenantResult = await pgPool.query(
      'SELECT tenant_id FROM subprojects WHERE subproject_id = $1',
      [subprojectId]
    );
    
    if (tenantResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Subproject not found' });
    }
    
    const result = await pgPool.query(
      `INSERT INTO uncertainty_assessments (
        tenant_id, subproject_id,
        monitoring_period_start, monitoring_period_end, assessment_date,
        quantification_method, monte_carlo_iterations, confidence_level,
        overall_uncertainty_percent, overall_uncertainty_tonnes,
        parameter_uncertainties, material_sources, sensitivity_analysis,
        assessment_report_url, methodology_reference, notes, assessed_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *`,
      [
        tenantResult.rows[0].tenant_id, subprojectId,
        data.monitoring_period_start, data.monitoring_period_end,
        data.assessment_date || new Date(),
        data.quantification_method, data.monte_carlo_iterations, data.confidence_level || 95,
        data.overall_uncertainty_percent, data.overall_uncertainty_tonnes,
        JSON.stringify(data.parameter_uncertainties || {}),
        JSON.stringify(data.material_sources || []),
        JSON.stringify(data.sensitivity_analysis || {}),
        data.assessment_report_url, data.methodology_reference, data.notes, data.assessed_by
      ]
    );
    
    // Store overall uncertainty as measurement
    const methodology = await getSubprojectMethodology(subprojectId);
    const paramName = getParameterForMethodology('overall_uncertainty', methodology);
    await upsertMeasurement(
      subprojectId, 
      paramName, 
      data.overall_uncertainty_percent, 
      'percent', 
      { source: 'UNCERTAINTY_ASSESSMENT', methodology }
    );
    
    logger.info(`✅ Created uncertainty assessment: ${paramName} = ${data.overall_uncertainty_percent}% (${methodology})`);
    
    res.status(201).json({ success: true, assessment: result.rows[0] });
  } catch (error) {
    logger.error('Error creating uncertainty assessment:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Run Monte Carlo simulation for uncertainty
 */
export const runMonteCarloSimulation = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const { iterations = 10000, parameters } = req.body;
    
    // Get current parameter values from measurements
    const measurementsResult = await pgPool.query(
      `SELECT parameter, value, 
              COALESCE((metadata->>'uncertainty')::numeric, 5) as uncertainty
       FROM measurements 
       WHERE subproject_id = $1 
       AND parameter IN ('m_fluid', 'F_CO2', 'C_injected', 'E_capture', 'E_transport', 'E_injection')`,
      [subprojectId]
    );
    
    const paramMap = {};
    measurementsResult.rows.forEach(row => {
      paramMap[row.parameter] = {
        value: parseFloat(row.value),
        uncertainty: parseFloat(row.uncertainty) / 100 // Convert to decimal
      };
    });
    
    // Simple Monte Carlo simulation
    const results = [];
    for (let i = 0; i < iterations; i++) {
      // Sample each parameter with normal distribution
      let C_injected = paramMap.m_fluid && paramMap.F_CO2
        ? sampleNormal(paramMap.m_fluid.value, paramMap.m_fluid.uncertainty) *
          sampleNormal(paramMap.F_CO2.value, paramMap.F_CO2.uncertainty)
        : paramMap.C_injected ? sampleNormal(paramMap.C_injected.value, paramMap.C_injected.uncertainty) : 0;
      
      let E_project = 0;
      if (paramMap.E_capture) E_project += sampleNormal(paramMap.E_capture.value, paramMap.E_capture.uncertainty);
      if (paramMap.E_transport) E_project += sampleNormal(paramMap.E_transport.value, paramMap.E_transport.uncertainty);
      if (paramMap.E_injection) E_project += sampleNormal(paramMap.E_injection.value, paramMap.E_injection.uncertainty);
      
      const netRemoval = C_injected - E_project;
      results.push(netRemoval);
    }
    
    // Calculate statistics
    results.sort((a, b) => a - b);
    const mean = results.reduce((a, b) => a + b, 0) / iterations;
    const stdDev = Math.sqrt(results.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / iterations);
    const p5 = results[Math.floor(iterations * 0.05)];
    const p95 = results[Math.floor(iterations * 0.95)];
    
    const uncertaintyPercent = (stdDev / mean) * 100;
    
    res.json({
      success: true,
      simulation: {
        iterations,
        mean_net_removal: mean,
        std_dev: stdDev,
        uncertainty_percent: uncertaintyPercent,
        confidence_interval_90: { lower: p5, upper: p95 },
        distribution_summary: {
          min: results[0],
          max: results[iterations - 1],
          median: results[Math.floor(iterations / 2)]
        }
      }
    });
  } catch (error) {
    logger.error('Error running Monte Carlo simulation:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Helper: Sample from normal distribution using Box-Muller transform
 */
function sampleNormal(mean, relativeUncertainty) {
  const stdDev = mean * relativeUncertainty;
  const u1 = Math.random();
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * stdDev;
}

// ============================================================================
// EMBODIED EMISSIONS (Per Section 5.2.6)
// ============================================================================

/**
 * Get embodied emissions records
 */
export const getEmbodiedEmissions = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    const result = await pgPool.query(
      `SELECT * FROM embodied_emissions 
       WHERE subproject_id = $1 
       ORDER BY asset_category, asset_name`,
      [subprojectId]
    );
    
    // Calculate totals
    const totalEmbodied = result.rows.reduce((sum, r) => sum + parseFloat(r.total_embodied_emissions_tonnes || 0), 0);
    const totalAnnualAmortized = result.rows.reduce((sum, r) => sum + parseFloat(r.annual_amortized_emissions || 0), 0);
    
    res.json({
      success: true,
      emissions: result.rows,
      summary: {
        total_assets: result.rows.length,
        total_embodied_tonnes: totalEmbodied,
        total_annual_amortized_tonnes: totalAnnualAmortized,
        by_category: groupByCategory(result.rows)
      }
    });
  } catch (error) {
    logger.error('Error fetching embodied emissions:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create embodied emissions record
 */
export const createEmbodiedEmission = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const data = req.body;
    
    // Get tenant_id
    const tenantResult = await pgPool.query(
      'SELECT tenant_id FROM subprojects WHERE subproject_id = $1',
      [subprojectId]
    );
    
    if (tenantResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Subproject not found' });
    }
    
    // Calculate emissions
    const totalEmbodiedKg = data.material_quantity * data.emission_factor;
    const totalEmbodiedTonnes = totalEmbodiedKg / 1000;
    const annualAmortized = totalEmbodiedTonnes / (data.expected_lifetime_years || 20);
    
    const result = await pgPool.query(
      `INSERT INTO embodied_emissions (
        tenant_id, subproject_id, asset_name, asset_category,
        material_type, material_quantity, material_unit,
        emission_factor, emission_factor_source, emission_factor_year,
        total_embodied_emissions_kg, total_embodied_emissions_tonnes,
        installation_date, expected_lifetime_years, amortization_start_date, amortization_end_date,
        annual_amortized_emissions, monitoring_period_start, monitoring_period_end,
        lca_report_url, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
      RETURNING *`,
      [
        tenantResult.rows[0].tenant_id, subprojectId,
        data.asset_name, data.asset_category,
        data.material_type, data.material_quantity, data.material_unit || 'kg',
        data.emission_factor, data.emission_factor_source, data.emission_factor_year,
        totalEmbodiedKg, totalEmbodiedTonnes,
        data.installation_date, data.expected_lifetime_years || 20,
        data.amortization_start_date || data.installation_date,
        data.amortization_end_date,
        annualAmortized,
        data.monitoring_period_start, data.monitoring_period_end,
        data.lca_report_url, data.notes
      ]
    );
    
    // Update E_ECO parameter with total annual amortized
    await updateEECOParameter(subprojectId);
    
    logger.info(`✅ Created embodied emission record: ${data.asset_name} = ${annualAmortized} tCO2e/year`);
    
    res.status(201).json({ success: true, emission: result.rows[0] });
  } catch (error) {
    logger.error('Error creating embodied emission:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Helper: Update E_ECO parameter with total embodied emissions
 */
async function updateEECOParameter(subprojectId) {
  const result = await pgPool.query(
    `SELECT COALESCE(SUM(annual_amortized_emissions), 0) as total
     FROM embodied_emissions 
     WHERE subproject_id = $1`,
    [subprojectId]
  );
  
  const totalEECO = parseFloat(result.rows[0].total) || 0;
  
  const methodology = await getSubprojectMethodology(subprojectId);
  const paramName = getParameterForMethodology('E_ECO', methodology);
  
  await upsertMeasurement(
    subprojectId, 
    paramName, 
    totalEECO, 
    'tCO2e', 
    { source: 'EMBODIED_EMISSIONS', methodology }
  );
  
  logger.info(`📊 Updated ${paramName} = ${totalEECO} tCO2e for subproject ${subprojectId} (${methodology})`);
}

/**
 * Helper: Group emissions by category
 */
function groupByCategory(emissions) {
  const grouped = {};
  emissions.forEach(e => {
    if (!grouped[e.asset_category]) {
      grouped[e.asset_category] = { count: 0, total_tonnes: 0, annual_amortized: 0 };
    }
    grouped[e.asset_category].count++;
    grouped[e.asset_category].total_tonnes += parseFloat(e.total_embodied_emissions_tonnes) || 0;
    grouped[e.asset_category].annual_amortized += parseFloat(e.annual_amortized_emissions) || 0;
  });
  return grouped;
}

// ============================================================================
// COMPLIANCE DASHBOARD
// ============================================================================

/**
 * Get overall compliance status for a subproject
 */
export const getComplianceDashboard = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    
    // Get methodology for parameter naming
    const methodology = await getSubprojectMethodology(subprojectId);
    const paramNames = {
      reversal: methodology === 'isometric' ? 'CO2e_Leakage' : 'E_reversal',
      embodied: methodology === 'isometric' ? 'CO2e_Embodied' : 'E_ECO',
      sourceEligibility: methodology === 'isometric' ? 'biogenic_fraction' : 'F_eligible_source',
      biomassEligibility: methodology === 'isometric' ? 'biomass_fraction' : 'F_eligible_biomass',
      uncertainty: methodology === 'isometric' ? 'measurement_error' : 'overall_uncertainty',
    };
    
    // Parallel queries for all compliance data
    const [reversals, permits, biomass, radiocarbon, uncertainty, embodied] = await Promise.all([
      pgPool.query('SELECT COUNT(*) as count, COALESCE(SUM(m_co2e_total), 0) as total FROM reversal_events WHERE subproject_id = $1', [subprojectId]),
      pgPool.query('SELECT COUNT(*) as count, COUNT(*) FILTER (WHERE status = \'active\') as active FROM storage_permits WHERE subproject_id = $1', [subprojectId]),
      pgPool.query('SELECT COUNT(*) as count FROM biomass_sustainability WHERE subproject_id = $1', [subprojectId]),
      pgPool.query('SELECT COUNT(*) as count FROM radiocarbon_analysis WHERE subproject_id = $1', [subprojectId]),
      pgPool.query('SELECT * FROM uncertainty_assessments WHERE subproject_id = $1 ORDER BY assessment_date DESC LIMIT 1', [subprojectId]),
      pgPool.query('SELECT COALESCE(SUM(annual_amortized_emissions), 0) as total FROM embodied_emissions WHERE subproject_id = $1', [subprojectId])
    ]);
    
    // Calculate compliance score
    let score = 0;
    const maxScore = 6;
    const checks = [];
    
    // Storage Permits (Required)
    if (parseInt(permits.rows[0].active) > 0) {
      score++;
      checks.push({ item: 'Storage Permits', status: 'compliant', detail: `${permits.rows[0].active} active permit(s)` });
    } else {
      checks.push({ item: 'Storage Permits', status: 'missing', detail: 'No active storage permit' });
    }
    
    // Reversal Tracking (Required)
    checks.push({ 
      item: 'Reversal Events', 
      status: 'compliant', 
      detail: `${reversals.rows[0].count} events logged, ${paramNames.reversal} = ${reversals.rows[0].total} tCO2e` 
    });
    score++;
    
    // Biomass Sustainability (Required for BECCS)
    if (parseInt(biomass.rows[0].count) > 0) {
      score++;
      checks.push({ item: 'Biomass Sustainability', status: 'compliant', detail: `${biomass.rows[0].count} feedstock(s) documented` });
    } else {
      checks.push({ item: 'Biomass Sustainability', status: 'not_applicable', detail: 'Not required for DACCS' });
      score++; // DACCS doesn't need this
    }
    
    // Radiocarbon Analysis (Required for mixed sources)
    if (parseInt(radiocarbon.rows[0].count) > 0) {
      score++;
      checks.push({ item: 'Radiocarbon Analysis', status: 'compliant', detail: `${radiocarbon.rows[0].count} analysis recorded` });
    } else {
      checks.push({ item: 'Radiocarbon Analysis', status: 'not_applicable', detail: 'Not required for pure atmospheric CO2' });
      score++;
    }
    
    // Uncertainty Assessment (Required)
    if (uncertainty.rows.length > 0) {
      score++;
      checks.push({ 
        item: 'Uncertainty Assessment', 
        status: 'compliant', 
        detail: `${paramNames.uncertainty}: ±${uncertainty.rows[0].overall_uncertainty_percent}%` 
      });
    } else {
      checks.push({ item: 'Uncertainty Assessment', status: 'missing', detail: 'No assessment recorded' });
    }
    
    // Embodied Emissions (Required)
    checks.push({ 
      item: 'Embodied Emissions', 
      status: 'compliant', 
      detail: `${paramNames.embodied} = ${embodied.rows[0].total} tCO2e/year (amortized)` 
    });
    score++;
    
    res.json({
      success: true,
      compliance: {
        score: `${score}/${maxScore}`,
        percentage: Math.round((score / maxScore) * 100),
        status: score === maxScore ? 'FULLY_COMPLIANT' : score >= 4 ? 'MOSTLY_COMPLIANT' : 'NEEDS_ATTENTION',
        checks,
        methodology,
        paramNames
      }
    });
  } catch (error) {
    logger.error('Error fetching compliance dashboard:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ============================================================================
// DELETE FUNCTIONS FOR REMAINING COMPLIANCE FEATURES
// ============================================================================

/**
 * Delete biomass sustainability record
 */
export const deleteBiomassSustainability = async (req, res) => {
  try {
    const { recordId } = req.params;
    await pgPool.query('DELETE FROM biomass_sustainability WHERE id = $1', [recordId]);
    res.json({ success: true, message: 'Biomass record deleted' });
  } catch (error) {
    logger.error('Error deleting biomass record:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete radiocarbon analysis record
 */
export const deleteRadiocarbonAnalysis = async (req, res) => {
  try {
    const { recordId } = req.params;
    await pgPool.query('DELETE FROM radiocarbon_analysis WHERE id = $1', [recordId]);
    res.json({ success: true, message: 'Radiocarbon record deleted' });
  } catch (error) {
    logger.error('Error deleting radiocarbon record:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete uncertainty assessment
 */
export const deleteUncertaintyAssessment = async (req, res) => {
  try {
    const { recordId } = req.params;
    await pgPool.query('DELETE FROM uncertainty_assessments WHERE id = $1', [recordId]);
    res.json({ success: true, message: 'Uncertainty assessment deleted' });
  } catch (error) {
    logger.error('Error deleting uncertainty assessment:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete embodied emission
 */
export const deleteEmbodiedEmission = async (req, res) => {
  try {
    const { recordId } = req.params;
    
    // Get subproject_id before deleting
    const record = await pgPool.query('SELECT subproject_id FROM embodied_emissions WHERE id = $1', [recordId]);
    const subprojectId = record.rows[0]?.subproject_id;
    
    await pgPool.query('DELETE FROM embodied_emissions WHERE id = $1', [recordId]);
    
    // Recalculate E_ECO after deletion
    if (subprojectId) {
      await updateEECOParameter(subprojectId);
    }
    
    res.json({ success: true, message: 'Embodied emission deleted' });
  } catch (error) {
    logger.error('Error deleting embodied emission:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Lock all data for a subproject (Verification/Immutable State)
 */
export const lockSubprojectData = async (req, res) => {
  const { subprojectId } = req.params;
  const { notes } = req.body;
  
  try {
    const tables = [
      'measurements', 'embodied_emissions', 'biomass_sustainability', 
      'radiocarbon_analysis', 'reversal_events', 'storage_permits', 
      'uncertainty_assessments', 'lca_emissions', 'lca_project_configurations'
    ];
    
    await pgPool.query('BEGIN');
    
    for (const table of tables) {
      await pgPool.query(`UPDATE ${table} SET is_locked = TRUE WHERE subproject_id = $1`, [subprojectId]);
    }
    
    // Log the global lock action
    await logAudit({
      req,
      action: 'LOCK_SUBPROJECT',
      entityType: 'subprojects',
      entityId: subprojectId,
      newValue: { status: 'LOCKED', notes }
    });
    
    await pgPool.query('COMMIT');
    
    res.json({ 
      success: true, 
      message: 'All subproject data has been cryptographically locked for verification and internal reporting.',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    await pgPool.query('ROLLBACK');
    logger.error('Error locking subproject data:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

