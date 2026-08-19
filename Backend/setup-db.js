import { safeInitializeDatabase } from './db/initDB.js';

async function setup() {
  try {
    console.log('🚀 Starting local database setup...');
    await safeInitializeDatabase();
    console.log('✅ Database setup completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Database setup failed:', error);
    process.exit(1);
  }
}

setup();
