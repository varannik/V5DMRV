-- ============================================================================
-- Migration: Puro/Isometric Compliance Features
-- Version: 007
-- Date: 2024-12-09
-- Description: Adds tables for reversal events, storage permits, biomass 
--              sustainability, radiocarbon analysis, and uncertainty tracking
-- ============================================================================

-- ============================================================================
-- 1. REVERSAL EVENTS TABLE
-- Per Puro GSC2024 Section 4.7 - Tracks CO2 leakage from storage reservoir
-- ============================================================================
CREATE TABLE IF NOT EXISTS reversal_events (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    
    -- Event identification
    event_id VARCHAR(50) UNIQUE NOT NULL,
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN (
        'storage_leakage',
        'pipeline_leakage', 
        'well_integrity_failure',
        'seismic_event',
        'equipment_failure',
        'other'
    )),
    
    -- Timing (Per Rule 4.7.3)
    t_start TIMESTAMP NOT NULL,
    t_end TIMESTAMP,
    delta_t_days NUMERIC(10,2), -- Calculated duration
    
    -- Emissions quantification (Per Equation 12 & 13)
    r_flux_rate NUMERIC(15,6), -- tCO2e/day - average flux during event
    m_co2e_total NUMERIC(15,6), -- tCO2e - total mass emitted
    quantification_method VARCHAR(50) CHECK (quantification_method IN (
        'direct_measurement',
        'conservative_estimation',
        'flux_duration_calculation'
    )),
    
    -- Detection and response
    detection_method VARCHAR(100),
    detection_date TIMESTAMP,
    remedial_measures TEXT,
    remediation_complete BOOLEAN DEFAULT FALSE,
    remediation_date TIMESTAMP,
    
    -- Documentation
    evidence_files JSONB DEFAULT '[]'::jsonb, -- Array of file URLs
    notes TEXT,
    
    -- Audit trail
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Foreign key constraints
    CONSTRAINT fk_reversal_subproject 
        FOREIGN KEY (subproject_id) 
        REFERENCES subprojects(subproject_id) ON DELETE CASCADE
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_reversal_events_subproject ON reversal_events(subproject_id);
CREATE INDEX IF NOT EXISTS idx_reversal_events_tenant ON reversal_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_reversal_events_dates ON reversal_events(t_start, t_end);

