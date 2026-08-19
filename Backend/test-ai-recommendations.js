/**
 * Test script for AI Recommendations API
 * Run with: node test-ai-recommendations.js
 */

import axios from 'axios';

const BASE_URL = 'http://localhost:4000';
const TEST_TOKEN = 'YOUR_TOKEN_HERE'; // Replace with actual token

// Test 1: Single AI Recommendation
async function testSingleRecommendation() {
  console.log('\n🧪 Test 1: Single AI Recommendation');
  console.log('=' .repeat(50));
  
  try {
    const response = await axios.post(
      `${BASE_URL}/api/ai/recommendation`,
      {
        severity: 'WARNING',
        parameter: 'storage_permit_number',
        value: 'GSC-STORAGE-2025-001',
        message: 'Uniqueness check required for parameter storage_permit_number'
      },
      {
        headers: {
          'Authorization': `Bearer ${TEST_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('✅ Success!');
    console.log('Parameter:', response.data.parameter);
    console.log('Severity:', response.data.severity);
    console.log('Recommendation:', response.data.recommendation.substring(0, 200) + '...');
  } catch (error) {
    console.error('❌ Error:', error.response?.data || error.message);
  }
}

// Test 2: Batch Recommendations
async function testBatchRecommendations() {
  console.log('\n🧪 Test 2: Batch AI Recommendations');
  console.log('='.repeat(50));
  
  try {
    const response = await axios.post(
      `${BASE_URL}/api/ai/recommendations/batch`,
      {
        errors: [
          {
            severity: 'ERROR',
            parameter: 'pyrolysis_temperature',
            value: '350',
            message: 'Value 350 below minimum threshold 400'
          },
          {
            severity: 'WARNING',
            parameter: 'biochar_yield',
            value: '45',
            message: 'Yield exceeds typical range'
          }
        ],
        limit: 2
      },
      {
        headers: {
          'Authorization': `Bearer ${TEST_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('✅ Success!');
    console.log('Total recommendations:', response.data.total);
    response.data.recommendations.forEach((rec, idx) => {
      console.log(`\nRecommendation ${idx + 1}:`);
      console.log('  Parameter:', rec.parameter);
      console.log('  Recommendation:', rec.aiRecommendation.substring(0, 150) + '...');
    });
  } catch (error) {
    console.error('❌ Error:', error.response?.data || error.message);
  }
}

// Test 3: Methodology Documents
async function testMethodologyDocuments() {
  console.log('\n🧪 Test 3: Methodology Documents');
  console.log('='.repeat(50));
  
  const methodologies = ['Puro-Earth 1', 'Verra-VCS', 'ISO000000', 'Holcim'];
  
  for (const methodology of methodologies) {
    try {
      const response = await axios.get(
        `${BASE_URL}/api/ai/methodology-documents/${encodeURIComponent(methodology)}`,
        {
          headers: {
            'Authorization': `Bearer ${TEST_TOKEN}`
          }
        }
      );

      console.log(`\n✅ ${methodology}:`);
      console.log('  Methodology Name:', response.data.requirements.methodology_name);
      console.log('  Document Categories:', response.data.requirements.required_documents.length);
      console.log('  Required Data Points:', response.data.requirements.required_data.length);
      console.log('  Monitoring Frequency:', response.data.requirements.monitoring_frequency.substring(0, 50) + '...');
    } catch (error) {
      console.error(`❌ Error for ${methodology}:`, error.response?.data || error.message);
    }
  }
}

// Test 4: Health Check
async function testHealthCheck() {
  console.log('\n🧪 Test 4: Health Check');
  console.log('='.repeat(50));
  
  try {
    const response = await axios.get(`${BASE_URL}/api/health`);
    console.log('✅ Backend is running');
    console.log('Status:', response.data.status);
    console.log('Port:', response.data.port);
  } catch (error) {
    console.error('❌ Backend is not running:', error.message);
  }
}

// Run all tests
async function runAllTests() {
  console.log('\n' + '='.repeat(50));
  console.log('🚀 AI Recommendations API Tests');
  console.log('='.repeat(50));

  await testHealthCheck();
  
  if (TEST_TOKEN === 'YOUR_TOKEN_HERE') {
    console.log('\n⚠️  Please set TEST_TOKEN variable before running AI tests');
    console.log('You can get a token by logging into the application and checking localStorage');
  } else {
    await testSingleRecommendation();
    await testBatchRecommendations();
  }
  
  await testMethodologyDocuments();

  console.log('\n' + '='.repeat(50));
  console.log('✅ All tests completed!');
  console.log('='.repeat(50) + '\n');
}

// Run tests
runAllTests().catch(console.error);

