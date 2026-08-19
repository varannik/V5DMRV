import pg from 'pg';
const { Pool } = pg;
import fs from 'fs';
import dotenv from 'dotenv';
dotenv.config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('🔄 Running anomaly feedback system migration...\n');
    
    const sql = fs.readFileSync('./migrations/006_anomaly_feedback_system.sql', 'utf8');
    await client.query(sql);
    
    console.log('✅ Migration completed successfully!');
    console.log('   - anomaly_feedback table created');
    console.log('   - anomaly_feedback_analytics table created');
    console.log('   - ml_model_training_log table created');
    console.log('   - Indexes and triggers created\n');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
