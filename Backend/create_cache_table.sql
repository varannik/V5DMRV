-- ============================================================
-- Create visualization_data_cache Table
-- ============================================================
-- This table stores cached visualization data for faster loading
-- Run this SQL on your PRODUCTION database
-- ============================================================

CREATE TABLE IF NOT EXISTS visualization_data_cache (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    data JSONB NOT NULL,
    record_count INTEGER NOT NULL,
    fetch_date TIMESTAMP DEFAULT NOW(),
    UNIQUE(tenant_id, project_id, subproject_id)
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_visualization_cache_lookup 
ON visualization_data_cache(tenant_id, project_id, subproject_id);

-- Add comment for documentation
COMMENT ON TABLE visualization_data_cache IS 'Stores cached visualization data fetched from S3 for improved performance';

