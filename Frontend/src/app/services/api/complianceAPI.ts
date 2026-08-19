/**
 * Compliance API Service
 * API calls for Puro/Isometric compliance features
 */

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || '/api').replace(/\/$/, '');

// ============================================================================
// REVERSAL EVENTS (Per Puro GSC2024 Section 4.7)
// ============================================================================

export interface ReversalEvent {
  id?: number;
  event_id?: string;
  event_type: 'storage_leakage' | 'pipeline_leakage' | 'well_integrity_failure' | 'seismic_event' | 'equipment_failure' | 'other';
  t_start: string;
  t_end?: string;
  delta_t_days?: number;
  r_flux_rate?: number;
  m_co2e_total?: number;
  quantification_method?: 'direct_measurement' | 'conservative_estimation' | 'flux_duration_calculation';
  detection_method?: string;
  detection_date?: string;
  remedial_measures?: string;
  remediation_complete?: boolean;
  remediation_date?: string;
  evidence_files?: string[];
  notes?: string;
}

export async function getReversalEvents(subprojectId: string): Promise<{
  success: boolean;
  events: ReversalEvent[];
  summary: { total_events: number; total_e_reversal: number; open_events: number };
}> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/reversals`);
  return res.json();
}

export async function createReversalEvent(subprojectId: string, event: ReversalEvent): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/reversals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event)
  });
  return res.json();
}

export async function updateReversalEvent(eventId: string, updates: Partial<ReversalEvent>): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/reversals/${eventId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  });
  return res.json();
}

export async function deleteReversalEvent(eventId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/reversals/${eventId}`, {
    method: 'DELETE'
  });
  return res.json();
}

// ============================================================================
// STORAGE PERMITS (Per Puro GSC2024 Section 3.2)
// ============================================================================

export interface StoragePermit {
  id?: number;
  permit_number: string;
  permit_type: 'storage_permit' | 'environmental_permit' | 'injection_permit' | 'monitoring_permit' | 'closure_permit' | 'other';
  issuing_authority: string;
  jurisdiction?: string;
  country_code?: string;
  issue_date: string;
  expiry_date?: string;
  renewal_date?: string;
  status?: 'active' | 'expired' | 'pending_renewal' | 'suspended' | 'revoked';
  storage_site_name?: string;
  storage_type?: 'depleted_oil_gas_reservoir' | 'saline_aquifer' | 'mafic_ultramafic_formation' | 'mineral_carbonation' | 'other';
  permitted_capacity_tonnes?: number;
  permitted_injection_rate?: number;
  permit_document_url?: string;
  conditions?: string;
  notes?: string;
}

export async function getStoragePermits(subprojectId: string): Promise<{
  success: boolean;
  permits: StoragePermit[];
  summary: any;
  alerts: any[];
}> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/permits`);
  return res.json();
}

export async function createStoragePermit(subprojectId: string, permit: StoragePermit): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/permits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(permit)
  });
  return res.json();
}

export async function updateStoragePermit(permitId: string, updates: Partial<StoragePermit>): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/permits/${permitId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  });
  return res.json();
}

export async function deleteStoragePermit(permitId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/permits/${permitId}`, {
    method: 'DELETE'
  });
  return res.json();
}

// ============================================================================
// BIOMASS SUSTAINABILITY (Per Puro GSC2024 Section 3.7)
// ============================================================================

export interface BiomassSustainability {
  id?: number;
  feedstock_type: 'end_of_life_materials' | 'agricultural_residues' | 'forestry_residues' | 'energy_crops' | 'forest_biomass' | 'municipal_waste' | 'industrial_waste' | 'other';
  feedstock_description?: string;
  origin_country?: string;
  origin_region?: string;
  supplier_name?: string;
  certification_type?: 'FSC' | 'PEFC' | 'SBP' | 'ISCC' | 'RSB' | 'puro_biomass_criteria' | 'other' | 'none';
  certification_number?: string;
  certification_expiry?: string;
  certification_document_url?: string;
  no_deforestation?: boolean;
  no_land_conversion?: boolean;
  no_food_feed_competition?: boolean;
  sustainable_harvesting?: boolean;
  legal_compliance?: boolean;
  total_biomass_tonnes?: number;
  eligible_biomass_tonnes?: number;
  f_eligible_biomass?: number;
  monitoring_period_start?: string;
  monitoring_period_end?: string;
  notes?: string;
}

export async function getBiomassSustainability(subprojectId: string): Promise<{
  success: boolean;
  records: BiomassSustainability[];
  summary: any;
}> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/biomass`);
  return res.json();
}

export async function createBiomassSustainability(subprojectId: string, data: BiomassSustainability): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/biomass`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  return res.json();
}

