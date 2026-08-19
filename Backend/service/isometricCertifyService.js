/**
 * Isometric Certify Service
 * 
 * Orchestrates the full Certify API submission flow:
 * 1. Upload Sources (evidence documents)
 * 2. Create Datapoints (measurement values)
 * 3. Create Components (CO2e calculations from blueprints)
 * 4. Create Removals (net CO2 removal)
 * 5. Create GHG Statements (reporting period bundle)
 * 6. Submit for Verification
 * 
 * Also tracks all submitted entities in the database for traceability.
 */

import isometricClient from './isometricApiClient.js';
import { query } from '../config/dbConnection.js';
import logger from '../logger.js';
import {
  getIsometricCredentials,
  resolveForSubmission,
} from './registryCredentials.js';

class IsometricCertifyService {

  // ============================================================================
  // QUANTITY KIND RESOLUTION
  // ============================================================================

  /**
   * Resolve the correct Isometric quantity_kind and unit for a given LCA parameter name.
   * Isometric is strict about these values — using 'mass'/'kg' for CO2 emissions causes 422 errors.
   *
   * @param {string} paramName - Local parameter name (e.g. 'CO2e_Energy', 'E_released')
   * @param {string} localUnit - Local unit from LCA (e.g. 'tCO2e', 'kgCO2e', 'kWh')
   * @returns {{ quantity_kind: string, unit: string }}
   */
  _resolveQuantityKind(paramName, localUnit) {
    const name = (paramName || '').toLowerCase().replace(/[\s-]/g, '_');

    // Explicit per-parameter mapping (must match Isometric's accepted quantity_kinds)
    const PARAM_MAP = {
      // Carbon accounting results → mass_carbon with kgCO2e
      co2e_energy: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      co2e_transportation: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      co2e_embodied: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      co2e_leakage: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      co2e_misc: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      co2e_electricity_nonintensive: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      co2e_electricity_detailed: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      e_released: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      e_capture: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      e_transport: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      e_injection: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      e_leakage: { quantity_kind: 'mass_carbon', unit: 'kgCO2e' },
      co2_removed: { quantity_kind: 'mass_carbon', unit: 'tCO2e' },
      co2_stored: { quantity_kind: 'mass_carbon', unit: 'tCO2e' },
      net_co2_removal: { quantity_kind: 'mass_carbon', unit: 'tCO2e' },
      total_emissions: { quantity_kind: 'mass_carbon', unit: 'tCO2e' },
      c_injected: { quantity_kind: 'mass_carbon', unit: 'tCO2e' },
      c_stored: { quantity_kind: 'mass_carbon', unit: 'tCO2e' },
      // Mass / flow
      m_fluid: { quantity_kind: 'mass', unit: 'tonne' },
      v_fluid: { quantity_kind: 'volume', unit: 'm^3' },
      q_co2: { quantity_kind: 'volume_flow_rate', unit: 'm^3 / hour' },
      mass_feedstock: { quantity_kind: 'mass', unit: 'tonne' },
      feedstock_mass: { quantity_kind: 'mass', unit: 'tonne' },
      // Concentration
      f_co2: { quantity_kind: 'mass_fraction', unit: '%' },
      c_mean_inj: { quantity_kind: 'mass_fraction', unit: '%' },
      co2_purity: { quantity_kind: 'mass_fraction', unit: '%' },
      // Physical properties
      rho_co2: { quantity_kind: 'mass_density', unit: 'kg / m^3' },
      t_ref: { quantity_kind: 'temperature', unit: 'degC' },
      p_ref: { quantity_kind: 'pressure', unit: 'bar' },
      // Energy
      electricity_use: { quantity_kind: 'energy', unit: 'kWh' },
      lab_electricity_use: { quantity_kind: 'energy', unit: 'kWh' },
      // Distance
      distance: { quantity_kind: 'distance', unit: 'km' },
      sample_transport_distance: { quantity_kind: 'distance', unit: 'km' },
      staff_travel_distance: { quantity_kind: 'distance', unit: 'km' },
      // Efficiency / dimensionless
      net_removal_efficiency: { quantity_kind: 'percentage', unit: '%' },
      monitoring_hours: { quantity_kind: 'dimensionless', unit: 'dimensionless' },
    };

    // Check exact match
    if (PARAM_MAP[name]) return PARAM_MAP[name];

    // Heuristic fallbacks based on name patterns and unit
    if (name.includes('co2e') || name.includes('co2_') || name.startsWith('e_') || name.includes('emission') || name.includes('carbon')) {
      return { quantity_kind: 'mass_carbon', unit: 'kgCO2e' };
    }
    if (localUnit === 'kWh' || name.includes('energy') || name.includes('electricity')) {
      return { quantity_kind: 'energy', unit: 'kWh' };
    }
    if (localUnit === 'km' || name.includes('distance') || name.includes('travel')) {
      return { quantity_kind: 'distance', unit: 'km' };
    }
    if (localUnit === '%' || name.includes('purity') || name.includes('fraction') || name.includes('efficiency')) {
      return { quantity_kind: 'percentage', unit: '%' };
    }
    if (localUnit === 'tCO2e' || localUnit === 'kgCO2e' || localUnit === 'tCO2') {
      return { quantity_kind: 'mass_carbon', unit: 'kgCO2e' };
    }

    // Final fallback — mass_carbon/kgCO2e for LCA emissions (safest for Isometric)
    return { quantity_kind: 'mass_carbon', unit: 'kgCO2e' };
  }

  // ============================================================================
  // CREDENTIAL MANAGEMENT
  // ============================================================================

  /**
   * Ensure a tenants row exists before FK-bound inserts (credentials, mappings, …).
   * Covers the nil "default" UUID used when auth has no tenant, and orphan JWT tenant ids.
   */
  async ensureTenantExists(tenantId) {
    if (!tenantId) return;
    const industry =
      tenantId === '00000000-0000-0000-0000-000000000000'
        ? '__system_default__'
        : `tenant_${String(tenantId).replace(/-/g, '').slice(0, 24)}`;
    await query(
      `INSERT INTO tenants (tenant_id, industry, company_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id) DO NOTHING`,
      [tenantId, industry, 'Default Tenant'],
    );
  }

  /**
   * Save Isometric credentials for a tenant
   */
  async saveCredentials(tenantId, { accessToken, clientSecret, environment = 'sandbox', organisation, supplier }) {
    await this.ensureTenantExists(tenantId);
    const result = await query(
      `INSERT INTO isometric_credentials (tenant_id, environment, access_token, client_secret, organisation_id, organisation_name, supplier_id, last_verified_at, token_generated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT (tenant_id, environment) DO UPDATE SET
         access_token = $3, client_secret = $4, organisation_id = $5, organisation_name = $6,
         supplier_id = $7, last_verified_at = CURRENT_TIMESTAMP, token_generated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [tenantId, environment, accessToken, clientSecret, organisation?.id, organisation?.name, supplier?.id]
    );
    return result.rows[0];
  }

  /**
   * Get saved credentials for a tenant (delegates to shared registryCredentials).
   */
  async getCredentials(tenantId, environment = 'sandbox') {
    return getIsometricCredentials(tenantId, environment);
  }

  /**
   * Resolve credentials from DB for a tenant and apply them to the Certify HTTP client.
   */
  async resolveAndApplyCredentials(tenantId, environment) {
    return resolveForSubmission('isometric', tenantId, environment);
  }

  // ============================================================================
  // PROJECT MAPPING
  // ============================================================================

  /**
   * Map a local project to an Isometric project
   */
  async mapProject(tenantId, localProjectId, isometricProjectId, metadata = {}) {
    await this.ensureTenantExists(tenantId);
    const result = await query(
      `INSERT INTO isometric_project_mapping (tenant_id, local_project_id, isometric_project_id, isometric_project_name, isometric_project_status, isometric_pathway, isometric_supplier_id, metadata, last_synced_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
       ON CONFLICT (tenant_id, local_project_id) DO UPDATE SET
         isometric_project_id = $3, isometric_project_name = $4, isometric_project_status = $5,
         isometric_pathway = $6, isometric_supplier_id = $7, metadata = $8,
         last_synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        tenantId, localProjectId, isometricProjectId,
        metadata.name, metadata.status, metadata.pathway,
        metadata.supplierId, JSON.stringify(metadata),
      ]
    );
    return result.rows[0];
  }

  /**
   * Get Isometric project mapping for a local project
   */
  async getProjectMapping(tenantId, localProjectId) {
    const result = await query(
      `SELECT * FROM isometric_project_mapping WHERE tenant_id = $1 AND local_project_id = $2`,
      [tenantId, localProjectId]
    );
    return result.rows[0] || null;
  }

  /**
   * Get all project mappings for a tenant
   */
  async getAllProjectMappings(tenantId) {
    const result = await query(
      `SELECT * FROM isometric_project_mapping WHERE tenant_id = $1 ORDER BY local_project_id`,
      [tenantId]
    );
    return result.rows;
  }

  // ============================================================================
  // AUTO-LINK / MANUAL-LINK (Isometric-mirrored project create handshake)
  //
  // Because Isometric Certify's public API has no `POST /mrv/v0/projects`
  // (see Backend/docs/isometric-endpoint-matrix.md), MinRV creates the local
  // project in `pending_link` state and the user finishes creation on
  // Certify via deep link. These two methods bridge the records back:
  //   • tryAutoLinkPendingProject — fuzzy-match recent Certify projects.
  //   • manualLinkPendingProject  — fall back when auto-match is ambiguous.
  // Both call mapProject() so the rest of the Certify pipeline (sources,
  // datapoints, components, removals, GHG statements) "just works".
  // ============================================================================

  /** Cheap Levenshtein distance (≤16-char names → trivial cost). */
  _levenshtein(a, b) {
    if (a === b) return 0;
    const al = a.length, bl = b.length;
    if (!al) return bl;
    if (!bl) return al;
    const prev = new Array(bl + 1);
    const curr = new Array(bl + 1);
    for (let j = 0; j <= bl; j++) prev[j] = j;
    for (let i = 1; i <= al; i++) {
      curr[0] = i;
      for (let j = 1; j <= bl; j++) {
        const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= bl; j++) prev[j] = curr[j];
    }
    return prev[bl];
  }

  _normalizeName(s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  /**
   * Score a Certify candidate against a pending local project.
   *
   *   +60  exact (case/space-insensitive) name match
   *   +40  Levenshtein distance ≤ 3 (covers small typos)
   *   +25  pathway match
   *   +15  supplier match
   *   +20  created within the last 60 minutes
   *
   * Threshold: ≥ 70 with at least name OR pathway match → considered safe.
   */
  _scoreCandidate(local, cand) {
    let score = 0;
    const reasons = [];

    const ln = this._normalizeName(local.name);
    const cn = this._normalizeName(cand?.name);
    if (ln && cn) {
      if (ln === cn) {
        score += 60;
        reasons.push('name:exact');
      } else {
        const dist = this._levenshtein(ln, cn);
        if (dist <= 3) {
          score += 40;
          reasons.push(`name:lev<=3 (d=${dist})`);
        }
      }
    }

    const lp = this._normalizeName(local.pathway);
    const cp = this._normalizeName(cand?.pathway);
    if (lp && cp && lp === cp) {
      score += 25;
      reasons.push('pathway');
    }

    if (local.supplierId && cand?.supplier?.id && local.supplierId === cand.supplier.id) {
      score += 15;
      reasons.push('supplier');
    }

    const createdAt = cand?.created_at || cand?.createdAt;
    if (createdAt) {
      const ageMs = Date.now() - new Date(createdAt).getTime();
      if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= 60 * 60 * 1000) {
        score += 20;
        reasons.push('recent<=60m');
      }
    }

    return { score, reasons };
  }

