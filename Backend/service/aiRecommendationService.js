import logger from '../logger.js';
import { invokeBedrockChat } from './bedrockService.js';

/**
 * Generate AI-powered recommendations for validation errors and warnings
 * @param {Object} error - The validation error/warning object
 * @param {string} error.severity - ERROR or WARNING
 * @param {string} error.parameter - Parameter name
 * @param {string} error.value - The value that caused the issue
 * @param {string} error.message - Error/warning message
 * @returns {Promise<string>} AI-generated recommendation
 */
export async function generateAIRecommendation(error) {
  try {
    const { severity, parameter, value, message } = error;

    // Build the prompt for the AI
    const prompt = `You are an expert in carbon capture monitoring and verification (MRV) systems. 
    
A validation ${severity.toLowerCase()} has occurred:

Parameter: ${parameter}
Value: ${value || 'N/A'}
Issue: ${message}

Please provide a clear, professional explanation with:
1. Why this ${severity.toLowerCase()} occurred
2. The potential impact on carbon credit verification
3. Specific, actionable recommendations to resolve this issue
4. Best practices for preventing similar issues in the future

IMPORTANT: Write in plain text without any markdown formatting, asterisks, or special characters. Use clear paragraph structure with numbered lists when appropriate. Keep your response concise (4-6 sentences) and focused on practical solutions.`;

    logger.info(`[AI Recommendation] Requesting recommendation for parameter: ${parameter}`);

    const recommendation = await invokeBedrockChat({
      systemPrompt:
        'You are an expert consultant for carbon capture monitoring, reporting, and verification (MRV) systems. Provide clear, actionable recommendations for data quality issues.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      maxTokens: 500,
    });
    
    logger.info(`[AI Recommendation] Successfully generated for parameter: ${parameter}`);
    return recommendation;

  } catch (error) {
    logger.error('[AI Recommendation] Error:', {
      message: error.message,
      name: error.name,
    });

    if (error.name === 'AccessDeniedException') {
      throw new Error('Amazon Bedrock access denied. Check IAM bedrock:InvokeModel permissions; Anthropic models may require a one-time use-case submission on first invoke.');
    }

    throw new Error('Failed to generate AI recommendation: ' + error.message);
  }
}

/**
 * Generate batch recommendations for multiple errors/warnings
 * @param {Array} errors - Array of validation errors/warnings
 * @param {number} limit - Maximum number of recommendations to generate (default: 5)
 * @returns {Promise<Array>} Array of errors with recommendations
 */
export async function generateBatchRecommendations(errors, limit = 5) {
  try {
    const errorsToProcess = errors.slice(0, limit);
    const recommendations = await Promise.all(
      errorsToProcess.map(async (error) => {
        try {
          const recommendation = await generateAIRecommendation(error);
          return {
            ...error,
            aiRecommendation: recommendation
          };
        } catch (err) {
          logger.error(`[AI Recommendation] Failed for ${error.parameter}:`, err.message);
          return {
            ...error,
            aiRecommendation: 'Unable to generate recommendation at this time.'
          };
        }
      })
    );

    return recommendations;
  } catch (error) {
    logger.error('[AI Recommendation Batch] Error:', error.message);
    throw error;
  }
}

/**
 * Get methodology-specific document requirements
 * @param {string} methodologyCode - The methodology code (e.g., 'Puro-Earth 1', 'Verra-VCS')
 * @returns {Object} Document requirements for the methodology
 */
