-- Microsoft SSO Database Migration
-- Add Microsoft SSO columns to user_tenants table

-- Add Microsoft SSO related columns
ALTER TABLE user_tenants 
ADD COLUMN IF NOT EXISTS microsoft_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS microsoft_email VARCHAR(255),
ADD COLUMN IF NOT EXISTS first_name VARCHAR(100),
ADD COLUMN IF NOT EXISTS last_name VARCHAR(100),
ADD COLUMN IF NOT EXISTS last_microsoft_login TIMESTAMP,
ADD COLUMN IF NOT EXISTS sso_provider VARCHAR(50) DEFAULT 'cognito';

-- Create indexes for Microsoft SSO lookups
CREATE INDEX IF NOT EXISTS idx_user_tenants_microsoft_id ON user_tenants(microsoft_id);
CREATE INDEX IF NOT EXISTS idx_user_tenants_microsoft_email ON user_tenants(microsoft_email);
CREATE INDEX IF NOT EXISTS idx_user_tenants_sso_provider ON user_tenants(sso_provider);

-- Update existing users to have cognito as default SSO provider
UPDATE user_tenants 
SET sso_provider = 'cognito' 
WHERE sso_provider IS NULL;

-- Add comments for documentation
COMMENT ON COLUMN user_tenants.microsoft_id IS 'Microsoft Azure AD user ID';
COMMENT ON COLUMN user_tenants.microsoft_email IS 'Microsoft email address (may differ from primary email)';
COMMENT ON COLUMN user_tenants.first_name IS 'User first name from Microsoft profile';
COMMENT ON COLUMN user_tenants.last_name IS 'User last name from Microsoft profile';
COMMENT ON COLUMN user_tenants.last_microsoft_login IS 'Last Microsoft SSO login timestamp';
COMMENT ON COLUMN user_tenants.sso_provider IS 'SSO provider used (cognito, microsoft, etc.)';