export async function deleteBiomassSustainability(recordId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/biomass/${recordId}`, {
    method: 'DELETE'
  });
  return res.json();
}

// ============================================================================
// RADIOCARBON ANALYSIS (Per Rule 4.4.5(c))
// ============================================================================

export interface RadiocarbonAnalysis {
  id?: number;
  sample_id?: string;
  sample_date: string;
  sample_location?: string;
  analysis_method: 'ISO_13833' | 'ASTM_D6866' | 'other';
  laboratory_name: string;
  laboratory_accreditation?: string;
  analysis_date: string;
  biogenic_fraction: number;
  fossil_fraction?: number;
  uncertainty_percent?: number;
  f_eligible_source?: number;
  replicate_count?: number;
  qc_passed?: boolean;
  analysis_report_url?: string;
  notes?: string;
}

export async function getRadiocarbonAnalysis(subprojectId: string): Promise<{
  success: boolean;
  analyses: RadiocarbonAnalysis[];
  summary: any;
}> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/radiocarbon`);
  return res.json();
}

export async function createRadiocarbonAnalysis(subprojectId: string, data: RadiocarbonAnalysis): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/radiocarbon`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  return res.json();
}

export async function deleteRadiocarbonAnalysis(recordId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/radiocarbon/${recordId}`, {
    method: 'DELETE'
  });
  return res.json();
}

// ============================================================================
// UNCERTAINTY ASSESSMENTS (Per Section 4.8)
// ============================================================================

export interface UncertaintyAssessment {
  id?: number;
  monitoring_period_start: string;
  monitoring_period_end: string;
  assessment_date?: string;
  quantification_method: 'variance_propagation' | 'monte_carlo' | 'expert_judgment' | 'literature_values' | 'flat_assumption';
  monte_carlo_iterations?: number;
  confidence_level?: number;
  overall_uncertainty_percent: number;
  overall_uncertainty_tonnes?: number;
  parameter_uncertainties?: Record<string, { value: number; source: string; material: boolean }>;
  material_sources?: string[];
  sensitivity_analysis?: any;
  assessment_report_url?: string;
  methodology_reference?: string;
  notes?: string;
  assessed_by?: string;
}

export async function getUncertaintyAssessments(subprojectId: string): Promise<{
  success: boolean;
  assessments: UncertaintyAssessment[];
  latest: UncertaintyAssessment | null;
}> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/uncertainty`);
  return res.json();
}

export async function createUncertaintyAssessment(subprojectId: string, data: UncertaintyAssessment): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/uncertainty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  return res.json();
}

export async function deleteUncertaintyAssessment(recordId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/uncertainty/${recordId}`, {
    method: 'DELETE'
  });
  return res.json();
}

export async function runMonteCarloSimulation(subprojectId: string, iterations: number = 10000): Promise<{
  success: boolean;
  simulation: {
    iterations: number;
    mean_net_removal: number;
    std_dev: number;
    uncertainty_percent: number;
    confidence_interval_90: { lower: number; upper: number };
    distribution_summary: { min: number; max: number; median: number };
  };
}> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/uncertainty/monte-carlo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ iterations })
  });
  return res.json();
}

// ============================================================================
// EMBODIED EMISSIONS (Per Section 5.2.6)
// ============================================================================

export interface EmbodiedEmission {
  id?: number;
  asset_name: string;
  asset_category: 'capture_equipment' | 'transport_infrastructure' | 'injection_equipment' | 'monitoring_equipment' | 'buildings' | 'other';
  material_type: 'steel' | 'cement' | 'concrete' | 'aluminum' | 'copper' | 'plastics' | 'other';
  material_quantity: number;
  material_unit?: string;
  emission_factor: number;
  emission_factor_source?: string;
  emission_factor_year?: number;
  total_embodied_emissions_kg?: number;
  total_embodied_emissions_tonnes?: number;
  installation_date?: string;
  expected_lifetime_years?: number;
  amortization_start_date?: string;
  amortization_end_date?: string;
  annual_amortized_emissions?: number;
  monitoring_period_start?: string;
  monitoring_period_end?: string;
  lca_report_url?: string;
  notes?: string;
}

export async function getEmbodiedEmissions(subprojectId: string): Promise<{
  success: boolean;
  emissions: EmbodiedEmission[];
  summary: any;
}> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/embodied`);
  return res.json();
}

export async function createEmbodiedEmission(subprojectId: string, data: EmbodiedEmission): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/embodied`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  return res.json();
}

export async function deleteEmbodiedEmission(recordId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/compliance/embodied/${recordId}`, {
    method: 'DELETE'
  });
  return res.json();
}

// ============================================================================
// COMPLIANCE DASHBOARD
// ============================================================================

export interface ComplianceDashboard {
  success: boolean;
  compliance: {
    score: string;
    percentage: number;
    status: 'FULLY_COMPLIANT' | 'MOSTLY_COMPLIANT' | 'NEEDS_ATTENTION';
    checks: Array<{
      item: string;
      status: 'compliant' | 'missing' | 'not_applicable';
      detail: string;
    }>;
  };
}

export async function getComplianceDashboard(subprojectId: string): Promise<ComplianceDashboard> {
  const res = await fetch(`${API_BASE}/compliance/subprojects/${subprojectId}/compliance`);
  return res.json();
}