-- ============================================================================
-- 2. STORAGE PERMITS TABLE
-- Per Puro GSC2024 Section 3.2 - Tracks regulatory permits for storage
-- ============================================================================
CREATE TABLE IF NOT EXISTS storage_permits (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    
    -- Permit identification
    permit_number VARCHAR(100) UNIQUE NOT NULL,
    permit_type VARCHAR(50) NOT NULL CHECK (permit_type IN (
        'storage_permit',
        'environmental_permit',
        'injection_permit',
        'monitoring_permit',
        'closure_permit',
        'other'
    )),
    
    -- Issuing authority
    issuing_authority VARCHAR(200) NOT NULL,
    jurisdiction VARCHAR(100),
    country_code VARCHAR(3),
    
    -- Validity period
    issue_date DATE NOT NULL,
    expiry_date DATE,
    renewal_date DATE,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN (
        'active',
        'expired',
        'pending_renewal',
        'suspended',
        'revoked'
    )),
    
    -- Storage site details
    storage_site_name VARCHAR(200),
    storage_type VARCHAR(50) CHECK (storage_type IN (
        'depleted_oil_gas_reservoir',
        'saline_aquifer',
        'mafic_ultramafic_formation',
        'mineral_carbonation',
        'other'
    )),
    permitted_capacity_tonnes NUMERIC(15,2),
    permitted_injection_rate NUMERIC(15,6), -- tonnes/day
    
    -- Documentation
    permit_document_url TEXT,
    supporting_documents JSONB DEFAULT '[]'::jsonb,
    conditions TEXT,
    notes TEXT,
    
    -- Notifications
    expiry_notification_sent BOOLEAN DEFAULT FALSE,
    expiry_notification_date TIMESTAMP,
    
    -- Audit trail
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Foreign key constraints
    CONSTRAINT fk_permit_subproject 
        FOREIGN KEY (subproject_id) 
        REFERENCES subprojects(subproject_id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_storage_permits_subproject ON storage_permits(subproject_id);
CREATE INDEX IF NOT EXISTS idx_storage_permits_expiry ON storage_permits(expiry_date);
CREATE INDEX IF NOT EXISTS idx_storage_permits_status ON storage_permits(status);

-- ============================================================================
-- 3. BIOMASS SUSTAINABILITY TABLE
-- Per Puro GSC2024 Section 3.7 - Tracks biomass sourcing criteria for BECCS
-- ============================================================================
CREATE TABLE IF NOT EXISTS biomass_sustainability (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    
    -- Biomass identification
    feedstock_type VARCHAR(100) NOT NULL CHECK (feedstock_type IN (
        'end_of_life_materials',
        'agricultural_residues',
        'forestry_residues',
        'energy_crops',
        'forest_biomass',
        'municipal_waste',
        'industrial_waste',
        'other'
    )),
    feedstock_description TEXT,
    
    -- Origin and traceability
    origin_country VARCHAR(100),
    origin_region VARCHAR(200),
    supplier_name VARCHAR(200),
    supply_chain_documentation JSONB DEFAULT '[]'::jsonb,
    
    -- Certification (Per Section 3.7)
    certification_type VARCHAR(50) CHECK (certification_type IN (
        'FSC',
        'PEFC',
        'SBP',
        'ISCC',
        'RSB',
        'puro_biomass_criteria',
        'other',
        'none'
    )),
    certification_number VARCHAR(100),
    certification_expiry DATE,
    certification_document_url TEXT,
    
    -- Sustainability criteria compliance
    no_deforestation BOOLEAN DEFAULT TRUE,
    no_land_conversion BOOLEAN DEFAULT TRUE,
    no_food_feed_competition BOOLEAN DEFAULT TRUE,
    sustainable_harvesting BOOLEAN DEFAULT TRUE,
    legal_compliance BOOLEAN DEFAULT TRUE,
    
    -- Eligibility fraction calculation
    total_biomass_tonnes NUMERIC(15,6),
    eligible_biomass_tonnes NUMERIC(15,6),
    f_eligible_biomass NUMERIC(5,4) DEFAULT 1.0, -- 0.0 to 1.0
    
    -- Monitoring period
    monitoring_period_start DATE,
    monitoring_period_end DATE,
    
    -- Audit trail
    verified_by VARCHAR(200),
    verification_date DATE,
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Foreign key constraints
    CONSTRAINT fk_biomass_subproject 
        FOREIGN KEY (subproject_id) 
        REFERENCES subprojects(subproject_id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_biomass_subproject ON biomass_sustainability(subproject_id);
CREATE INDEX IF NOT EXISTS idx_biomass_certification ON biomass_sustainability(certification_type);

-- ============================================================================
-- 4. RADIOCARBON ANALYSIS TABLE
-- Per Puro GSC2024 Rule 4.4.5(c) - 14C analysis for mixed CO2 sources
-- ============================================================================
CREATE TABLE IF NOT EXISTS radiocarbon_analysis (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    
    -- Sample identification
    sample_id VARCHAR(100) UNIQUE NOT NULL,
    sample_date TIMESTAMP NOT NULL,
    sample_location VARCHAR(200),
    
    -- Analysis details (Per ISO 13833 or ASTM D6866)
    analysis_method VARCHAR(50) NOT NULL CHECK (analysis_method IN (
        'ISO_13833',
        'ASTM_D6866',
        'other'
    )),
    laboratory_name VARCHAR(200) NOT NULL,
    laboratory_accreditation VARCHAR(100),
    analysis_date DATE NOT NULL,
    
    -- Results
    biogenic_fraction NUMERIC(5,4) NOT NULL, -- 0.0 to 1.0
    fossil_fraction NUMERIC(5,4) NOT NULL, -- 0.0 to 1.0
    uncertainty_percent NUMERIC(5,2),
    
    -- Calculated F_eligible_source
    f_eligible_source NUMERIC(5,4) NOT NULL, -- biogenic_fraction
    
    -- Quality control
    replicate_count INTEGER DEFAULT 1,
    qc_passed BOOLEAN DEFAULT TRUE,
    
    -- Documentation
    analysis_report_url TEXT,
    raw_data_url TEXT,
    notes TEXT,
    
    -- Audit trail
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Constraints
    CONSTRAINT check_fractions_sum CHECK (biogenic_fraction + fossil_fraction <= 1.01),
    CONSTRAINT fk_radiocarbon_subproject 
        FOREIGN KEY (subproject_id) 
        REFERENCES subprojects(subproject_id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_radiocarbon_subproject ON radiocarbon_analysis(subproject_id);
CREATE INDEX IF NOT EXISTS idx_radiocarbon_sample_date ON radiocarbon_analysis(sample_date);

-- ============================================================================
-- 5. UNCERTAINTY ASSESSMENTS TABLE
-- Per Puro GSC2024 Section 4.8 - Tracks uncertainty quantification
-- ============================================================================
CREATE TABLE IF NOT EXISTS uncertainty_assessments (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    
    -- Assessment period
    monitoring_period_start DATE NOT NULL,
    monitoring_period_end DATE NOT NULL,
    assessment_date DATE DEFAULT CURRENT_DATE,
    
    -- Method (Per Rule 4.8.4)
    quantification_method VARCHAR(50) NOT NULL CHECK (quantification_method IN (
        'variance_propagation',
        'monte_carlo',
        'expert_judgment',
        'literature_values',
        'flat_assumption'
    )),
    monte_carlo_iterations INTEGER,
    confidence_level NUMERIC(5,2) DEFAULT 95.0, -- e.g., 95%
    
    -- Overall uncertainty (Per Rule 4.8.4(c))
    overall_uncertainty_percent NUMERIC(5,2) NOT NULL,
    overall_uncertainty_tonnes NUMERIC(15,6),
    
    -- Parameter-level uncertainties (JSONB for flexibility)
    parameter_uncertainties JSONB DEFAULT '{}'::jsonb,
    /* Example structure:
    {
        "m_fluid": {"value": 2.0, "source": "calibration", "material": true},
        "F_CO2": {"value": 1.0, "source": "gas_chromatography", "material": true},
        "E_capture": {"value": 5.0, "source": "emission_factors", "material": false}
    }
    */
    
    -- Material sources (Per Rule 4.8.2 - ≥1% effect on Output)
    material_sources JSONB DEFAULT '[]'::jsonb,
    /* Example: ["m_fluid", "F_CO2", "E_capture"] */
    
    -- Sensitivity analysis results
    sensitivity_analysis JSONB DEFAULT '{}'::jsonb,
    
    -- Documentation
    assessment_report_url TEXT,
    methodology_reference TEXT,
    notes TEXT,
    
    -- Audit trail
    assessed_by VARCHAR(200),
    verified_by VARCHAR(200),
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Foreign key constraints
    CONSTRAINT fk_uncertainty_subproject 
        FOREIGN KEY (subproject_id) 
        REFERENCES subprojects(subproject_id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_uncertainty_subproject ON uncertainty_assessments(subproject_id);
CREATE INDEX IF NOT EXISTS idx_uncertainty_period ON uncertainty_assessments(monitoring_period_start, monitoring_period_end);

-- ============================================================================
-- 6. EMBODIED EMISSIONS TABLE
-- Per Puro GSC2024 Section 5 - LCA with amortization tracking
-- ============================================================================
CREATE TABLE IF NOT EXISTS embodied_emissions (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    
    -- Asset identification
    asset_name VARCHAR(200) NOT NULL,
    asset_category VARCHAR(50) NOT NULL CHECK (asset_category IN (
        'capture_equipment',
        'transport_infrastructure',
        'injection_equipment',
        'monitoring_equipment',
        'buildings',
        'other'
    )),
    
    -- Material composition
    material_type VARCHAR(50) NOT NULL CHECK (material_type IN (
        'steel',
        'cement',
        'concrete',
        'aluminum',
        'copper',
        'plastics',
        'other'
    )),
    material_quantity NUMERIC(15,6) NOT NULL,
    material_unit VARCHAR(20) NOT NULL, -- kg, tonnes, m3
    
    -- Emission factors
    emission_factor NUMERIC(15,6) NOT NULL, -- kgCO2e per unit
    emission_factor_source VARCHAR(200),
    emission_factor_year INTEGER,
    
    -- Total embodied emissions
    total_embodied_emissions_kg NUMERIC(15,6) NOT NULL,
    total_embodied_emissions_tonnes NUMERIC(15,6) NOT NULL,
    
    -- Amortization (Per Section 5.2.6)
    installation_date DATE,
    expected_lifetime_years INTEGER NOT NULL DEFAULT 20,
    amortization_start_date DATE,
    amortization_end_date DATE,
    annual_amortized_emissions NUMERIC(15,6), -- tonnes/year
    
    -- Current period allocation
    monitoring_period_start DATE,
    monitoring_period_end DATE,
    period_emissions_tonnes NUMERIC(15,6), -- Prorated for period
    
    -- Documentation
    lca_report_url TEXT,
    manufacturer_data_url TEXT,
    notes TEXT,
    
    -- Audit trail
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Foreign key constraints
    CONSTRAINT fk_embodied_subproject 
        FOREIGN KEY (subproject_id) 
        REFERENCES subprojects(subproject_id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_embodied_subproject ON embodied_emissions(subproject_id);
CREATE INDEX IF NOT EXISTS idx_embodied_category ON embodied_emissions(asset_category);

-- ============================================================================
-- 7. TRIGGER FUNCTIONS FOR AUTO-UPDATES
-- ============================================================================

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply triggers to all new tables
DROP TRIGGER IF EXISTS update_reversal_events_updated_at ON reversal_events;
CREATE TRIGGER update_reversal_events_updated_at 
    BEFORE UPDATE ON reversal_events 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_storage_permits_updated_at ON storage_permits;
CREATE TRIGGER update_storage_permits_updated_at 
    BEFORE UPDATE ON storage_permits 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_biomass_sustainability_updated_at ON biomass_sustainability;
CREATE TRIGGER update_biomass_sustainability_updated_at 
    BEFORE UPDATE ON biomass_sustainability 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_radiocarbon_analysis_updated_at ON radiocarbon_analysis;
CREATE TRIGGER update_radiocarbon_analysis_updated_at 
    BEFORE UPDATE ON radiocarbon_analysis 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_uncertainty_assessments_updated_at ON uncertainty_assessments;
CREATE TRIGGER update_uncertainty_assessments_updated_at 
    BEFORE UPDATE ON uncertainty_assessments 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_embodied_emissions_updated_at ON embodied_emissions;
CREATE TRIGGER update_embodied_emissions_updated_at 
    BEFORE UPDATE ON embodied_emissions 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- 8. HELPER VIEWS FOR COMPLIANCE DASHBOARD
-- ============================================================================

-- View: Total reversal emissions per subproject
CREATE OR REPLACE VIEW v_reversal_summary AS
SELECT 
    subproject_id,
    COUNT(*) as total_events,
    SUM(m_co2e_total) as total_e_reversal,
    MIN(t_start) as first_event,
    MAX(t_end) as last_event,
    SUM(CASE WHEN remediation_complete THEN 0 ELSE 1 END) as open_events
FROM reversal_events
GROUP BY subproject_id;

-- View: Permit status summary
CREATE OR REPLACE VIEW v_permit_status AS
SELECT 
    subproject_id,
    COUNT(*) as total_permits,
    SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active_permits,
    SUM(CASE WHEN expiry_date < CURRENT_DATE + INTERVAL '90 days' THEN 1 ELSE 0 END) as expiring_soon,
    SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) as expired_permits
FROM storage_permits
GROUP BY subproject_id;

-- View: Embodied emissions summary with amortization
CREATE OR REPLACE VIEW v_embodied_summary AS
SELECT 
    subproject_id,
    SUM(total_embodied_emissions_tonnes) as total_embodied_tonnes,
    SUM(annual_amortized_emissions) as annual_amortized_tonnes,
    AVG(expected_lifetime_years) as avg_lifetime_years
FROM embodied_emissions
GROUP BY subproject_id;

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

