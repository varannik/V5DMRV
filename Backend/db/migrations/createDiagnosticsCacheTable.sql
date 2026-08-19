-- Create diagnostics_cache table to store recalculated diagnostic values
CREATE TABLE IF NOT EXISTS diagnostics_cache (
    cache_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subproject_id UUID NOT NULL,
    parameter VARCHAR(255) NOT NULL,
    value NUMERIC NOT NULL,
    unit VARCHAR(50),
    source VARCHAR(100) DEFAULT 'CLIENT_RECALCULATION',
    calculated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Unique constraint: one value per subproject + parameter
    UNIQUE(subproject_id, parameter)
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_diagnostics_cache_subproject 
    ON diagnostics_cache(subproject_id);

-- Index for timestamp queries
CREATE INDEX IF NOT EXISTS idx_diagnostics_cache_calculated_at 
    ON diagnostics_cache(calculated_at DESC);

COMMENT ON TABLE diagnostics_cache IS 'Cache for manually recalculated diagnostic values (C_injected, C_stored, CORCs, etc.) that persist across tab switches';
COMMENT ON COLUMN diagnostics_cache.parameter IS 'Parameter name (e.g., C_injected, C_stored, CORCs_net_removal, net_removal_efficiency)';
COMMENT ON COLUMN diagnostics_cache.value IS 'Calculated value';
COMMENT ON COLUMN diagnostics_cache.source IS 'Source of calculation (CLIENT_RECALCULATION, BACKEND_CALCULATION, etc.)';
COMMENT ON COLUMN diagnostics_cache.calculated_at IS 'Timestamp when the value was last calculated';
COMMENT ON COLUMN diagnostics_cache.metadata IS 'Additional context (original values, formulas used, etc.)';
