import pgPool from '../../config/db.js';

export const createComplianceTables = async () => {
  const client = await pgPool.connect();
  try {
    console.log('🚀 Creating Compliance Tables...');
    await client.query('BEGIN');

    // 1. Reversal Events Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS reversal_events (
        id SERIAL PRIMARY KEY,
        tenant_id UUID REFERENCES tenants(tenant_id),
        subproject_id UUID REFERENCES subprojects(subproject_id),
        event_id VARCHAR(50) UNIQUE NOT NULL,
        event_type VARCHAR(50) NOT NULL,
        t_start TIMESTAMPTZ NOT NULL,
        t_end TIMESTAMPTZ,
        delta_t_days NUMERIC,
        r_flux_rate NUMERIC,
        m_co2e_total NUMERIC,
        quantification_method VARCHAR(50),
        detection_method TEXT,
        detection_date TIMESTAMPTZ,
        remedial_measures TEXT,
        remediation_complete BOOLEAN DEFAULT FALSE,
        remediation_date TIMESTAMPTZ,
        evidence_files TEXT[],
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ reversal_events table ready');

    // 2. Storage Permits Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS storage_permits (
        id SERIAL PRIMARY KEY,
        tenant_id UUID REFERENCES tenants(tenant_id),
        subproject_id UUID REFERENCES subprojects(subproject_id),
        permit_number VARCHAR(100) NOT NULL,
        permit_type VARCHAR(50) NOT NULL,
        issuing_authority VARCHAR(255),
        jurisdiction VARCHAR(100),
        country_code VARCHAR(10),
        issue_date DATE,
        expiry_date DATE,
        renewal_date DATE,
        status VARCHAR(50) DEFAULT 'active',
        storage_site_name VARCHAR(255),
        storage_type VARCHAR(100),
        permitted_capacity_tonnes NUMERIC,
        permitted_injection_rate NUMERIC,
        permit_document_url TEXT,
        conditions TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ storage_permits table ready');

    // 3. Biomass Sustainability Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS biomass_sustainability (
        id SERIAL PRIMARY KEY,
        tenant_id UUID REFERENCES tenants(tenant_id),
        subproject_id UUID REFERENCES subprojects(subproject_id),
        feedstock_type VARCHAR(50) NOT NULL,
        feedstock_description TEXT,
        origin_country VARCHAR(100),
        origin_region VARCHAR(100),
        supplier_name VARCHAR(255),
        certification_type VARCHAR(50),
        certification_number VARCHAR(100),
        certification_expiry DATE,
        certification_document_url TEXT,
        no_deforestation BOOLEAN DEFAULT TRUE,
        no_land_conversion BOOLEAN DEFAULT TRUE,
        no_food_feed_competition BOOLEAN DEFAULT TRUE,
        sustainable_harvesting BOOLEAN DEFAULT TRUE,
        legal_compliance BOOLEAN DEFAULT TRUE,
        total_biomass_tonnes NUMERIC,
        eligible_biomass_tonnes NUMERIC,
        f_eligible_biomass NUMERIC DEFAULT 1.0,
        monitoring_period_start DATE,
        monitoring_period_end DATE,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ biomass_sustainability table ready');

    // 4. Radiocarbon Analysis Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS radiocarbon_analysis (
        id SERIAL PRIMARY KEY,
        tenant_id UUID REFERENCES tenants(tenant_id),
        subproject_id UUID REFERENCES subprojects(subproject_id),
        sample_id VARCHAR(50) NOT NULL,
        sample_date TIMESTAMPTZ NOT NULL,
        sample_location TEXT,
        analysis_method VARCHAR(50),
        laboratory_name VARCHAR(255),
        laboratory_accreditation TEXT,
        analysis_date DATE,
        biogenic_fraction NUMERIC,
        fossil_fraction NUMERIC,
        uncertainty_percent NUMERIC,
        f_eligible_source NUMERIC,
        replicate_count INTEGER DEFAULT 1,
        qc_passed BOOLEAN DEFAULT TRUE,
        analysis_report_url TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ radiocarbon_analysis table ready');

    // 5. Uncertainty Assessments Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS uncertainty_assessments (
        id SERIAL PRIMARY KEY,
        tenant_id UUID REFERENCES tenants(tenant_id),
        subproject_id UUID REFERENCES subprojects(subproject_id),
        monitoring_period_start DATE NOT NULL,
        monitoring_period_end DATE NOT NULL,
        assessment_date TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        quantification_method VARCHAR(50),
        monte_carlo_iterations INTEGER,
        confidence_level NUMERIC DEFAULT 95,
        overall_uncertainty_percent NUMERIC,
        overall_uncertainty_tonnes NUMERIC,
        parameter_uncertainties JSONB,
        material_sources JSONB,
        sensitivity_analysis JSONB,
        assessment_report_url TEXT,
        methodology_reference TEXT,
        notes TEXT,
        assessed_by VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ uncertainty_assessments table ready');

    // 6. Embodied Emissions Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS embodied_emissions (
        id SERIAL PRIMARY KEY,
        tenant_id UUID REFERENCES tenants(tenant_id),
        subproject_id UUID REFERENCES subprojects(subproject_id),
        asset_name VARCHAR(255) NOT NULL,
        asset_category VARCHAR(50),
        material_type VARCHAR(50),
        material_quantity NUMERIC,
        material_unit VARCHAR(20),
        emission_factor NUMERIC,
        emission_factor_source TEXT,
        emission_factor_year INTEGER,
        total_embodied_emissions_kg NUMERIC,
        total_embodied_emissions_tonnes NUMERIC,
        installation_date DATE,
        expected_lifetime_years INTEGER DEFAULT 20,
        amortization_start_date DATE,
        amortization_end_date DATE,
        annual_amortized_emissions NUMERIC,
        monitoring_period_start DATE,
        monitoring_period_end DATE,
        lca_report_url TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ embodied_emissions table ready');

    await client.query('COMMIT');
    console.log('🎉 All Compliance Tables initialized successfully!');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Error creating compliance tables:', error);
    throw error;
  } finally {
    client.release();
  }
};