  /**
   * Attempt to auto-link a `pending_link` project to a freshly-created
   * Certify project owned by the same supplier.
   *
   * @returns {Promise<{linked:boolean, isometricProjectId?:string, candidates?:any[], reason?:string}>}
   */
  async tryAutoLinkPendingProject(tenantId, localProjectId) {
    const localRes = await query(
      `SELECT project_id, name, pathway, certify_link_status, certify_pending_payload
         FROM projects
        WHERE project_id = $1 AND tenant_id = $2 AND is_deleted = FALSE
        LIMIT 1`,
      [localProjectId, tenantId]
    );
    const local = localRes.rows[0];
    if (!local) return { linked: false, reason: 'project_not_found' };
    if (local.certify_link_status !== 'pending_link') {
      return { linked: false, reason: `not_pending (status=${local.certify_link_status})` };
    }

    // Stamp the attempt timestamp so the polling hook can back off.
    await query(
      `UPDATE projects SET certify_link_attempts_at = NOW() WHERE project_id = $1`,
      [localProjectId]
    ).catch(() => {});

    let supplierId = null;
    try {
      const supplier = await isometricClient.getCurrentSupplier();
      supplierId = supplier?.id || null;
    } catch (e) {
      logger.warn(`auto-link: getCurrentSupplier failed (non-fatal): ${e.message}`);
    }

    let certifyList = [];
    try {
      const page = await isometricClient.getCertifyProjects({ first: 50 });
      certifyList = page?.nodes || page?.data || page || [];
    } catch (e) {
      logger.warn(`auto-link: getCertifyProjects failed: ${e.message}`);
      return { linked: false, reason: 'certify_unreachable', error: e.message };
    }

    const scored = certifyList
      .map((cand) => ({ cand, ...this._scoreCandidate({ name: local.name, pathway: local.pathway, supplierId }, cand) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score);

    const top = scored[0];
    const second = scored[1];
    const SAFE_THRESHOLD = 70;
    const safeTop = top && top.score >= SAFE_THRESHOLD && (!second || top.score - second.score >= 20);

    if (!safeTop) {
      return {
        linked: false,
        reason: top ? 'ambiguous_or_low_score' : 'no_candidates',
        candidates: scored.slice(0, 5).map((s) => ({
          id: s.cand?.id,
          name: s.cand?.name,
          pathway: s.cand?.pathway,
          status: s.cand?.status,
          supplier: s.cand?.supplier?.name,
          score: s.score,
          reasons: s.reasons,
        })),
      };
    }

    // Reuse the existing mapping plumbing — same shape as the import flow.
    const cand = top.cand;
    await this.mapProject(tenantId, localProjectId, cand.id, {
      name: cand.name,
      status: cand.status,
      pathway: cand.pathway,
      supplierId: cand.supplier?.id || supplierId,
      url: cand.url || cand.short_code || null,
      autoLinked: true,
      score: top.score,
      reasons: top.reasons,
    });

    await query(
      `UPDATE projects
          SET certify_link_status = 'linked',
              metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
              updated_at = NOW()
        WHERE project_id = $1`,
      [
        localProjectId,
        JSON.stringify({
          isometric_project_id: cand.id,
          isometric_project_name: cand.name,
          isometric_project_status: cand.status,
          isometric_short_code: cand.short_code || null,
          linked_via: 'auto',
          linked_at: new Date().toISOString(),
        }),
      ]
    );

    logger.info(`🔗 Auto-linked local project ${localProjectId} → Certify ${cand.id} (score=${top.score} ${top.reasons.join(',')})`);

    return {
      linked: true,
      isometricProjectId: cand.id,
      isometricProjectName: cand.name,
      score: top.score,
      reasons: top.reasons,
    };
  }

  /**
   * Manual link fallback — caller supplies the Isometric project ID
   * (e.g. `prj_abc123`). Validates the ID exists, then maps and flips status
   * to `manually_linked` so we can distinguish from auto-link in audits.
   */
  async manualLinkPendingProject(tenantId, localProjectId, isometricProjectId) {
    if (!isometricProjectId) {
      throw new Error('isometricProjectId is required');
    }

    const localRes = await query(
      `SELECT project_id, name, certify_link_status FROM projects
        WHERE project_id = $1 AND tenant_id = $2 AND is_deleted = FALSE LIMIT 1`,
      [localProjectId, tenantId]
    );
    if (!localRes.rows[0]) throw new Error('Local project not found');

    let cand;
    try {
      cand = await isometricClient.getCertifyProject(isometricProjectId);
    } catch (e) {
      throw new Error(`Could not fetch Certify project ${isometricProjectId}: ${e.message}`);
    }
    if (!cand?.id) throw new Error(`Certify project ${isometricProjectId} not found`);

    await this.mapProject(tenantId, localProjectId, cand.id, {
      name: cand.name,
      status: cand.status,
      pathway: cand.pathway,
      supplierId: cand.supplier?.id,
      url: cand.url || cand.short_code || null,
      autoLinked: false,
    });

    await query(
      `UPDATE projects
          SET certify_link_status = 'manually_linked',
              metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
              updated_at = NOW()
        WHERE project_id = $1`,
      [
        localProjectId,
        JSON.stringify({
          isometric_project_id: cand.id,
          isometric_project_name: cand.name,
          isometric_project_status: cand.status,
          isometric_short_code: cand.short_code || null,
          linked_via: 'manual',
          linked_at: new Date().toISOString(),
        }),
      ]
    );

    logger.info(`🔗 Manually linked local project ${localProjectId} → Certify ${cand.id}`);

    return {
      linked: true,
      manuallyLinked: true,
      isometricProjectId: cand.id,
      isometricProjectName: cand.name,
    };
  }

  // ============================================================================
  // STEP 1: SOURCES
  // ============================================================================

  /**
   * Create a source on Isometric and track it locally
   */
  async createSource(tenantId, localProjectId, { kind, filename, contentType }) {
    logger.info(`📤 Creating Isometric source: ${filename} (${kind})`);

    const isoSource = await isometricClient.createSource({
      kind,
      filename,
      content_type: contentType,
    });

    // Track in database
    await query(
      `INSERT INTO isometric_sources (tenant_id, local_project_id, isometric_source_id, source_type, filename, content_type, upload_status, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)`,
      [tenantId, localProjectId, isoSource.id, kind, filename, contentType, JSON.stringify(isoSource)]
    );

    logger.info(`✅ Source created: ${isoSource.id}`);
    return isoSource;
  }

  /**
   * Upload a document to a source's presigned URL
   */
  async uploadSourceDocument(sourceId, fileBuffer, contentType) {
    logger.info(`📤 Uploading document to source: ${sourceId}`);

    // Get presigned upload URL
    const uploadInfo = await isometricClient.getSignedUploadUrl(sourceId);
    
    // Upload the file
    await isometricClient._uploadToPresignedUrl(uploadInfo.url, fileBuffer, contentType);

    // Update local tracking
    await query(
      `UPDATE isometric_sources SET upload_status = 'uploaded', updated_at = CURRENT_TIMESTAMP 
       WHERE isometric_source_id = $1`,
      [sourceId]
    );

    logger.info(`✅ Document uploaded for source: ${sourceId}`);
    return { success: true, sourceId };
  }

  /**
   * Get tracked sources for a project
   */
  async getSources(tenantId, localProjectId) {
    const result = await query(
      `SELECT * FROM isometric_sources WHERE tenant_id = $1 AND local_project_id = $2 ORDER BY created_at DESC`,
      [tenantId, localProjectId]
    );
    return result.rows;
  }

  // ============================================================================
  // STEP 2: DATAPOINTS
  // ============================================================================

  /**
   * Create a datapoint on Isometric from a local parameter.
   * Uses _resolveQuantityKind for consistent unit mapping across all flows.
   */
  async createDatapoint(tenantId, localProjectId, { parameterName, value, unit, uncertainty, sourceIds = [] }) {
    const mapping = this._resolveQuantityKind(parameterName, unit);

    let isoValue = parseFloat(value);
    const isoUnit = mapping.unit;

    // Convert local unit to Isometric target unit if they differ
    if ((unit === 'tCO2e' || unit === 'tCO2' || unit === 'tonnes') && (isoUnit === 'kgCO2e' || isoUnit === 'kg')) {
      isoValue = isoValue * 1000;
    }

    logger.info(`📊 Creating datapoint: ${parameterName} = ${isoValue} ${isoUnit} (raw: ${value} ${unit})`);

    const body = {
      quantity_kind: mapping.quantity_kind,
      unit: isoUnit,
      value: isoValue,
    };

    if (uncertainty) {
      body.standard_deviation = parseFloat(uncertainty);
    }

    if (sourceIds.length > 0) {
      body.source_ids = sourceIds;
    }

    const isoDatapoint = await isometricClient.createDatapoint(body);

    // Track in database
    await query(
      `INSERT INTO isometric_datapoints (tenant_id, local_project_id, local_parameter_name, isometric_datapoint_id, quantity_kind, unit, value, standard_deviation, source_ids, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        tenantId, localProjectId, parameterName, isoDatapoint.id,
        mapping.quantity_kind, mapping.unit, isoValue,
        uncertainty || null, sourceIds, JSON.stringify(isoDatapoint),
      ]
    );

    logger.info(`✅ Datapoint created: ${isoDatapoint.id} for ${parameterName}`);
    return isoDatapoint;
  }

  /**
   * Create datapoints for all validated parameters
   */
  async createDatapointsFromParameters(tenantId, localProjectId, parameters, sourceIds = []) {
    const results = [];
    const errors = [];

    for (const param of parameters) {
      const name = param.PARAMETER || param.parameter;
      const value = parseFloat(param.VALUE || param.value);
      const unit = param.UNIT || param.unit || 'tCO2e';

      if (!name || isNaN(value) || value === 0) {
        continue;
      }

      try {
        const dp = await this.createDatapoint(tenantId, localProjectId, {
          parameterName: name,
          value,
          unit,
          uncertainty: param.uncertainty,
          sourceIds,
        });
        results.push({ parameter: name, datapointId: dp.id, success: true });
      } catch (error) {
        logger.error(`Failed to create datapoint for ${name}: ${error.message}`);
        errors.push({ parameter: name, error: error.message });
      }
    }

    return { results, errors, total: parameters.length };
  }

  /**
   * Get tracked datapoints for a project
   */
  async getDatapoints(tenantId, localProjectId) {
    const result = await query(
      `SELECT * FROM isometric_datapoints WHERE tenant_id = $1 AND local_project_id = $2 ORDER BY created_at DESC`,
      [tenantId, localProjectId]
    );
    return result.rows;
  }

  // ============================================================================
  // STEP 3: COMPONENTS
  // ============================================================================

  /**
   * Create a component from a blueprint with datapoint inputs
   */
  async createComponent(tenantId, localProjectId, { blueprintKey, datapointIds, name }) {
    logger.info(`🔧 Creating component: ${blueprintKey || name}`);

    const body = {
      component_blueprint_key: blueprintKey,
      datapoint_inputs: datapointIds.map(id => ({ datapoint_id: id })),
    };

    const isoComponent = await isometricClient.createComponent(body);

    // Track in database
    await query(
      `INSERT INTO isometric_components (tenant_id, local_project_id, isometric_component_id, component_blueprint_key, component_name, co2e_kg, co2e_with_uncertainty_kg, flux_type, datapoint_ids, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        tenantId, localProjectId, isoComponent.id,
        blueprintKey, name || blueprintKey,
        isoComponent.co2e?.kg, isoComponent.co2e_with_uncertainty?.kg,
        isoComponent.flux_type, datapointIds, JSON.stringify(isoComponent),
      ]
    );

    logger.info(`✅ Component created: ${isoComponent.id} (${isoComponent.co2e?.kg || 0} kg CO2e)`);
    return isoComponent;
  }

  /**
   * Get tracked components for a project
   */
  async getComponents(tenantId, localProjectId) {
    const result = await query(
      `SELECT * FROM isometric_components WHERE tenant_id = $1 AND local_project_id = $2 ORDER BY created_at DESC`,
      [tenantId, localProjectId]
    );
    return result.rows;
  }

  // ============================================================================
  // STEP 4: REMOVALS
  // ============================================================================

  /**
   * Create a removal from a template with component IDs
   */
  async createRemoval(tenantId, localProjectId, { isometricProjectId, templateId, vintageStart, vintageEnd, componentIds }) {
    logger.info(`🌍 Creating removal for project: ${isometricProjectId}`);

    const body = {
      project_id: isometricProjectId,
      removal_template_id: templateId,
      vintage_start: vintageStart,
      vintage_end: vintageEnd,
      component_ids: componentIds,
    };

    const isoRemoval = await isometricClient.createRemoval(body);

    // Track in database
    await query(
      `INSERT INTO isometric_removals (tenant_id, local_project_id, isometric_removal_id, isometric_project_id, removal_template_id, vintage_start, vintage_end, co2e_removed_kg, co2e_removed_with_uncertainty_kg, status, component_ids, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        tenantId, localProjectId, isoRemoval.id,
        isometricProjectId, templateId,
        vintageStart, vintageEnd,
        isoRemoval.co2e_removed?.kg, isoRemoval.co2e_removed_with_uncertainty?.kg,
        'created', componentIds, JSON.stringify(isoRemoval),
      ]
    );

    logger.info(`✅ Removal created: ${isoRemoval.id} (${isoRemoval.co2e_removed?.kg || 0} kg CO2e removed)`);
    return isoRemoval;
  }

  /**
   * Get tracked removals for a project
   */
  async getRemovals(tenantId, localProjectId) {
    const result = await query(
      `SELECT * FROM isometric_removals WHERE tenant_id = $1 AND local_project_id = $2 ORDER BY created_at DESC`,
      [tenantId, localProjectId]
    );
    return result.rows;
  }

  // ============================================================================
  // STEP 5: GHG STATEMENTS
  // ============================================================================

  /**
   * Create a GHG statement for a reporting period
   */
  async createGhgStatement(tenantId, localProjectId, { isometricProjectId, periodStart, periodEnd, removalIds }) {
    logger.info(`📋 Creating GHG statement: ${periodStart} to ${periodEnd}`);

    const body = {
      project_id: isometricProjectId,
      reporting_period_start: periodStart,
      reporting_period_end: periodEnd,
      removal_ids: removalIds,
    };

    const isoStatement = await isometricClient.createGhgStatement(body);

    // Track in database
    await query(
      `INSERT INTO isometric_ghg_statements (tenant_id, local_project_id, isometric_statement_id, isometric_project_id, reporting_period_start, reporting_period_end, status, removal_ids, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, 'draft', $7, $8)`,
      [
        tenantId, localProjectId, isoStatement.id,
        isometricProjectId, periodStart, periodEnd,
        removalIds, JSON.stringify(isoStatement),
      ]
    );

    logger.info(`✅ GHG Statement created: ${isoStatement.id}`);
    return isoStatement;
  }

  /**
   * Submit a GHG statement for verification
   * @param {string} tenantId
   * @param {string} statementId
   * @param {object} body - Must include ghg_statement_report_url (required by Isometric API)
   */
  async submitGhgStatement(tenantId, statementId, body = {}) {
    logger.info(`🚀 Submitting GHG statement for verification: ${statementId}`);

    const isoResult = await isometricClient.submitGhgStatement(statementId, body);

    // Use the status from Isometric's response (AWAITING_VERIFICATION), falling back to the legacy value
    const newStatus = (isoResult?.status || 'AWAITING_VERIFICATION').toLowerCase();
    await query(
      `UPDATE isometric_ghg_statements SET status = $3, submitted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP 
       WHERE isometric_statement_id = $1 AND tenant_id = $2`,
      [statementId, tenantId, newStatus]
    );

    logger.info(`✅ GHG Statement submitted for verification: ${statementId}`);
    return isoResult;
  }

  /**
   * Get tracked GHG statements for a project
   */
  async getGhgStatements(tenantId, localProjectId) {
    const result = await query(
      `SELECT * FROM isometric_ghg_statements WHERE tenant_id = $1 AND local_project_id = $2 ORDER BY created_at DESC`,
      [tenantId, localProjectId]
    );
    return result.rows;
  }

  // ============================================================================
  // LCA → ISOMETRIC REAL-TIME SYNC
  // ============================================================================

  /**
   * Sync LCA emission entries to Isometric as Sources → Datapoints → Activity Components.
   * Reuses an existing "LCA Calculation" source per project, or creates one.
   * Tracks every synced entity in isometric_datapoints / isometric_components tables.
   *
   * @param {string} tenantId
   * @param {string} localProjectId
   * @param {string} isometricProjectId - The Isometric Certify project ID
   * @param {Array}  lcaEntries - Array of { id, parameter, category, calculatedValue, unit, activityType, notes }
   * @param {string} projectStartDate - ISO date string (for component activity window)
   * @param {string} projectEndDate   - ISO date string
   * @param {boolean} force - (unused, kept for API compat)
   * @returns {{ synced: Array, errors: Array, deleted: Array }}
   */
  async syncLCAEmissions(tenantId, localProjectId, isometricProjectId, lcaEntries, projectStartDate, projectEndDate, force = false) {
    logger.info(`🔄 LCA→Isometric clean-sync: ${lcaEntries.length} local entries for project ${isometricProjectId}`);

    const synced = [];
    const errors = [];
    const deleted = [];

    // ── 1. Fetch ALL existing LCA components from Isometric (with pagination) ──
    // Isometric GET /components returns { nodes: [...], page_info: { has_next_page, end_cursor }, total_count }
    // We paginate through ALL pages, then filter for LCA-created components.
    let existingIsoComponents = [];
    try {
      let allNodes = [];
      let cursor = undefined;
      let hasMore = true;
      while (hasMore) {
        const params = { project_id: isometricProjectId };
        if (cursor) params.after = cursor;
        const resp = await isometricClient.getComponents(params);
        const nodes = resp?.nodes || resp?.results || (Array.isArray(resp) ? resp : []);
        allNodes.push(...nodes);
        hasMore = resp?.page_info?.has_next_page === true;
        cursor = resp?.page_info?.end_cursor;
        // Safety: break if no cursor returned to avoid infinite loop
        if (hasMore && !cursor) break;
      }
      // Filter for LCA components: match by supplier_reference_id prefix OR display_name prefix
      existingIsoComponents = allNodes.filter(c =>
        (c.supplier_reference_id && c.supplier_reference_id.startsWith('lca_comp_')) ||
        (c.display_name && c.display_name.startsWith('LCA '))
      );
      logger.info(`  📋 Found ${existingIsoComponents.length} LCA components on Isometric (out of ${allNodes.length} total)`);
    } catch (err) {
      logger.warn(`  ⚠️ Could not fetch existing components: ${err.message} — will create all`);
    }

    // ── 2. CLEAN: Delete ALL existing LCA components from Isometric (clean slate) ──
    // This ensures ghost/orphaned components (deleted from dashboard but still in API) are removed.
    // We always recreate fresh to guarantee Isometric mirrors local state exactly.
    for (const comp of existingIsoComponents) {
      try {
        await isometricClient.deleteComponent(comp.id);
        const ref = comp.supplier_reference_id || comp.display_name || comp.id;
        logger.info(`  🗑️ Cleaned up component ${comp.id} (${ref})`);
        deleted.push({ componentId: comp.id });
      } catch (err) {
        logger.warn(`  ⚠️ Could not delete component ${comp.id}: ${err.message}`);
      }
    }

    // ── 3. CREATE: Fresh datapoints + project_components for ALL local entries ──
    for (const entry of lcaEntries) {
      const paramName = entry.parameter || entry.PARAMETER;
      const rawValue = parseFloat(entry.calculatedValue ?? entry.VALUE ?? 0);
      const entryUnit = entry.unit || entry.UNIT || 'tCO2e';
      const localEntryId = entry.id || paramName;

      if (!paramName) {
        errors.push({ localEntryId, parameter: localEntryId || '(unnamed)', error: 'Missing parameter name — skipped' });
        continue;
      }
      if (isNaN(rawValue) || rawValue === 0) {
        errors.push({ localEntryId, parameter: paramName, error: 'Invalid or zero value — skipped' });
        continue;
      }

      // Resolve the correct unit for Isometric
      const qkMapping = this._resolveQuantityKind(paramName, entryUnit);
      let isoValue = rawValue;
      if ((entryUnit === 'tCO2e' || entryUnit === 'tCO2' || entryUnit === 'tonnes') && qkMapping.unit === 'kgCO2e') {
        isoValue = rawValue * 1000;
      }

      // ── 3a. Create Datapoint ──
      let datapointId = null;
      try {
        const category = entry.category || 'energy_emissions';
        const categoryLabel = category.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const supplierRef = `lca_dp_${paramName}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        const dp = await isometricClient.createDatapoint({
          description: `${paramName} — ${categoryLabel} calculated from project LCA assessment`,
          display_name: `LCA: ${paramName}`,
          project_id: isometricProjectId,
          quantity: { magnitude: isoValue, unit: qkMapping.unit },
          source_ids: [],
          supplier_reference_id: supplierRef,
          type: 'CONSTANT',
          measured_at: new Date().toISOString(),
        });
        datapointId = dp.id;
        logger.info(`  ✅ Datapoint ${dp.id} for ${paramName} = ${isoValue} ${qkMapping.unit}`);
      } catch (err) {
        logger.error(`  ❌ Datapoint for ${paramName}: ${err.message}`);
        errors.push({ localEntryId, parameter: paramName, step: 'datapoint', error: err.message });
        continue;
      }

      // ── 3b. Create Project-Scoped Component (appears in Project Emissions tab) ──
      let componentId = null;
      try {
        const startDate = projectStartDate || new Date().toISOString();
        const endDate = projectEndDate || new Date().toISOString();
        const category = entry.category || 'energy_emissions';
        const categoryLabel = category.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const displayName = `LCA ${categoryLabel}: ${paramName} (${Date.now().toString(36)})`;
        const compSupplierRef = `lca_comp_${paramName}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        const comp = await isometricClient.createProjectComponent({
          allocation_strategy: 'ESTIMATED_PROJECT_TONNAGE',
          component_data: {
            component_blueprint_key: 'constant_activity_emissions',
            project_id: isometricProjectId,
            display_name: displayName,
            description: `${paramName} — ${categoryLabel}. Value: ${rawValue} ${entryUnit}. ${entry.notes || ''}`.trim(),
            activity_started_at: startDate.includes('T') ? startDate : `${startDate}T00:00:00Z`,
            activity_completed_at: endDate.includes('T') ? endDate : `${endDate}T00:00:00Z`,
            supplier_reference_id: compSupplierRef,
            inputs: [{
              __typename: 'CreateComponentScalarInput',
              datapoint_id: datapointId,
              input_key: 'constant_activity_emissions',
            }],
          },
        });
        componentId = comp.id;
        logger.info(`  ✅ Project Component ${comp.id} for ${paramName} (scope: ${comp.scope})`);
      } catch (err) {
        logger.error(`  ❌ Component for ${paramName}: ${err.message}`);
        errors.push({ localEntryId, parameter: paramName, step: 'component', error: err.message, datapointId });
      }

      synced.push({ localEntryId, parameter: paramName, datapointId, componentId });
    }

    logger.info(`🔄 LCA clean-sync complete: ${synced.length} created, ${deleted.length} cleaned up, ${errors.length} errors`);
    return { synced, errors, deleted };
  }

  /**
   * Delete a previously synced LCA entry from Isometric.
   * Finds the component on Isometric by supplier_reference_id prefix "lca_comp_{paramName}_",
   * deletes the component (and its linked datapoint if possible).
   * Does NOT depend on local DB tracking.
   */
  async deleteSyncedLCAEntry(tenantId, localProjectId, parameterName, isometricProjectId = null) {
    logger.info(`🗑️ Deleting synced LCA entry: ${parameterName}`);

    const deletedIds = { datapointId: null, componentId: null };
    const prefix = `lca_comp_${parameterName}_`;

    // Try to resolve isometricProjectId if not provided
    let projId = isometricProjectId;
    if (!projId) {
      try {
        projId = JSON.parse(localStorage?.getItem?.('isometricCertifyProjectId') || 'null');
      } catch { /* ignore */ }
    }

    // Find the component on Isometric by fetching all project components (with pagination)
    try {
      let allNodes = [];
      let cursor = undefined;
      let hasMore = true;
      while (hasMore) {
        const params = projId ? { project_id: projId } : {};
        if (cursor) params.after = cursor;
        const resp = await isometricClient.getComponents(params);
        const nodes = resp?.nodes || resp?.results || (Array.isArray(resp) ? resp : []);
        allNodes.push(...nodes);
        hasMore = resp?.page_info?.has_next_page === true;
        cursor = resp?.page_info?.end_cursor;
        if (hasMore && !cursor) break;
      }

      // Find components matching this parameter by supplier_reference_id OR display_name
      const matching = allNodes.filter(c =>
        (c.supplier_reference_id && c.supplier_reference_id.startsWith(prefix)) ||
        (c.display_name && c.display_name.match(new RegExp(`LCA\\s+[^:]+:\\s*${parameterName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`)))
      );

      for (const comp of matching) {
        try {
          // Extract datapoint IDs from the component inputs
          const dpIds = (comp.inputs || []).flatMap(inp =>
            inp.datapoint_id ? [inp.datapoint_id] : (inp.datapoint_ids || [])
          );

          // Delete the component first
          await isometricClient.deleteComponent(comp.id);
          deletedIds.componentId = comp.id;
          logger.info(`  ✅ Deleted component ${comp.id} for ${parameterName}`);

          // Then delete linked datapoints
          for (const dpId of dpIds) {
            try {
              await isometricClient.deleteDatapoint(dpId);
              deletedIds.datapointId = dpId;
              logger.info(`  ✅ Deleted datapoint ${dpId}`);
            } catch (dpErr) {
              logger.warn(`  ⚠️ Could not delete datapoint ${dpId}: ${dpErr.message}`);
            }
          }
        } catch (err) {
          logger.warn(`  ⚠️ Could not delete component ${comp.id}: ${err.message}`);
        }
      }

      if (matching.length === 0) {
        logger.info(`  ℹ️ No matching LCA component found on Isometric for ${parameterName}`);
      }
    } catch (err) {
      logger.error(`  ❌ Failed to fetch components for deletion: ${err.message}`);
    }

    return deletedIds;
  }

  /**
   * Get the sync status of all LCA entries for a project.
   * Returns a map of parameter_name -> { datapointId, componentId, syncedAt }
   */
  async getLCASyncStatus(tenantId, localProjectId) {
    const dpRows = await query(
      `SELECT local_parameter_name, isometric_datapoint_id, created_at
       FROM isometric_datapoints
       WHERE tenant_id = $1 AND local_project_id = $2`,
      [tenantId, localProjectId]
    );

    const compRows = await query(
      `SELECT component_name, isometric_component_id, co2e_kg, created_at
       FROM isometric_components
       WHERE tenant_id = $1 AND local_project_id = $2 AND component_blueprint_key = 'constant_activity_emissions'`,
      [tenantId, localProjectId]
    );

    const statusMap = {};
    for (const dp of dpRows.rows) {
      statusMap[dp.local_parameter_name] = {
        datapointId: dp.isometric_datapoint_id,
        componentId: null,
        co2eKg: null,
        syncedAt: dp.created_at,
      };
    }
    // Match components by parameter name (component_name contains parameter name)
    for (const comp of compRows.rows) {
      for (const paramName of Object.keys(statusMap)) {
        if (comp.component_name && comp.component_name.includes(paramName)) {
          statusMap[paramName].componentId = comp.isometric_component_id;
          statusMap[paramName].co2eKg = comp.co2e_kg;
          break;
        }
      }
    }

    return statusMap;
  }

  // ============================================================================
  // LCA TEMPLATE PULL (Isometric → MinRV)
  // ============================================================================

  async inspectProjectLcaState(isometricProjectId) {
    const [certifyProject, templates, components, removals] = await Promise.all([
      isometricClient.getCertifyProject(isometricProjectId).catch(() => null),
      isometricClient.getRemovalTemplates(isometricProjectId, { first: 50 }).catch(() => ({ nodes: [] })),
      isometricClient.getComponents({ project_id: isometricProjectId, first: 50 }).catch(() => ({ nodes: [] })),
      isometricClient.getRemovals({ project_id: isometricProjectId, first: 50 }).catch(() => ({ nodes: [] })),
    ]);

    const rawTemplateNodes = templates?.nodes || [];
    const seenTemplateKeys = new Set();
    const templateNodes = rawTemplateNodes.filter((tmpl, index) => {
      const templateKey = tmpl?.id || tmpl?.supplier_reference_id || tmpl?.name || `template-${index}`;
      if (seenTemplateKeys.has(templateKey)) {
        return false;
      }
      seenTemplateKeys.add(templateKey);
      return true;
    });
    const componentNodes = components?.nodes || [];
    const removalNodes = removals?.nodes || [];
    const linkedComponentCount = componentNodes.filter(c => c.removal_template_component_id).length;

    if (rawTemplateNodes.length !== templateNodes.length) {
      logger.warn(`Detected duplicate removal templates for project ${isometricProjectId}; reduced ${rawTemplateNodes.length} entries to ${templateNodes.length}`);
    }

    let lcaStatus = 'ready';
    if (templateNodes.length === 0 && linkedComponentCount === 0) {
      lcaStatus = 'empty';
    }

    return {
      lcaStatus,
      certifyProject,
      templateNodes,
      componentNodes,
      removalNodes,
      linkedComponentCount,
    };
  }

  async ensureProjectLcaInitialized(isometricProjectId) {
    logger.info(`🧭 Ensuring project LCA is initialized for ${isometricProjectId}`);

    const state = await this.inspectProjectLcaState(isometricProjectId);
    if (state.lcaStatus === 'ready') {
      return {
        initialized: true,
        attempted: false,
        lcaStatus: 'ready',
        fallbackDestination: 'removal_data',
        message: 'Project LCA is already initialized.',
      };
    }

    // Attempt undocumented workaround. We do not have a documented Certify API
    // for the project LCA "Load template" action, so this currently degrades
    // to detection + explicit fallback messaging.
    return {
      initialized: false,
      attempted: true,
      lcaStatus: 'unsupported',
      fallbackDestination: 'removal_data',
      message: 'Isometric does not expose a supported API to auto-load the project LCA template for a brand-new project. Load the template once in Certify UI, then continue in MinRV.',
      projectName: state.certifyProject?.name || null,
      methodology: state.certifyProject?.methodology || state.certifyProject?.methodology_key || null,
      templateCount: state.templateNodes.length,
      linkedComponentCount: state.linkedComponentCount,
    };
  }

  _pickArrayFromConnection(maybeConnection) {
    if (!maybeConnection) return [];
    if (Array.isArray(maybeConnection)) return maybeConnection;
    if (Array.isArray(maybeConnection.nodes)) return maybeConnection.nodes;
    if (Array.isArray(maybeConnection.edges)) {
      return maybeConnection.edges.map((edge) => edge?.node).filter(Boolean);
    }
    return [];
  }

  _extractRemovalAttributionNodes(payload) {
    const root = payload?.data || payload;
    if (!root) return [];

    // Common Isometric shapes (list + single removal detail variants)
    const directCandidates = [
      root.component_attributions,
      root.removal_component_attributions,
      root.removal_components,
      root.components,
      root.componentAttributions,
      root.removalComponentAttributions,
      root.removalComponents,
    ];
    for (const candidate of directCandidates) {
      const arr = this._pickArrayFromConnection(candidate);
      if (arr.length > 0) return arr;
    }

    const nested = root.removal || root.node || null;
    if (nested) {
      const nestedCandidates = [
        nested.component_attributions,
        nested.removal_component_attributions,
        nested.removal_components,
        nested.components,
        nested.componentAttributions,
        nested.removalComponentAttributions,
        nested.removalComponents,
      ];
      for (const candidate of nestedCandidates) {
        const arr = this._pickArrayFromConnection(candidate);
        if (arr.length > 0) return arr;
      }
    }

    return [];
  }

  _extractCo2eKgFromAttribution(node) {
    if (!node) return null;
    const directCandidates = [
      node.co2e_kg,
      node.co2eKg,
      node.co2e?.kg,
      node.co2e?.magnitude,
      node.co2e_mass_carbon_kg,
      node.co2eMassCarbonKg,
    ];
    for (const candidate of directCandidates) {
      if (candidate !== null && candidate !== undefined && !isNaN(Number(candidate))) {
        return Number(candidate);
      }
    }
    return null;
  }

  _extractRemovalTemplateComponentId(node) {
    if (!node) return null;
    return (
      node.removal_template_component_id
      || node.removalTemplateComponentId
      || node.removal_template_component?.id
      || node.removalTemplateComponent?.id
      || null
    );
  }

  _extractComponentIdFromAttribution(node) {
    if (!node) return null;
    return node.component_id || node.componentId || node.component?.id || null;
  }

  _toTimestamp(value) {
    if (!value) return 0;
    const ts = Date.parse(value);
    return Number.isFinite(ts) ? ts : 0;
  }

  /**
   * Known Isometric blueprint formulas. Each returns kgCO2e from named input values.
   * Unit conversions are baked in based on Isometric's declared compatible_unit per input.
   */
  static BLUEPRINT_FORMULAS = {
    // (kgCO2e/kWh) * (kWh/kg) * (kg) = kgCO2e
    electricity_ratio_based_emissions: (v) => v.carbon_intensity * v.energy * v.mass_feedstock,
    // (kWh) * (kgCO2e/kWh) = kgCO2e
    grid_electricity_use: (v) => v.electricity_use * v.grid_carbon_intensity,
    // (kgCO2e/L) * (m³/kg → L/kg via *1000) * (kg) = kgCO2e
    specific_volume_based_emissions: (v) => v.emissions_factor * v.volume_material_per_mass * v.feedstock_mass * 1000,
    // gCO2e/(tonne·km) * km * kg  →  ÷1e6 for g→kg and kg→tonne
    transport: (v) => v.carbon_intensity * v.distance * v.mass / 1_000_000,
    // (kgCO2e/L) * (L) = kgCO2e
    fuel_usage_by_volume: (v) => v.fuel_combustion_carbon_intensity * v.volume_of_fuel,
    // direct kgCO2e
    off_platform_sequestration: (v) => v.off_platform_sequestration,
    // (kgCO2e/kg) * (kg) = kgCO2e
    mass_based_ci_emissions: (v) => v.carbon_intensity * v.mass,
    // (kgCO2e/km) * (km) = kgCO2e
    distance_based_ci_emissions: (v) => v.carbon_intensity * v.distance,
  };

  /**
   * Compute a local LCA estimate (kgCO2e) for a template component using its
   * enriched inputs. Returns null if the blueprint is unknown or any input is missing.
   */
  _computeLocalEstimateKg(blueprintKey, inputs) {
    const formula = IsometricCertifyService.BLUEPRINT_FORMULAS[blueprintKey];
    if (formula) {
      const vals = {};
      for (const inp of (inputs || [])) {
        const key = inp.inputKey || inp.input_key;
        const mag = inp.currentValue?.magnitude ?? inp.current_value?.magnitude ?? null;
        if (mag == null || isNaN(Number(mag))) return null;
        vals[key] = Number(mag);
      }
      try {
        const result = formula(vals);
        return Number.isFinite(result) ? result : null;
      } catch {
        return null;
      }
    }
    // Generic fallback: multiply all input magnitudes for unknown blueprints
    const mags = (inputs || [])
      .map(inp => inp.currentValue?.magnitude ?? inp.current_value?.magnitude ?? null)
      .filter(m => m != null && !isNaN(Number(m)))
      .map(Number);
    if (mags.length > 0 && mags.length === (inputs || []).length) {
      const product = mags.reduce((a, b) => a * b, 1);
      return Number.isFinite(product) ? product : null;
    }
    return null;
  }

  /**
   * Fetch the full LCA template structure from Isometric for a project.
   * Returns removal templates with their component groups, blueprint inputs,
   * and any existing datapoints/components already on Isometric.
   */
  async pullLCATemplate(isometricProjectId) {
    logger.info(`📥 Pulling LCA template for project ${isometricProjectId}`);
    const lcaState = await this.inspectProjectLcaState(isometricProjectId);
    const allTemplateNodes = lcaState.templateNodes || [];
    logger.info(`  Raw removal templates from Isometric: ${allTemplateNodes.length} → [${allTemplateNodes.map(t => `${t.id}(${t.name||t.display_name||'?'})`).join(', ')}]`);

    // Collect all datapoint IDs referenced by template inputs so we can resolve values
    const datapointIdsToResolve = new Set();

    const enrichedTemplates = [];
    for (const tmpl of allTemplateNodes) {
      let detail;
      try {
        detail = await isometricClient.getRemovalTemplate(isometricProjectId, tmpl.id);
      } catch {
        detail = tmpl;
      }

      const groups = (detail?.groups || []).map(group => ({
        name: group.name || group.display_name || 'Unnamed Group',
        description: group.description || '',
        components: (group.removal_template_components || group.components || []).map(rtc => ({
          id: rtc.id,
          blueprintKey: rtc.blueprint_key || rtc.component_blueprint_key,
          displayName: rtc.display_name,
          inputs: (rtc.inputs || []).map(inp => {
            const dpId = inp.datapoint_id || null;
            if (dpId) datapointIdsToResolve.add(dpId);
            return {
              inputKey: inp.input_key,
              displayName: inp.display_name || inp.input_key,
              type: inp.type,
              quantityKind: inp.quantity_kind,
              unit: inp.unit,
              datapointId: dpId,
              currentValue: null,
            };
          }),
        })),
      }));

      enrichedTemplates.push({
        id: detail?.id || tmpl.id,
        name: detail?.name || tmpl.name || 'Default Template',
        groups,
      });
    }

    // Reuse components and removals already fetched by inspectProjectLcaState
    let existingComponents = lcaState.componentNodes || [];
    let existingDatapoints = [];
    let existingRemovals = lcaState.removalNodes || [];

    const lcaCount = existingComponents.filter(c => c.removal_template_component_id).length;
    const withCo2e = existingComponents.filter(c => c.co2e?.kg != null).length;
    logger.info(`  Components (from inspect): ${existingComponents.length} total, ${lcaCount} LCA-linked, ${withCo2e} with co2e from list`);
    logger.info(`  Removals (from inspect): ${existingRemovals.length}`);

    // Fetch co2e for components missing it — in parallel batches of 10
    const needCo2e = existingComponents.filter(c => c.co2e?.kg == null && c.id);
    if (needCo2e.length > 0) {
      logger.info(`  Fetching co2e for ${needCo2e.length} components in parallel...`);
      const BATCH = 10;
      for (let i = 0; i < needCo2e.length; i += BATCH) {
        const batch = needCo2e.slice(i, i + BATCH);
        await Promise.all(batch.map(async (comp) => {
          try {
            const detail = await isometricClient.getComponent(comp.id);
            if (detail?.co2e?.kg != null) {
              comp.co2e = detail.co2e;
            }
          } catch { /* ignore */ }
        }));
      }
      const afterCo2e = existingComponents.filter(c => c.co2e?.kg != null).length;
      logger.info(`  After individual fetches: ${afterCo2e} with co2e`);
    }

    // Datapoints are not in inspectProjectLcaState — fetch once
    try {
      const dpResp = await isometricClient.getDatapoints({ project_id: isometricProjectId, first: 50 });
      existingDatapoints = dpResp?.nodes || [];
    } catch { /* ignore */ }

    // Build a lookup map for existing datapoints by ID
    const dpLookup = new Map();
    for (const dp of existingDatapoints) {
      dpLookup.set(dp.id, dp);
    }

    // Resolve missing datapoint IDs from template inputs — in parallel
    const missingIds = [...datapointIdsToResolve].filter(id => !dpLookup.has(id));
    if (missingIds.length > 0) {
      logger.info(`  Resolving ${missingIds.length} missing datapoints in parallel...`);
      await Promise.all(missingIds.map(async (dpId) => {
        try {
          const dp = await isometricClient.getDatapoint(dpId);
          if (dp) dpLookup.set(dp.id, dp);
        } catch {
          logger.warn(`Could not resolve datapoint ${dpId}`);
        }
      }));
    }

    // Collect all unique blueprint keys so we can fetch blueprint details (formula, display name)
    const blueprintKeys = new Set();
    for (const tmpl of enrichedTemplates) {
      for (const group of tmpl.groups) {
        for (const comp of group.components) {
          if (comp.blueprintKey) blueprintKeys.add(comp.blueprintKey);
        }
      }
    }

    // Fetch blueprint details in parallel
    const blueprintLookup = new Map();
    const bpFetches = [...blueprintKeys].map(async (key) => {
      try {
        const bp = await isometricClient.getComponentBlueprint(key);
        if (bp) {
          const bpInputs = (bp.inputs || []).reduce((acc, bi) => {
            acc[bi.input_key] = { quantityKind: bi.quantity_kind, compatibleUnit: bi.compatible_unit };
            return acc;
          }, {});
          blueprintLookup.set(key, {
            key: bp.key || key,
            displayName: bp.display_name || bp.name || key,
            calculationFormula: bp.calculation_formula || bp.formula || null,
            description: bp.description || null,
            outputQuantityKind: bp.output_quantity_kind || null,
            inputs: bpInputs,
          });
        }
      } catch {
        logger.warn(`Could not fetch blueprint details for ${key}`);
      }
    });
    await Promise.all(bpFetches);

    // Enrich template inputs with their current values from resolved datapoints,
    // and attach blueprint details to each component
    for (const tmpl of enrichedTemplates) {
      for (const group of tmpl.groups) {
        for (const comp of group.components) {
          // Attach blueprint details
          comp.blueprint = blueprintLookup.get(comp.blueprintKey) || null;

          const bpData = blueprintLookup.get(comp.blueprintKey);
          for (const inp of comp.inputs) {
            if (bpData?.inputs?.[inp.inputKey]) {
              inp.compatibleUnit = bpData.inputs[inp.inputKey].compatibleUnit;
            }
            if (inp.datapointId && dpLookup.has(inp.datapointId)) {
              const dp = dpLookup.get(inp.datapointId);
              inp.currentValue = dp.quantity || null;
            }
          }
        }
      }
    }

    // Fill in any remaining null inputs from the MinRV database (persisted on last push)
    try {
      const dbRows = await query(
        `SELECT rtc_id, input_key, magnitude, unit FROM lca_template_input_values WHERE isometric_project_id = $1`,
        [isometricProjectId]
      );
      if (dbRows?.rows?.length > 0) {
        const dbLookup = new Map();
        for (const row of dbRows.rows) {
          dbLookup.set(`${row.rtc_id}_${row.input_key}`, row);
        }
        let filled = 0;
        for (const tmpl of enrichedTemplates) {
          for (const group of tmpl.groups) {
            for (const comp of group.components) {
              for (const inp of comp.inputs) {
                if (inp.currentValue != null) continue;
                const saved = dbLookup.get(`${comp.id}_${inp.inputKey}`);
                if (saved) {
                  inp.currentValue = { magnitude: saved.magnitude, unit: saved.unit || inp.unit };
                  filled++;
                }
              }
            }
          }
        }
        logger.info(`  📦 Restored ${filled} input values from MinRV database (${dbRows.rows.length} saved rows)`);
      }
    } catch (dbErr) {
      logger.warn(`  ⚠️ Could not load saved LCA inputs from DB: ${dbErr.message}`);
    }

    // Build a component lookup by blueprint key for the UI to match existing components to RTCs
    const componentsByBlueprint = new Map();
    for (const comp of existingComponents) {
      const key = comp.component_blueprint_key;
      if (!componentsByBlueprint.has(key)) componentsByBlueprint.set(key, []);
      componentsByBlueprint.get(key).push(comp);
    }

    // Dedupe AFTER enrichment: raw names from Isometric differ ("Protocol default"
    // vs "test") but the detail API resolves both to the same enriched name
    // ("Default Template"). Dedupe on the enriched name to collapse them.
    const seenEnrichedNames = new Set();
    const dedupedTemplates = enrichedTemplates.filter(t => {
      const name = (t.name || '').trim().toLowerCase();
      if (!name) return true;
      if (seenEnrichedNames.has(name)) {
        logger.warn(`  ⚠️ Dropping duplicate enriched template "${t.name}" (id=${t.id})`);
        return false;
      }
      seenEnrichedNames.add(name);
      return true;
    });
    if (enrichedTemplates.length !== dedupedTemplates.length) {
      logger.warn(`  ⚠️ Post-enrichment dedupe: ${enrichedTemplates.length} → ${dedupedTemplates.length}`);
    }

    // Fetch ALL removal details/attributions in parallel (needed for co2e lookup + final return)
    const removalDetailCache = new Map();
    const removalAttributionCache = new Map();
    if (existingRemovals.length > 0) {
      logger.info(`  Fetching ${existingRemovals.length} removal details in parallel...`);
      const BATCH = 10;
      for (let i = 0; i < existingRemovals.length; i += BATCH) {
        const batch = existingRemovals.slice(i, i + BATCH);
        await Promise.all(batch.map(async (rmv) => {
          try {
            const [detail, attributions] = await Promise.all([
              isometricClient.getRemoval(rmv.id).catch(() => null),
              isometricClient.getRemovalComponents(rmv.id).catch(() => null),
            ]);
            if (detail) removalDetailCache.set(rmv.id, detail);
            const nodes = this._extractRemovalAttributionNodes(attributions || detail);
            if (nodes.length > 0) {
              removalAttributionCache.set(rmv.id, nodes);
            }
          } catch { /* ignore */ }
        }));
      }
      logger.info(`  Cached ${removalDetailCache.size} removal details`);
    }

    // Build per-component co2e lookup from cached removal details
    // Maps by both component_id AND removal_template_component_id for broader matching
    const compCo2eLookup = new Map();      // component_id → co2e kg
    const rtcCo2eLookup = new Map();       // removal_template_component_id → co2e kg
    const lcaCompsNeedingCo2e = existingComponents.filter(c => c.removal_template_component_id && c.co2e?.kg == null);
    if (lcaCompsNeedingCo2e.length > 0) {
      // Prefer latest removal's values first
      const sortedRemovals = [...existingRemovals].sort((a, b) => {
        const aTs = this._toTimestamp(a.completed_on || a.started_on || a.created_at);
        const bTs = this._toTimestamp(b.completed_on || b.started_on || b.created_at);
        return bTs - aTs;
      });
      for (const rmv of sortedRemovals) {
        const nodes = removalAttributionCache.get(rmv.id)
          || this._extractRemovalAttributionNodes(removalDetailCache.get(rmv.id));
        for (const rc of nodes) {
          const co2eKg = this._extractCo2eKgFromAttribution(rc);
          if (co2eKg == null) continue;
          const componentId = this._extractComponentIdFromAttribution(rc);
          const rtcId = this._extractRemovalTemplateComponentId(rc);
          if (componentId && !compCo2eLookup.has(componentId)) compCo2eLookup.set(componentId, co2eKg);
          if (rtcId && !rtcCo2eLookup.has(rtcId)) rtcCo2eLookup.set(rtcId, co2eKg);
        }
      }
      const directHits = lcaCompsNeedingCo2e.filter(c => compCo2eLookup.has(c.id)).length;
      const rtcHits = lcaCompsNeedingCo2e.filter(c => !compCo2eLookup.has(c.id) && rtcCo2eLookup.has(c.removal_template_component_id)).length;
      if (directHits > 0 || rtcHits > 0) {
        logger.info(`  Found co2e from removal details: ${directHits} by component_id, ${rtcHits} by removal_template_component_id`);
      }
    }

    // Normalize to one row per removal_template_component_id so frontend counts
    // align with template components and do not include historical duplicates.
    const templateRtcMap = new Map();
    for (const tmpl of dedupedTemplates) {
      for (const group of (tmpl.groups || [])) {
        for (const rtc of (group.components || [])) {
          if (rtc?.id) templateRtcMap.set(rtc.id, rtc);
        }
      }
    }
    const existingByRtc = new Map();
    for (const comp of existingComponents) {
      const rtcId = comp.removal_template_component_id || null;
      if (!rtcId) continue;
      if (!existingByRtc.has(rtcId)) existingByRtc.set(rtcId, []);
      existingByRtc.get(rtcId).push(comp);
    }
    const normalizedLcaComponents = [...templateRtcMap.entries()].map(([rtcId, rtc]) => {
      const candidates = existingByRtc.get(rtcId) || [];
      const representative = candidates[0] || null;
      const co2eFromExisting = candidates.find((c) => c?.co2e?.kg != null)?.co2e?.kg ?? null;
      const co2eKg = co2eFromExisting
        ?? (representative?.id ? compCo2eLookup.get(representative.id) : null)
        ?? rtcCo2eLookup.get(rtcId)
        ?? null;
      const bpKey = representative?.component_blueprint_key || rtc?.blueprintKey || null;
      const localEstimateKg = co2eKg == null
        ? this._computeLocalEstimateKg(bpKey, rtc?.inputs || [])
        : null;
      return {
        id: representative?.id || rtcId,
        blueprintKey: bpKey,
        displayName: representative?.display_name || rtc?.displayName || rtc?.blueprintKey || rtcId,
        supplierReferenceId: representative?.supplier_reference_id || null,
        scope: representative?.scope || null,
        inputs: representative?.inputs || [],
        removalTemplateComponentId: rtcId,
        co2eKg,
        localEstimateKg,
      };
    });

    return {
      templates: dedupedTemplates,
      blueprints: Object.fromEntries(blueprintLookup),
      existingComponents: normalizedLcaComponents,
      existingDatapoints: existingDatapoints.map(d => ({
        id: d.id,
        displayName: d.display_name,
        supplierReferenceId: d.supplier_reference_id,
        quantity: d.quantity,
        type: d.type,
      })),
      removals: existingRemovals.map((r) => {
        const cached = removalDetailCache.get(r.id);
        const netKg = r.co2e_net_removed_kg ?? cached?.co2e_net_removed_kg ?? null;
        const noDiscKg = r.co2e_net_removed_without_discount_kg ?? cached?.co2e_net_removed_without_discount_kg ?? null;
        return {
          id: r.id,
          supplierReferenceId: r.supplier_reference_id,
          startedOn: r.started_on,
          completedOn: r.completed_on,
          co2eNetRemovedKg: netKg,
          co2eNetRemovedWithoutDiscountKg: noDiscKg,
        };
      }),
      lcaStatus: allTemplateNodes.length === 0 ? lcaState.lcaStatus : 'ready',
      fallbackDestination: 'removal_data',
      projectName: lcaState.certifyProject?.name || null,
      templateCount: dedupedTemplates.length,
    };
  }

  // ============================================================================
  // LCA INPUT-LEVEL SYNC (Template-driven)
  // ============================================================================

  /**
   * Sync template input values to Isometric Removal Data.
   *
   * For a monitoring period, MinRV captures period-specific values and creates
   * a draft removal populated from the project's removal template.
   *
   * @param {string} isometricProjectId
   * @param {string} templateId
   * @param {Array} inputs
   * @param {string} [periodStart]
   * @param {string} [periodEnd]
   * @returns {{ synced: Array, errors: Array, partial: boolean, removal: object|null }}
   */
  async syncLCAInputs(isometricProjectId, templateId, inputs, periodStart, periodEnd) {
    return this.syncTemplateInputsToRemovalData(isometricProjectId, templateId, inputs, periodStart, periodEnd);
  }

  async syncTemplateInputsToRemovalData(isometricProjectId, templateId, inputs, periodStart, periodEnd) {
    logger.info(`📤 Removal Data sync: ${inputs.length} inputs for project ${isometricProjectId}, template ${templateId}`);

    const synced = [];
    const errors = [];
    let removal = null;

    const rawStart = periodStart || new Date().toISOString();
    const startDate = rawStart.includes('T') ? rawStart.split('T')[0] : rawStart;
    const rawEnd = periodEnd || new Date().toISOString();
    const endDate = rawEnd.includes('T') ? rawEnd.split('T')[0] : rawEnd;

    // ── CLEANUP: Delete stale MinRV-created removals and datapoints ────────
    try {
      const existingRemovals = await isometricClient.getRemovals({ project_id: isometricProjectId, first: 50 }).catch(() => ({ nodes: [] }));
      const minrvRemovals = (existingRemovals?.nodes || []).filter(r =>
        r.supplier_reference_id && r.supplier_reference_id.startsWith('minrv_lca_')
      );
      if (minrvRemovals.length > 0) {
        logger.info(`  🗑️ Cleaning ${minrvRemovals.length} stale MinRV-created removals...`);
        for (const r of minrvRemovals) {
          try {
            await isometricClient.deleteRemoval(r.id);
            logger.info(`    Deleted removal ${r.id} (${r.supplier_reference_id})`);
          } catch (err) {
            logger.warn(`    Could not delete removal ${r.id}: ${err.message}`);
          }
        }
      }

      const existingDatapoints = await isometricClient.getDatapoints({ project_id: isometricProjectId, first: 50 }).catch(() => ({ nodes: [] }));
      const minrvDatapoints = (existingDatapoints?.nodes || []).filter(d =>
        d.supplier_reference_id && d.supplier_reference_id.startsWith('lca_inp_dp_')
      );
      if (minrvDatapoints.length > 0) {
        logger.info(`  🗑️ Cleaning ${minrvDatapoints.length} orphaned MinRV datapoints...`);
        for (const d of minrvDatapoints) {
          try {
            await isometricClient.deleteDatapoint(d.id);
          } catch { /* datapoint may be linked; ignore */ }
        }
      }
    } catch (err) {
      logger.warn(`  ⚠️ Cleanup step failed (non-fatal): ${err.message}`);
    }

    const groupedByRtc = new Map();
    for (const inp of inputs) {
      if (inp.value === null || inp.value === undefined || inp.value === '') continue;
      const magnitude = parseFloat(inp.value);
      if (isNaN(magnitude)) {
        errors.push({ inputKey: inp.inputKey, rtcId: inp.rtcId, step: 'validation', error: 'Invalid numeric value' });
        continue;
      }
      if (!groupedByRtc.has(inp.rtcId)) {
        groupedByRtc.set(inp.rtcId, { displayName: inp.componentDisplayName, blueprintKey: inp.blueprintKey, inputs: [], componentInputs: [] });
      }
      groupedByRtc.get(inp.rtcId).inputs.push({ ...inp, magnitude });
    }

    const ts = Date.now().toString(36);
    const rand = Math.random().toString(36).slice(2, 8);

    for (const [rtcId, group] of groupedByRtc) {
      for (const inp of group.inputs) {
        const resolvedUnit = inp.compatibleUnit || inp.unit || 'kg';
        let magnitude = inp.magnitude;

        // Safety: convert if local unit (tonnes) mismatches Isometric target (kg)
        const localUnit = (inp.unit || '').toLowerCase();
        const targetUnit = (resolvedUnit || '').toLowerCase();
        if ((localUnit === 'tonnes' || localUnit === 'tco2' || localUnit === 'tco2e') && (targetUnit === 'kg' || targetUnit === 'kgco2e')) {
          magnitude = magnitude * 1000;
          logger.info(`  ⚖️ Unit conversion: ${inp.magnitude} ${inp.unit} → ${magnitude} ${resolvedUnit}`);
        }

        logger.info(`  📊 Pushing datapoint: ${inp.displayName || inp.inputKey} = ${magnitude} ${resolvedUnit} (compatibleUnit=${inp.compatibleUnit}, rawUnit=${inp.unit})`);
        const refSuffix = `${rtcId}_${inp.inputKey}_${ts}_${rand}`;
        try {
          const dp = await isometricClient.createDatapoint({
            description: `${inp.displayName || inp.inputKey} for ${group.displayName || group.blueprintKey}`,
            display_name: `LCA: ${inp.displayName || inp.inputKey}`,
            project_id: isometricProjectId,
            quantity: { magnitude, unit: resolvedUnit },
            source_ids: [],
            supplier_reference_id: `lca_inp_dp_${refSuffix}`,
            type: 'CONSTANT',
            measured_at: new Date().toISOString(),
          });
          group.componentInputs.push({
            __typename: 'CreateComponentScalarInput',
            datapoint_id: dp.id,
            input_key: inp.inputKey,
          });
        } catch (err) {
          errors.push({ inputKey: inp.inputKey, rtcId, step: 'datapoint', error: err.message, details: err.body });
        }
      }
    }

    const removalTemplateComponents = [];
    for (const [rtcId, group] of groupedByRtc) {
      if (group.componentInputs.length === 0) continue;
      removalTemplateComponents.push({
        removal_template_component_id: rtcId,
        inputs: group.componentInputs,
      });
    }

    if (removalTemplateComponents.length === 0) {
      return { synced, errors, partial: false, removal: null };
    }

    try {
      removal = await isometricClient.createRemoval({
        supplier_reference_id: `minrv_lca_${ts}_${rand}`,
        started_on: startDate,
        completed_on: endDate,
        project_id: isometricProjectId,
        removal_template_id: templateId,
        removal_template_components: removalTemplateComponents,
      });

      for (const [rtcId, group] of groupedByRtc) {
        for (const inp of group.inputs) {
          synced.push({
            rtcId,
            inputKey: inp.inputKey,
            removalId: removal.id,
            magnitude: inp.magnitude,
            unit: inp.compatibleUnit || inp.unit || 'kg',
          });
        }
      }

      // Track in database for dedup / audit
      try {
        await query(
          `INSERT INTO isometric_removals (tenant_id, local_project_id, isometric_removal_id, isometric_project_id, removal_template_id, vintage_start, vintage_end, status, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (isometric_removal_id) DO UPDATE SET metadata = $9, vintage_start = $6, vintage_end = $7`,
          ['default', isometricProjectId, removal.id, isometricProjectId, templateId, startDate, endDate, 'draft',
           JSON.stringify({ pushedAt: new Date().toISOString(), inputCount: synced.length })]
        );
      } catch (dbErr) {
        logger.warn(`  Could not track removal in DB: ${dbErr.message}`);
      }

      // Persist each input value to lca_template_input_values for cross-session retrieval
      for (const [rtcId, group] of groupedByRtc) {
        for (const inp of group.inputs) {
          try {
            await query(
              `INSERT INTO lca_template_input_values (isometric_project_id, template_id, rtc_id, input_key, magnitude, unit, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, NOW())
               ON CONFLICT (isometric_project_id, rtc_id, input_key)
               DO UPDATE SET magnitude = $5, unit = $6, template_id = $2, updated_at = NOW()`,
              [isometricProjectId, templateId, rtcId, inp.inputKey, inp.magnitude, inp.compatibleUnit || inp.unit || 'kg']
            );
          } catch (dbErr) {
            logger.warn(`  Could not persist LCA input ${inp.inputKey} for rtc ${rtcId}: ${dbErr.message}`);
          }
        }
      }

      // Wait for Isometric to compute co2e, then fetch removal detail with per-component co2e
      logger.info(`  ⏳ Waiting for Isometric to compute co2e for removal ${removal.id}...`);
      const MAX_RETRIES = 4;
      const RETRY_DELAY_MS = 3000;
      let removalCo2e = null;
      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
        try {
          const [detail, attributions] = await Promise.all([
            isometricClient.getRemoval(removal.id).catch(() => null),
            isometricClient.getRemovalComponents(removal.id).catch(() => null),
          ]);
          const comps = this._extractRemovalAttributionNodes(attributions || detail);
          const withCo2e = comps.filter((rc) => this._extractCo2eKgFromAttribution(rc) != null);
          logger.info(`  Retry ${attempt}/${MAX_RETRIES}: ${withCo2e.length}/${comps.length} component attributions have co2e`);
          if (withCo2e.length > 0) {
            removalCo2e = {};
            for (const rc of withCo2e) {
              const rtcId = this._extractRemovalTemplateComponentId(rc);
              const co2eKg = this._extractCo2eKgFromAttribution(rc);
              if (rtcId && co2eKg != null) {
                removalCo2e[rtcId] = co2eKg;
              }
            }
            if (withCo2e.length >= comps.length) break;
          }
        } catch (err) {
          logger.warn(`  Retry ${attempt} failed: ${err.message}`);
        }
      }
      if (removalCo2e) {
        removal._componentCo2e = removalCo2e;
        logger.info(`  ✅ Got co2e for ${Object.keys(removalCo2e).length} components from removal detail`);
      } else {
        logger.info(`  ⚠️ Isometric has not computed co2e yet — user should Pull again shortly`);
      }
    } catch (err) {
      errors.push({ step: 'removal', error: err.message, details: err.body });
    }

    const partial = errors.length > 0 && synced.length > 0;
    logger.info(`📊 Removal Data sync complete: ${synced.length} synced, ${errors.length} errors, partial=${partial}, removalId=${removal?.id || 'none'}`);
    return { synced, errors, partial, removal };
  }

  // ============================================================================
  // LCA BIDIRECTIONAL SYNC (Legacy — batch approach)
  // ============================================================================

  /**
   * Sync LCA data bidirectionally between MinRV and Isometric.
   *
   * - For operational emissions (energy, transport, leakage): creates Components
   *   via POST /components using the correct blueprint key
   * - For project emissions (establishment/end-of-life): creates Project Components
   *   via POST /project_components with amortization
   *
   * @param {string} isometricProjectId
   * @param {Array}  lcaEntries - MinRV LCA entries with { parameter, category, calculatedValue, unit, blueprintKey?, inputKey? }
   * @param {string} projectStartDate
   * @param {string} projectEndDate
   * @returns {{ synced, errors, deleted }}
   */
  async syncLCABidirectional(isometricProjectId, lcaEntries, projectStartDate, projectEndDate) {
    logger.info(`🔄 LCA bidirectional sync: ${lcaEntries.length} entries for ${isometricProjectId}`);

    const synced = [];
    const errors = [];
    const deleted = [];

    const PROJECT_EMISSION_CATEGORIES = new Set([
      'project_emissions_data', 'infrastructure', 'embodied_emissions',
    ]);

    // Clean existing MinRV-synced LCA components (both regular and project-scoped)
    try {
      let allNodes = [];
      let cursor;
      let hasMore = true;
      while (hasMore) {
        const params = { project_id: isometricProjectId, first: 50 };
        if (cursor) params.after = cursor;
        const resp = await isometricClient.getComponents(params);
        const nodes = resp?.nodes || [];
        allNodes.push(...nodes);
        hasMore = resp?.page_info?.has_next_page === true;
        cursor = resp?.page_info?.end_cursor;
        if (hasMore && !cursor) break;
      }

      const minrvComponents = allNodes.filter(c =>
        c.supplier_reference_id?.startsWith('lca_') ||
        c.display_name?.startsWith('LCA ')
      );

      for (const comp of minrvComponents) {
        try {
          await isometricClient.deleteComponent(comp.id);
          deleted.push({ componentId: comp.id });
        } catch (err) {
          logger.warn(`  ⚠️ Could not delete component ${comp.id}: ${err.message}`);
        }
      }
      logger.info(`  🗑️ Cleaned ${deleted.length} old MinRV LCA components`);
    } catch (err) {
      logger.warn(`  ⚠️ Cleanup fetch failed: ${err.message}`);
    }

    const startDate = (projectStartDate || new Date().toISOString()).includes('T')
      ? projectStartDate : `${projectStartDate}T00:00:00Z`;
    const endDate = (projectEndDate || new Date().toISOString()).includes('T')
      ? projectEndDate : `${projectEndDate}T00:00:00Z`;

    for (const entry of lcaEntries) {
      const paramName = entry.parameter || entry.PARAMETER;
      const rawValue = parseFloat(entry.calculatedValue ?? entry.VALUE ?? 0);
      const entryUnit = entry.unit || entry.UNIT || 'tCO2e';
      const category = entry.category || 'energy_emissions';

      if (!paramName) { errors.push({ parameter: '(unnamed)', error: 'Missing parameter name' }); continue; }
      if (isNaN(rawValue) || rawValue === 0) { errors.push({ parameter: paramName, error: 'Invalid or zero value' }); continue; }

      const qk = this._resolveQuantityKind(paramName, entryUnit);
      let isoValue = rawValue;
      if (['tCO2e', 'tCO2', 'tonnes'].includes(entryUnit) && qk.unit === 'kgCO2e') {
        isoValue = rawValue * 1000;
      }

      const isProjectEmission = PROJECT_EMISSION_CATEGORIES.has(category);
      const blueprintKey = entry.blueprintKey || 'constant_activity_emissions';
      const inputKey = entry.inputKey || 'constant_activity_emissions';
      const ts = Date.now().toString(36);
      const rand = Math.random().toString(36).slice(2, 8);

      // Create Datapoint
      let datapointId;
      try {
        const dp = await isometricClient.createDatapoint({
          description: `${paramName} — ${category.replace(/_/g, ' ')}`,
          display_name: `LCA: ${paramName}`,
          project_id: isometricProjectId,
          quantity: { magnitude: isoValue, unit: qk.unit },
          source_ids: [],
          supplier_reference_id: `lca_dp_${paramName}_${ts}_${rand}`,
          type: 'CONSTANT',
          measured_at: new Date().toISOString(),
        });
        datapointId = dp.id;
      } catch (err) {
        errors.push({ parameter: paramName, step: 'datapoint', error: err.message });
        continue;
      }

      // Create Component or Project Component depending on category
      let componentId;
      try {
        const displayName = `LCA: ${paramName}`;
        const compRef = `lca_comp_${paramName}_${ts}_${rand}`;
        const compBody = {
          component_blueprint_key: blueprintKey,
          project_id: isometricProjectId,
          display_name: displayName,
          description: `${paramName} — ${category.replace(/_/g, ' ')}. Value: ${rawValue} ${entryUnit}. ${entry.notes || ''}`.trim(),
          activity_started_at: startDate,
          activity_completed_at: endDate,
          supplier_reference_id: compRef,
          inputs: [{
            __typename: 'CreateComponentScalarInput',
            datapoint_id: datapointId,
            input_key: inputKey,
          }],
        };

        if (isProjectEmission) {
          const comp = await isometricClient.createProjectComponent({
            allocation_strategy: entry.allocationStrategy || 'ESTIMATED_PROJECT_TONNAGE',
            component_data: compBody,
          });
          componentId = comp.id;
          logger.info(`  ✅ Project Component ${comp.id} for ${paramName}`);
        } else {
          const comp = await isometricClient.createComponent(compBody);
          componentId = comp.id;
          logger.info(`  ✅ LCA Component ${comp.id} for ${paramName}`);
        }
      } catch (err) {
        errors.push({ parameter: paramName, step: 'component', error: err.message, datapointId });
        continue;
      }

      synced.push({
        parameter: paramName,
        category,
        datapointId,
        componentId,
        isProjectEmission,
        blueprintKey,
        value: isoValue,
        unit: qk.unit,
      });
    }

    logger.info(`🔄 Bidirectional sync complete: ${synced.length} synced, ${deleted.length} cleaned, ${errors.length} errors`);
    return { synced, errors, deleted };
  }

  // ============================================================================
  // CREDIT BATCH CACHING
  // ============================================================================

  /**
   * Sync credit batches from Isometric Registry to local cache
   */
  async syncCreditBatches(tenantId) {
    logger.info(`🔄 Syncing credit batches for tenant: ${tenantId}`);

    try {
      const org = await isometricClient._get(`${isometricClient.registryBase}/organisation`);
      const batches = await isometricClient.getOrganisationCreditBatches(org.id, { first: 100 });

      if (batches.nodes) {
        for (const batch of batches.nodes) {
          await query(
            `INSERT INTO isometric_credit_batches 
             (tenant_id, isometric_credit_batch_id, serial_number, status, credits, credit_kgs,
              issued_at, retired_at, delivered_at, sequestered_on, country_of_issue,
              supplier_id, project_id, owner_org_id, owner_org_name,
              gross_carbon_removed_kg, net_carbon_removed_kg, emissions_kg,
              counterfactuals_kg, losses_kg, last_synced_at, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, CURRENT_TIMESTAMP, $21)
             ON CONFLICT (tenant_id, isometric_credit_batch_id) DO UPDATE SET
               status = $4, credits = $5, credit_kgs = $6, retired_at = $8, delivered_at = $9,
               last_synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP`,
            [
              tenantId, batch.id, batch.serial_number, batch.status,
              batch.size?.credits, batch.size?.credit_kgs,
              batch.issued_at, batch.retired_at, batch.delivered_at,
              batch.sequestered_on, batch.country_of_issue,
              batch.supplier_id, batch.project_id,
              batch.owner?.id, batch.owner?.name,
              batch.carbon_removal_data?.gross_carbon_removed_kg,
              batch.carbon_removal_data?.net_carbon_removed_kg,
              batch.carbon_removal_data?.emissions_kg,
              batch.carbon_removal_data?.counterfactuals_kg,
              batch.carbon_removal_data?.losses_kg,
              JSON.stringify(batch),
            ]
          );
        }

        logger.info(`✅ Synced ${batches.nodes.length} credit batches`);
        return { synced: batches.nodes.length };
      }
    } catch (error) {
      logger.error(`❌ Credit batch sync failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get cached credit batches
   */
  async getCachedCreditBatches(tenantId) {
    const result = await query(
      `SELECT * FROM isometric_credit_batches WHERE tenant_id = $1 ORDER BY issued_at DESC`,
      [tenantId]
    );
    return result.rows;
  }

  // ============================================================================
  // FULL SUBMISSION ORCHESTRATION
  // ============================================================================

  /**
   * Execute the full Certify submission flow for a project
   * This is the main orchestration method that chains all steps together
   */
  async submitFullCertifyFlow(tenantId, localProjectId, {
    isometricProjectId,
    parameters,
    periodStart,
    periodEnd,
    sourceDocuments = [],
    blueprintKey = null,
    removalTemplateId = null,
    ghgStatementReportUrl = null,
  }) {
    logger.info(`🚀 Starting full Certify submission flow for project: ${localProjectId}`);
    const results = {
      sources: [],
      datapoints: [],
      components: [],
      removal: null,
      ghgStatement: null,
      submitted: false,
      errors: [],
    };

    try {
      // Step 1: Create Sources
      for (const doc of sourceDocuments) {
        try {
          const source = await this.createSource(tenantId, localProjectId, doc);
          results.sources.push(source);
        } catch (error) {
          results.errors.push({ step: 'source', error: error.message });
        }
      }
      const sourceIds = results.sources.map(s => s.id);

      // Step 2: Create Datapoints
      const dpResult = await this.createDatapointsFromParameters(
        tenantId, localProjectId, parameters, sourceIds
      );
      results.datapoints = dpResult.results;
      if (dpResult.errors.length > 0) {
        results.errors.push(...dpResult.errors.map(e => ({ step: 'datapoint', ...e })));
      }
      const datapointIds = dpResult.results.map(r => r.datapointId).filter(Boolean);

      // Step 3: Create Components (if blueprint available)
      if (blueprintKey && datapointIds.length > 0) {
        try {
          const component = await this.createComponent(tenantId, localProjectId, {
            blueprintKey,
            datapointIds,
            name: `DMRV Component ${Date.now()}`,
          });
          results.components.push(component);
        } catch (error) {
          results.errors.push({ step: 'component', error: error.message });
        }
      }
      const componentIds = results.components.map(c => c.id).filter(Boolean);

      // Step 4: Create Removal (if template available)
      if (removalTemplateId && componentIds.length > 0) {
        try {
          const removal = await this.createRemoval(tenantId, localProjectId, {
            isometricProjectId,
            templateId: removalTemplateId,
            vintageStart: periodStart,
            vintageEnd: periodEnd,
            componentIds,
          });
          results.removal = removal;
        } catch (error) {
          results.errors.push({ step: 'removal', error: error.message });
        }
      }

      // Step 5: Create GHG Statement
      const removalIds = results.removal ? [results.removal.id] : [];
      try {
        const statement = await this.createGhgStatement(tenantId, localProjectId, {
          isometricProjectId,
          periodStart,
          periodEnd,
          removalIds,
        });
        results.ghgStatement = statement;
      } catch (error) {
        results.errors.push({ step: 'ghg_statement', error: error.message });
      }

      // Step 6: Submit for Verification
      if (results.ghgStatement?.id) {
        try {
          const submitBody = {};
          if (ghgStatementReportUrl) {
            submitBody.ghg_statement_report_url = ghgStatementReportUrl;
          }
          await this.submitGhgStatement(tenantId, results.ghgStatement.id, submitBody);
          results.submitted = true;
        } catch (error) {
          results.errors.push({ step: 'submit', error: error.message });
        }
      }

      logger.info(`✅ Full Certify flow complete. Sources: ${results.sources.length}, Datapoints: ${results.datapoints.length}, Components: ${results.components.length}, Submitted: ${results.submitted}`);

    } catch (error) {
      logger.error(`❌ Full Certify flow error: ${error.message}`);
      results.errors.push({ step: 'orchestration', error: error.message });
    }

    return results;
  }
  // ============================================================================
  // PROJECT EMISSIONS (Certify "Project Emissions" tab)
  // ============================================================================

  async listProjectEmissionBlueprints() {
    logger.info('📋 Fetching all component blueprints from Isometric');
    let allNodes = [];
    let cursor;
    let hasMore = true;
    while (hasMore) {
      const params = { first: 50 };
      if (cursor) params.after = cursor;
      const resp = await isometricClient.getComponentBlueprints(params);
      const nodes = resp?.nodes || resp?.data || (Array.isArray(resp) ? resp : []);
      allNodes.push(...nodes);
      hasMore = resp?.page_info?.has_next_page === true;
      cursor = resp?.page_info?.end_cursor;
      if (hasMore && !cursor) break;
    }
    const nodes = allNodes;

    const enriched = await Promise.all(nodes.map(async (bp) => {
      let detail = bp;
      try {
        detail = await isometricClient.getComponentBlueprint(bp.key);
      } catch { /* use summary */ }
      return {
        key: detail.key || bp.key,
        displayName: detail.display_name || detail.name || bp.key,
        description: detail.description || '',
        tags: detail.tags || [],
        calculationFormula: detail.calculation_formula || detail.formula || null,
        outputQuantityKind: detail.output_quantity_kind || null,
        inputs: (detail.inputs || []).map(inp => ({
          inputKey: inp.input_key,
          displayName: inp.display_name || inp.input_key,
          quantityKind: inp.quantity_kind || null,
          compatibleUnit: inp.compatible_unit || null,
          type: inp.type || 'scalar',
        })),
      };
    }));

    logger.info(`  ✅ Loaded ${enriched.length} blueprints`);
    return enriched;
  }

  async pullExistingProjectEmissions(isometricProjectId) {
    logger.info(`📥 Pulling existing project emissions for ${isometricProjectId}`);

    let allComponents = [];
    let cursor;
    let hasMore = true;
    while (hasMore) {
      const params = { project_id: isometricProjectId, first: 50 };
      if (cursor) params.after = cursor;
      const resp = await isometricClient.getComponents(params);
      const nodes = resp?.nodes || [];
      allComponents.push(...nodes);
      hasMore = resp?.page_info?.has_next_page === true;
      cursor = resp?.page_info?.end_cursor;
      if (hasMore && !cursor) break;
    }

    // Identify project emission components: not linked to removal templates/removals
    // Also include components created directly on Isometric Certify (no removal links, no template links)
    const projectScoped = allComponents.filter(c => {
      if (c.removal_template_component_id || c.removal_id) return false;
      if (c.supplier_reference_id?.startsWith('pe_comp_')) return true;
      if (c.display_name?.startsWith('PE: ')) return true;
      if (c.scope === 'project' || c.scope === 'PROJECT') return true;
      // Include components with project_component allocation (Isometric project emissions)
      if (c.allocation_strategy) return true;
      return false;
    });
    logger.info(`  Found ${projectScoped.length} project-scoped components out of ${allComponents.length} total`);
    // Debug: log non-template, non-removal components that weren't matched
    const unlinked = allComponents.filter(c => !c.removal_template_component_id && !c.removal_id && !projectScoped.includes(c));
    if (unlinked.length > 0 && unlinked.length <= 20) {
      for (const c of unlinked) {
        logger.info(`  Unmatched component: "${c.display_name}" (key=${c.component_blueprint_key}, scope=${c.scope}, ref=${c.supplier_reference_id})`);
      }
    } else if (unlinked.length > 20) {
      logger.info(`  ${unlinked.length} unmatched components (not PE, not LCA-linked)`);
    }

    // Fetch full detail for each PE component (co2e + inputs with datapoint links).
    // The list endpoint may omit inputs or datapoint_id; detail always has them.
    for (const comp of projectScoped) {
      try {
        const detail = await isometricClient.getComponent(comp.id);
        if (detail) {
          if (detail.co2e?.kg != null) comp.co2e = detail.co2e;
          if (detail.inputs?.length) comp.inputs = detail.inputs;
        }
      } catch { /* ignore */ }
    }

    const dpIds = new Set();
    for (const comp of projectScoped) {
      for (const inp of (comp.inputs || [])) {
        if (inp.datapoint_id) dpIds.add(inp.datapoint_id);
      }
    }

    const dpLookup = new Map();
    try {
      const dpResp = await isometricClient.getDatapoints({ project_id: isometricProjectId, first: 50 });
      for (const dp of (dpResp?.nodes || [])) dpLookup.set(dp.id, dp);
    } catch { /* ignore */ }

    const missingIds = [...dpIds].filter(id => !dpLookup.has(id));
    for (const dpId of missingIds) {
      try {
        const dp = await isometricClient.getDatapoint(dpId);
        if (dp) dpLookup.set(dp.id, dp);
      } catch { /* ignore */ }
    }

    const components = projectScoped.map(c => {
      const co2eKg = c.co2e?.kg ?? null;
      const bpKey = c.component_blueprint_key;
      const mappedInputs = (c.inputs || []).map(inp => ({
        inputKey: inp.input_key,
        datapointId: inp.datapoint_id || null,
        currentValue: inp.datapoint_id && dpLookup.has(inp.datapoint_id)
          ? dpLookup.get(inp.datapoint_id).quantity || null
          : null,
      }));
      const localEstimateKg = co2eKg == null
        ? this._computeLocalEstimateKg(bpKey, mappedInputs)
        : null;

      return {
        id: c.id,
        blueprintKey: bpKey,
        displayName: c.display_name,
        description: c.description || '',
        supplierReferenceId: c.supplier_reference_id,
        scope: c.scope,
        co2eKg,
        localEstimateKg,
        activityStartedAt: c.activity_started_at || null,
        activityCompletedAt: c.activity_completed_at || null,
        inputs: mappedInputs,
      };
    });

    return { components, total: components.length };
  }

  async addProjectEmissionComponent(isometricProjectId, blueprintKey, inputs, allocationStrategy, periodStart, periodEnd) {
    logger.info(`➕ Adding project emission: blueprint=${blueprintKey}, ${inputs.length} inputs for ${isometricProjectId}`);

    const errors = [];
    const createdDatapoints = [];
    const ts = Date.now().toString(36);
    const rand = Math.random().toString(36).slice(2, 8);

    let bpDetail;
    try {
      bpDetail = await isometricClient.getComponentBlueprint(blueprintKey);
    } catch { bpDetail = null; }

    for (const inp of inputs) {
      const magnitude = parseFloat(inp.value);
      if (isNaN(magnitude)) {
        errors.push({ inputKey: inp.inputKey, step: 'validation', error: 'Invalid numeric value' });
        continue;
      }
      const resolvedUnit = inp.compatibleUnit || inp.unit || 'kg';
      try {
        const dp = await isometricClient.createDatapoint({
          description: `${inp.displayName || inp.inputKey} for ${blueprintKey}`,
          display_name: `PE: ${inp.displayName || inp.inputKey}`,
          project_id: isometricProjectId,
          quantity: { magnitude, unit: resolvedUnit },
          source_ids: [],
          supplier_reference_id: `pe_dp_${blueprintKey}_${inp.inputKey}_${ts}_${rand}`,
          type: 'CONSTANT',
          measured_at: new Date().toISOString(),
        });
        createdDatapoints.push({ inputKey: inp.inputKey, datapointId: dp.id, magnitude, unit: resolvedUnit });
      } catch (err) {
        errors.push({ inputKey: inp.inputKey, step: 'datapoint', error: err.message });
      }
    }

    if (createdDatapoints.length === 0) {
      return { success: false, errors, component: null };
    }

    const startDate = (periodStart || new Date().toISOString()).split('T')[0];
    const endDate = (periodEnd || new Date().toISOString()).split('T')[0];
    const bpName = bpDetail?.display_name || bpDetail?.name || blueprintKey;

    try {
      const component = await isometricClient.createProjectComponent({
        allocation_strategy: allocationStrategy || 'ESTIMATED_PROJECT_TONNAGE',
        component_data: {
          component_blueprint_key: blueprintKey,
          project_id: isometricProjectId,
          display_name: `PE: ${bpName}`,
          description: `Project emission component created via MinRV`,
          activity_started_at: `${startDate}T00:00:00Z`,
          activity_completed_at: `${endDate}T23:59:59Z`,
          supplier_reference_id: `pe_comp_${blueprintKey}_${ts}_${rand}`,
          inputs: createdDatapoints.map(dp => ({
            __typename: 'CreateComponentScalarInput',
            datapoint_id: dp.datapointId,
            input_key: dp.inputKey,
          })),
        },
      });

      logger.info(`  ✅ Created project component ${component.id} (${bpName})`);
      return {
        success: true,
        errors,
        component: {
          id: component.id,
          blueprintKey,
          displayName: component.display_name || bpName,
          co2eKg: component.co2e?.kg ?? null,
          datapoints: createdDatapoints,
        },
      };
    } catch (err) {
      errors.push({ step: 'project_component', error: err.message, details: err.body });
      return { success: false, errors, component: null };
    }
  }

  async deleteProjectEmissionComponent(componentId) {
    logger.info(`🗑️ Deleting project emission component ${componentId}`);
    try {
      const comp = await isometricClient.getComponent(componentId);
      const dpIds = (comp?.inputs || []).map(i => i.datapoint_id).filter(Boolean);

      await isometricClient.deleteComponent(componentId);
      logger.info(`  ✅ Deleted component ${componentId}`);

      const deletedDps = [];
      for (const dpId of dpIds) {
        try {
          await isometricClient.deleteDatapoint(dpId);
          deletedDps.push(dpId);
        } catch (err) {
          logger.warn(`  ⚠️ Could not delete datapoint ${dpId}: ${err.message}`);
        }
      }
      return { success: true, deletedComponentId: componentId, deletedDatapoints: deletedDps };
    } catch (err) {
      logger.error(`  ❌ Failed to delete component ${componentId}: ${err.message}`);
      return { success: false, error: err.message };
    }
  }
}

export default new IsometricCertifyService();
