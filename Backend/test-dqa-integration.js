/**
 * DQA Integration Test
 * Run this to verify DQA service is working correctly
 */

import axios from 'axios';

const DQA_SERVICE_URL = process.env.DQA_SERVICE_URL || 'http://localhost:8000';
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:4000';

// Test data sample
const testData = [
  {
    Datetime: '2025-01-01 00:00:00',
    'CO2 Flowrate (kg/hr)': 1234.56,
    'Water flowrate (m3/hr)': 89.12,
    'Injection Pressure (bar)': 45.67,
    'CO2_Purity_percentage': 99.5,
    'Total Energy (KWh)': 1500.25
  },
  {
    Datetime: '2025-01-01 01:00:00',
    'CO2 Flowrate (kg/hr)': 1245.78,
    'Water flowrate (m3/hr)': 90.34,
    'Injection Pressure (bar)': 46.12,
    'CO2_Purity_percentage': 99.6,
    'Total Energy (KWh)': 1510.50
  },
  {
    Datetime: '2025-01-01 02:00:00',
    'CO2 Flowrate (kg/hr)': 9999.99, // Anomaly
    'Water flowrate (m3/hr)': 5.0, // Anomaly (too low)
    'Injection Pressure (bar)': 150.0, // Anomaly (too high)
    'CO2_Purity_percentage': 50.0, // Anomaly (too low)
    'Total Energy (KWh)': 5000.0 // Anomaly
  }
];

async function testDQAServiceHealth() {
  console.log('\n🔍 Test 1: DQA Service Health Check');
  console.log('='.repeat(50));
  
  try {
    const response = await axios.get(`${DQA_SERVICE_URL}/health`, { timeout: 5000 });
    console.log('✅ DQA Service Status:', response.data.status);
    console.log('✅ Redis Connected:', response.data.redis_connected);
    return true;
  } catch (error) {
    console.log('❌ DQA Service Health Check Failed:', error.message);
    console.log('⚠️  Make sure DQA service is running:');
    console.log('   cd DQA && docker-compose up -d');
    return false;
  }
}

async function testBackendDQAIntegration() {
  console.log('\n🔍 Test 2: Backend DQA Integration');
  console.log('='.repeat(50));
  
  try {
    const response = await axios.post(
      `${BACKEND_URL}/api/dqa/detect-anomalies`,
      { csvData: testData },
      { timeout: 30000 }
    );
    
    if (response.data.success) {
      const { data } = response.data;
      console.log('✅ Anomaly Detection Complete');
      console.log(`📊 Total Records: ${data.totalRecords}`);
      console.log(`🚨 Anomalies Detected: ${data.anomaliesDetected}`);
      console.log(`✅ Compliance Rate: ${data.complianceRate}%`);
      console.log(`🤖 Models Used: ${data.modelsUsed?.join(', ')}`);
      console.log(`⏱️  Processing Time: ${data.totalProcessingTime}ms`);
      
      if (data.anomalies && data.anomalies.length > 0) {
        console.log('\n🔍 Detected Anomalies:');
        data.anomalies.forEach((anomaly, index) => {
          console.log(`  ${index + 1}. ${anomaly.parameter}`);
          console.log(`     Value: ${anomaly.value}`);
          console.log(`     Severity: ${anomaly.severity}`);
          console.log(`     Confidence: ${anomaly.confidence}%`);
          console.log(`     Models: H:${anomaly.models.heuristic} S:${anomaly.models.statistical} DL:${anomaly.models.deepLearning}`);
        });
      }
      
      return true;
    } else {
      console.log('❌ Detection Failed:', response.data.error);
      return false;
    }
  } catch (error) {
    console.log('❌ Backend Integration Failed:', error.message);
    console.log('⚠️  Make sure Backend is running:');
    console.log('   cd Backend && npm start');
    return false;
  }
}

async function testDQAStatistics() {
  console.log('\n🔍 Test 3: DQA Service Statistics');
  console.log('='.repeat(50));
  
  try {
    const response = await axios.get(`${DQA_SERVICE_URL}/stats`, { timeout: 5000 });
    console.log('✅ DQA Statistics:', JSON.stringify(response.data, null, 2));
    return true;
  } catch (error) {
    console.log('❌ Statistics Failed:', error.message);
    return false;
  }
}

async function runAllTests() {
  console.log('\n🚀 DQA Integration Test Suite');
  console.log('='.repeat(50));
  console.log(`DQA Service: ${DQA_SERVICE_URL}`);
  console.log(`Backend: ${BACKEND_URL}`);
  
  const results = {
    health: await testDQAServiceHealth(),
    integration: false,
    statistics: false
  };
  
  if (results.health) {
    results.integration = await testBackendDQAIntegration();
    results.statistics = await testDQAStatistics();
  }
  
  console.log('\n📊 Test Results Summary');
  console.log('='.repeat(50));
  console.log(`DQA Service Health:    ${results.health ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`Backend Integration:   ${results.integration ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`DQA Statistics:        ${results.statistics ? '✅ PASS' : '❌ FAIL'}`);
  
  const allPassed = results.health && results.integration && results.statistics;
  
  console.log('\n' + '='.repeat(50));
  if (allPassed) {
    console.log('✅ ALL TESTS PASSED! Your DQA integration is working perfectly!');
  } else {
    console.log('❌ SOME TESTS FAILED. Please check the errors above.');
  }
  console.log('='.repeat(50) + '\n');
  
  process.exit(allPassed ? 0 : 1);
}

// Run tests
runAllTests().catch((error) => {
  console.error('❌ Test suite failed:', error);
  process.exit(1);
});

