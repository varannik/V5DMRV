#!/usr/bin/env node

// Standalone script to add Microsoft SSO columns to existing database
import { addMicrosoftSSOColumns } from './db/addMicrosoftSSOColumns.js';

console.log('🚀 Starting Microsoft SSO database migration...');

addMicrosoftSSOColumns()
  .then(() => {
    console.log('✅ Microsoft SSO migration completed successfully!');
    console.log('🎉 You can now restart your backend server.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Microsoft SSO migration failed:', error);
    process.exit(1);
  });