export function getMethodologyDocumentRequirements(methodologyCode) {
  const requirements = {
    'GSC2024': {
      methodology_name: 'Puro.earth GSC2024 Biochar Methodology',
      required_documents: [
        {
          category: 'Project Documentation',
          documents: [
            'Project Design Document (PDD)',
            'Monitoring Plan',
            'Risk Assessment Report',
            'Site Location Map with GPS coordinates',
            'Stakeholder Consultation Records'
          ]
        },
        {
          category: 'Biochar Production',
          documents: [
            'Biochar Production Records (daily logs)',
            'Feedstock Sourcing Documentation',
            'Pyrolysis Temperature Logs',
            'Production Equipment Specifications',
            'Quality Control Test Results (H/C ratio, ash content)',
            'Batch Identification Records'
          ]
        },
        {
          category: 'Storage & Transportation',
          documents: [
            'Storage Facility Documentation',
            'Storage Permit Numbers',
            'Chain of Custody Records',
            'Transportation Logs',
            'Storage Site GPS Coordinates'
          ]
        },
        {
          category: 'Laboratory Analysis',
          documents: [
            'Third-party Lab Test Results',
            'ISO 17025 Accreditation Certificate',
            'Biochar Characterization Reports',
            'Carbon Content Analysis',
            'H/C Molar Ratio Verification'
          ]
        },
        {
          category: 'Verification & Compliance',
          documents: [
            'Independent Verification Report',
            'Photo Documentation of Operations',
            'Compliance Certificates',
            'Audit Trail Records'
          ]
        }
      ],
      required_data: [
        'Feedstock type and quantity (kg or tonnes)',
        'Pyrolysis temperature (°C)',
        'Residence time (minutes)',
        'Biochar yield (%)',
        'H/C molar ratio',
        'Carbon content (%)',
        'Ash content (%)',
        'Storage permit number (GSC-STORAGE-YYYY-###)',
        'Production facility location (GPS coordinates)',
        'Batch identification numbers',
        'Production dates and timestamps',
        'Quality assurance measurements'
      ],
      monitoring_frequency: 'Continuous monitoring of production with real-time data logging and monthly aggregated reporting',
      verification_cycle: 'Annual third-party verification required with quarterly internal audits'
    },
    'Puro-Earth 1': {
      methodology_name: 'Puro.earth Biochar Methodology',
      required_documents: [
        {
          category: 'Project Documentation',
          documents: [
            'Project Design Document (PDD)',
            'Monitoring Plan',
            'Risk Assessment Report',
            'Site Location Map with GPS coordinates'
          ]
        },
        {
          category: 'Biochar Production',
          documents: [
            'Biochar Production Records (daily logs)',
            'Feedstock Sourcing Documentation',
            'Pyrolysis Temperature Logs',
            'Production Equipment Specifications',
            'Quality Control Test Results (H/C ratio, ash content)'
          ]
        },
        {
          category: 'Storage & Transportation',
          documents: [
            'Storage Facility Documentation',
            'Chain of Custody Records',
            'Transportation Logs',
            'Storage Permit Numbers'
          ]
        },
        {
          category: 'Laboratory Analysis',
          documents: [
            'Third-party Lab Test Results',
            'ISO 17025 Accreditation Certificate',
            'Biochar Characterization Reports',
            'Carbon Content Analysis'
          ]
        },
        {
          category: 'Verification',
          documents: [
            'Independent Verification Report',
            'Photo Documentation of Operations',
            'Stakeholder Consultation Records'
          ]
        }
      ],
      required_data: [
        'Feedstock type and quantity (kg or tonnes)',
        'Pyrolysis temperature (°C)',
        'Residence time (minutes)',
        'Biochar yield (%)',
        'H/C molar ratio',
        'Carbon content (%)',
        'Ash content (%)',
        'Storage permit number',
        'Production facility location (GPS)',
        'Batch identification numbers'
      ],
      monitoring_frequency: 'Continuous monitoring of production with monthly reporting',
      verification_cycle: 'Annual third-party verification required'
    },
    'Verra-VCS': {
      methodology_name: 'Verra VCS Program',
      required_documents: [
        {
          category: 'Project Registration',
          documents: [
            'Project Description (VCS PD)',
            'Validation Report',
            'Proof of Legal Land Title/Right',
            'Environmental Impact Assessment',
            'Stakeholder Consultation Report'
          ]
        },
        {
          category: 'Monitoring & Verification',
          documents: [
            'Monitoring Report',
            'Verification Report',
            'Verification Statement',
            'Evidence of Monitoring Activities (photos, logs)',
            'Equipment Calibration Certificates'
          ]
        },
        {
          category: 'Baseline & Additionality',
          documents: [
            'Baseline Scenario Documentation',
            'Additionality Demonstration',
            'Investment Analysis',
            'Barrier Analysis Report'
          ]
        },
        {
          category: 'Carbon Accounting',
          documents: [
            'GHG Emission Calculations',
            'Carbon Stock Assessment',
            'Leakage Assessment',
            'Uncertainty Analysis Report'
          ]
        },
        {
          category: 'Safeguards & Compliance',
          documents: [
            'AFOLU Requirements Documentation',
            'Sustainable Development Goals (SDG) Impact Report',
            'Community Benefits Documentation',
            'Biodiversity Impact Assessment'
          ]
        }
      ],
      required_data: [
        'Project area (hectares)',
        'Baseline emissions (tCO2e)',
        'Project emissions (tCO2e)',
        'Net GHG emission reductions (tCO2e)',
        'Leakage emissions (tCO2e)',
        'Monitoring period dates',
        'Crediting period',
        'Project coordinates (GPS)',
        'Number of monitoring plots',
        'Measurement frequency'
      ],
      monitoring_frequency: 'As per approved monitoring plan, typically quarterly to annually',
      verification_cycle: 'Third-party verification required before credit issuance'
    },
    'ISO000000': {
      methodology_name: 'ISO Standard Methodology',
      required_documents: [
        {
          category: 'Quality Management',
          documents: [
            'Quality Management Plan',
            'Standard Operating Procedures (SOPs)',
            'Calibration Records',
            'Internal Audit Reports'
          ]
        },
        {
          category: 'Data Management',
          documents: [
            'Data Management Plan',
            'Data Quality Assurance Procedures',
            'Uncertainty Analysis',
            'Version Control Records'
          ]
        },
        {
          category: 'Measurement & Monitoring',
          documents: [
            'Monitoring Equipment Specifications',
            'Measurement Protocols',
            'Equipment Maintenance Logs',
            'Calibration Certificates'
          ]
        }
      ],
      required_data: [
        'Measurement timestamps',
        'Parameter values with units',
        'Measurement uncertainty',
        'Equipment ID and calibration date',
        'Data quality flags',
        'Operator identification'
      ],
      monitoring_frequency: 'Continuous or as specified in monitoring plan',
      verification_cycle: 'As per ISO certification requirements'
    },
    'Holcim': {
      methodology_name: 'Holcim Carbon Capture Monitoring',
      required_documents: [
        {
          category: 'Facility Operations',
          documents: [
            'Capture Plant Operating Manual',
            'Process Flow Diagrams',
            'Equipment Specifications',
            'Maintenance Records',
            'Incident Reports'
          ]
        },
        {
          category: 'Carbon Capture Data',
          documents: [
            'CO2 Capture Rate Records',
            'Continuous Emission Monitoring System (CEMS) Data',
            'Storage Verification Reports',
            'Transportation Documentation'
          ]
        },
        {
          category: 'Quality Assurance',
          documents: [
            'QA/QC Plan',
            'Instrument Calibration Records',
            'Data Validation Reports',
            'Corrective Action Records'
          ]
        }
      ],
      required_data: [
        'CO2 capture rate (tonnes/hour)',
        'Capture efficiency (%)',
        'Flue gas flow rate',
        'CO2 concentration (ppm)',
        'Temperature and pressure readings',
        'Energy consumption',
        'Storage permit number',
        'Facility location'
      ],
      monitoring_frequency: 'Real-time continuous monitoring with hourly aggregation',
      verification_cycle: 'Quarterly verification with annual comprehensive audit'
    }
  };

  return requirements[methodologyCode] || {
    methodology_name: 'Unknown Methodology',
    required_documents: [],
    required_data: [],
    monitoring_frequency: 'Please refer to methodology-specific requirements',
    verification_cycle: 'Please refer to methodology-specific requirements'
  };
}

