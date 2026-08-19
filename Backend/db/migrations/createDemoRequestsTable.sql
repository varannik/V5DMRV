-- Migration: Create demo_requests table
-- Date: 2025-11-13
-- Description: Table to store demo request submissions from landing page

CREATE TABLE IF NOT EXISTS demo_requests (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    organization_name VARCHAR(255) NOT NULL,
    designation VARCHAR(255) NOT NULL,
    phone_number VARCHAR(50),
    company_size VARCHAR(100),
    industry VARCHAR(255),
    demo_requirement TEXT,
    preferred_date VARCHAR(100),
    preferred_time VARCHAR(100),
    interested_features TEXT,
    current_challenges TEXT,
    budget VARCHAR(100),
    timeline VARCHAR(100),
    status VARCHAR(50) DEFAULT 'pending',
    admin_notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index on email for faster lookups
CREATE INDEX IF NOT EXISTS idx_demo_requests_email ON demo_requests(email);

-- Create index on status for filtering
CREATE INDEX IF NOT EXISTS idx_demo_requests_status ON demo_requests(status);

-- Create index on created_at for sorting
CREATE INDEX IF NOT EXISTS idx_demo_requests_created_at ON demo_requests(created_at DESC);

-- Add comment to table
COMMENT ON TABLE demo_requests IS 'Stores demo request submissions from the landing page';
COMMENT ON COLUMN demo_requests.status IS 'Status of demo request: pending, contacted, scheduled, completed, cancelled';

