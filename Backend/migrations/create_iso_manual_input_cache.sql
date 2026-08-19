-- Create ISO Manual Input Cache Table
CREATE TABLE IF NOT EXISTS iso_manual_input_cache (
  id SERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL,
  project_id UUID NOT NULL,
  subproject_id UUID NOT NULL,
  registry VARCHAR(50) NOT NULL DEFAULT 'ISO',
  methodology_code VARCHAR(50) NOT NULL DEFAULT 'ISO000000',
  parameter_name VARCHAR(255) NOT NULL,
  parameter_value TEXT,
  unit VARCHAR(50),
  data_type VARCHAR(50),
  source VARCHAR(50) DEFAULT 'manual',
  confidence DECIMAL(5,2) DEFAULT 100.00,
  metadata JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tenant_id, project_id, subproject_id, parameter_name)
);

-- Create index for fast lookups
CREATE INDEX IF NOT EXISTS idx_iso_cache_lookup 
ON iso_manual_input_cache(tenant_id, project_id, subproject_id, registry, methodology_code);

-- Create index for parameter search
CREATE INDEX IF NOT EXISTS idx_iso_cache_parameter 
ON iso_manual_input_cache(parameter_name);

COMMENT ON TABLE iso_manual_input_cache IS 'Cache table for ISO methodology manual input parameters for report generation';
