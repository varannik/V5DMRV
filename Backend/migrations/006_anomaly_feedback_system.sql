-- ============================================
-- Anomaly Feedback System Database Schema
-- ============================================

-- Table: anomaly_feedback
-- Purpose: Store user feedback on detected anomalies for ML model improvement
CREATE TABLE IF NOT EXISTS anomaly_feedback (
    id SERIAL PRIMARY KEY,
    
    -- Anomaly Identification
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    subproject_id UUID NOT NULL,
    
    -- Anomaly Details
    parameter VARCHAR(100) NOT NULL,
    timestamp TIMESTAMP NOT NULL,
    detected_value DECIMAL(12, 4) NOT NULL,
    expected_min DECIMAL(12, 4),
    expected_max DECIMAL(12, 4),
    severity VARCHAR(20) NOT NULL, -- 'critical', 'warning', 'normal'
    
    -- Detection Information
    detection_models TEXT[], -- Array of models that flagged this (e.g., ['heuristic', 'statistical'])
    confidence DECIMAL(5, 2), -- Confidence score (0-100)
    alarm_type VARCHAR(50), -- 'High-High', 'High', 'Low', 'Low-Low'
    
    -- User Feedback
    feedback_type VARCHAR(20) NOT NULL, -- 'acknowledged', 'corrected', 'rejected', 'accepted'
    feedback_notes TEXT,
    corrected_value DECIMAL(12, 4), -- If user provides corrected value
    is_false_positive BOOLEAN DEFAULT FALSE,
    
    -- Metadata
    user_id VARCHAR(100), -- User who provided feedback
    feedback_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    source_file VARCHAR(255),
    row_index INTEGER,
    
    -- ML Learning Flags
    used_for_training BOOLEAN DEFAULT FALSE,
    training_timestamp TIMESTAMP,
    model_version VARCHAR(50),
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_tenant ON anomaly_feedback(tenant_id);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_project ON anomaly_feedback(project_id);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_parameter ON anomaly_feedback(parameter);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_timestamp ON anomaly_feedback(timestamp);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_type ON anomaly_feedback(feedback_type);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_false_positive ON anomaly_feedback(is_false_positive);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_training ON anomaly_feedback(used_for_training);

-- Table: anomaly_feedback_analytics
-- Purpose: Store aggregated analytics for feedback and model improvement
CREATE TABLE IF NOT EXISTS anomaly_feedback_analytics (
    id SERIAL PRIMARY KEY,
    
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    parameter VARCHAR(100) NOT NULL,
    
    -- Time Period
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    
    -- Feedback Statistics
    total_anomalies INTEGER DEFAULT 0,
    acknowledged_count INTEGER DEFAULT 0,
    corrected_count INTEGER DEFAULT 0,
    rejected_count INTEGER DEFAULT 0,
    false_positive_count INTEGER DEFAULT 0,
    
    -- Model Accuracy Metrics
    precision_score DECIMAL(5, 2), -- True Positives / (True Positives + False Positives)
    recall_score DECIMAL(5, 2),
    f1_score DECIMAL(5, 2),
    
    -- Threshold Adjustments
    threshold_adjustments JSONB, -- Store history of threshold changes
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_analytics_tenant ON anomaly_feedback_analytics(tenant_id);
CREATE INDEX IF NOT EXISTS idx_analytics_project ON anomaly_feedback_analytics(project_id);
CREATE INDEX IF NOT EXISTS idx_analytics_parameter ON anomaly_feedback_analytics(parameter);
CREATE INDEX IF NOT EXISTS idx_analytics_period ON anomaly_feedback_analytics(period_start, period_end);

-- Table: ml_model_training_log
-- Purpose: Track ML model retraining history
CREATE TABLE IF NOT EXISTS ml_model_training_log (
    id SERIAL PRIMARY KEY,
    
    model_name VARCHAR(50) NOT NULL, -- 'heuristic', 'statistical', 'deep_learning'
    model_version VARCHAR(50) NOT NULL,
    
    -- Training Details
    training_started_at TIMESTAMP NOT NULL,
    training_completed_at TIMESTAMP,
    training_status VARCHAR(20) NOT NULL, -- 'in_progress', 'completed', 'failed'
    
    -- Training Data
    feedback_count INTEGER, -- Number of feedback samples used
    false_positive_count INTEGER,
    true_positive_count INTEGER,
    
    -- Performance Metrics
    accuracy_before DECIMAL(5, 2),
    accuracy_after DECIMAL(5, 2),
    improvement_percentage DECIMAL(5, 2),
    
    -- Configuration
    training_parameters JSONB,
    
    -- Results
    error_message TEXT,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_training_log_model ON ml_model_training_log(model_name);
CREATE INDEX IF NOT EXISTS idx_training_log_version ON ml_model_training_log(model_version);
CREATE INDEX IF NOT EXISTS idx_training_log_status ON ml_model_training_log(training_status);

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
CREATE TRIGGER update_anomaly_feedback_updated_at BEFORE UPDATE ON anomaly_feedback
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_analytics_updated_at BEFORE UPDATE ON anomaly_feedback_analytics
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Grant permissions (adjust as needed)
-- GRANT ALL PRIVILEGES ON TABLE anomaly_feedback TO your_app_user;
-- GRANT ALL PRIVILEGES ON TABLE anomaly_feedback_analytics TO your_app_user;
-- GRANT ALL PRIVILEGES ON TABLE ml_model_training_log TO your_app_user;

COMMENT ON TABLE anomaly_feedback IS 'Stores user feedback on detected anomalies for continuous ML model improvement';
COMMENT ON TABLE anomaly_feedback_analytics IS 'Aggregated analytics for anomaly detection performance and model accuracy';
COMMENT ON TABLE ml_model_training_log IS 'History of ML model retraining sessions and performance improvements';

