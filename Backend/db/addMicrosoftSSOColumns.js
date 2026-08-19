import pgPool from '../config/db.js';
import logger from '../logger.js';

export async function addMicrosoftSSOColumns() {
  try {
    logger.info('Adding Microsoft SSO columns to user_tenants table...');

    await pgPool.query(`
      ALTER TABLE user_tenants
      ADD COLUMN IF NOT EXISTS microsoft_id VARCHAR(255),
      ADD COLUMN IF NOT EXISTS microsoft_email VARCHAR(255),
      ADD COLUMN IF NOT EXISTS first_name VARCHAR(255),
      ADD COLUMN IF NOT EXISTS last_name VARCHAR(255),
      ADD COLUMN IF NOT EXISTS last_microsoft_login TIMESTAMP WITH TIME ZONE,
      ADD COLUMN IF NOT EXISTS sso_provider VARCHAR(50) DEFAULT 'cognito';
    `);

    await pgPool.query(`
      CREATE INDEX IF NOT EXISTS idx_microsoft_id ON user_tenants (microsoft_id);
    `);
    await pgPool.query(`
      CREATE INDEX IF NOT EXISTS idx_microsoft_email ON user_tenants (microsoft_email);
    `);
    await pgPool.query(`
      CREATE INDEX IF NOT EXISTS idx_sso_provider ON user_tenants (sso_provider);
    `);

    await pgPool.query(`
      UPDATE user_tenants
      SET sso_provider = 'cognito'
      WHERE sso_provider IS NULL;
    `);

    logger.info('✅ Microsoft SSO columns added successfully');
    logger.info('🎉 Microsoft SSO database migration completed successfully!');
  } catch (error) {
    logger.error('Error during Microsoft SSO database migration:', error);
    throw error;
  }
}