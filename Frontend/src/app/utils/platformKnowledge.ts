// src/app/utils/platformKnowledge.ts
/**
 * ============================================================================
 * MinRV Platform - Complete Hybrid AI Knowledge Base
 * ============================================================================
 * This file contains ALL knowledge the AI needs to help users with the MinRV platform
 * - Parameter definitions and thresholds
 * - Error resolutions and troubleshooting
 * - Methodology knowledge (PURO, Isometric)
 * - Calculation engine understanding
 * - Best practices and recommendations
 */

import { PARAMETER_THRESHOLDS } from "@/app/config/thresholds.config";

export const MINRV_KNOWLEDGE_BASE = {
  
  // ============================================================================
  // PLATFORM OVERVIEW
  // ============================================================================
  platform: {
    name: "MinRV",
    fullName: "Monitoring, Reporting, and Verification Platform",
    purpose: "Comprehensive carbon offset project management with real-time monitoring, data quality assessment, and automated reporting",
    version: "1.0",
    developed_by: "4401 digitalisation team",
    built_for: "4401 - Carbon dioxide removal and storage operations",
    
    about_4401: {
      company: "4401",
      digitalisation_team: "Internal innovation team focused on digital transformation and AI solutions",
      focus: "Carbon dioxide removal (CDR) and geological storage",
      expertise: "Direct Air Capture (DAC) technology and permanent CO2 storage",
      operations: "Large-scale carbon removal projects with advanced MRV systems",
      innovation: "Pioneering permanent carbon storage solutions with cutting-edge digital tools",
      commitment: "Climate positive operations with highest quality MRV standards"
    },
    
    platform_purpose: "MinRV was specifically built by 4401's digitalisation team for 4401's carbon removal operations to ensure the highest standards of monitoring, reporting, and verification for carbon credits",
    
    workflow: {
      designed_for: "4401's DAC facilities and carbon storage operations",
      optimized_for: "High-throughput carbon removal with real-time quality monitoring",
      steps: [
        {
          order: 1,
          name: "Project Management",
          description: "Create and configure carbon offset projects",
          key_actions: ["Create project", "Set project type", "Configure basic settings"]
        },
        {
          order: 2,
          name: "Registry Selection",
          description: "Choose MRV methodology and registry",
          key_actions: ["Select PURO or Isometric", "Choose methodology (DACCS/Mineralization)", "Configure methodology parameters"],
          registries: ["PURO", "Isometric"]
        },
        {
          order: 3,
          name: "Data Mapping",
          description: "Connect data sources and map parameters",
          key_actions: ["Connect S3 bucket", "Fetch data files", "Map columns to parameters", "Preview data"],
          common_issues: [
            {
              issue: "Data not loading",
              causes: ["Invalid S3 credentials", "Wrong bucket path", "No data in time range"],
              resolution: "Check S3 connection settings and verify data exists in specified time range"
            },
            {
              issue: "Column mapping errors",
              causes: ["Column names don't match thresholds", "Wrong data format"],
              resolution: "Use exact column names from threshold config or adjust config to match your data"
            }
          ]
        },
        {
          order: 4,
          name: "Data Validation (DQA)",
          description: "AI-powered anomaly detection with multi-model analysis",
          key_actions: ["Run DQA analysis", "Review anomalies", "Acknowledge or correct issues"],
          models: ["Heuristic (threshold-based)", "Statistical (Z-score)", "Deep Learning (ML confidence)"]
        },
        {
          order: 5,
          name: "Data Monitoring",
          description: "Real-time parameter tracking and alerts",
          key_actions: ["Monitor parameters", "Set custom alerts", "Track trends"]
        },
        {
          order: 6,
          name: "Report Generation",
          description: "Automated carbon credit reporting",
          key_actions: ["Generate reports", "Export data", "Submit to registry"]
        }
      ]
    },

    navigation: {
      pages: [
        { path: "/projects", name: "Portfolio" },
        { path: "/r/:registry/p/:projectId/overview", name: "Project Overview" },
        { path: "/r/:registry/p/:projectId/monitoring", name: "Monitoring" },
        { path: "/r/:registry/p/:projectId/evidence", name: "Evidence" },
        { path: "/r/:registry/p/:projectId/preflight", name: "Pre-flight" },
        { path: "/r/:registry/p/:projectId/statements", name: "Statements" },
        { path: "/r/:registry/p/:projectId/submissions", name: "Submissions & Status" },
        { path: "/settings/registries", name: "Registry connections" },
        { path: "/ledger", name: "Ledger" }
      ]
    }
  },

  // ============================================================================
  // COMPLETE PARAMETER KNOWLEDGE
  // ============================================================================
  parameters: {
    "CO2 FLOWRATE (KG/HR)": {
      ...PARAMETER_THRESHOLDS["CO2 FLOWRATE (KG/HR)"],
      description: "CO2 injection flow rate - Critical for carbon sequestration measurement",
      importance: "PRIMARY - Directly affects carbon credit calculations",
      
      typical_issues: [
        {
          symptom: "Value below minimum (< 800 kg/hr)",
          severity: "WARNING",
          possible_causes: [
            "CO2 supply pressure drop",
            "Valve partially closed",
            "Supply tank depletion",
            "Pump malfunction",
            "Line obstruction"
          ],
          immediate_actions: [
            "1. Check CO2 supply pressure gauges",
            "2. Verify all valves are fully open",
            "3. Check supply tank levels",
            "4. Inspect pump operation and pressure",
            "5. Look for visible leaks or frozen lines"
          ],
          long_term_solutions: [
            "Install redundant supply systems",
            "Implement automated pressure monitoring",
            "Schedule preventive pump maintenance",
            "Add supply tank level alarms"
          ]
        },
        {
          symptom: "Value above maximum (> 1200 kg/hr)",
          severity: "CRITICAL",
          possible_causes: [
            "Control valve failure (stuck open)",
            "Pressure regulator malfunction",
            "Flow meter calibration error",
            "System overpressure condition"
          ],
          immediate_actions: [
            "1. REDUCE injection rate immediately via control system",
            "2. Check control valve position and operation",
            "3. Verify pressure regulator settings",
            "4. Cross-check with backup flow meters if available",
            "5. If uncontrollable, initiate emergency shutdown"
          ],
          long_term_solutions: [
            "Upgrade to redundant control valves",
            "Implement automated flow rate limiting",
            "Regular calibration schedule for flow meters",
            "Install high-flow automatic shutoff system"
          ]
        },
        {
          symptom: "Critical breach (< 700 or > 1300 kg/hr)",
          severity: "CRITICAL - IMMEDIATE ACTION REQUIRED",
          possible_causes: [
            "Major equipment failure",
            "Safety system malfunction",
            "Severe leak or rupture",
            "Complete control system failure"
          ],
          immediate_actions: [
            "1. INITIATE EMERGENCY SHUTDOWN PROCEDURE",
            "2. Evacuate non-essential personnel",
            "3. Contact emergency response team",
            "4. Activate backup safety systems",
            "5. Document all conditions for investigation"
          ],
          long_term_solutions: [
            "Complete system safety audit",
            "Upgrade emergency shutdown systems",
            "Enhanced operator training",
            "Installation of redundant safety systems"
          ]
        },
        {
          symptom: "Fluctuating readings",
          severity: "WARNING",
          possible_causes: [
            "Unstable supply pressure",
            "Pump cycling issues",
            "Flow meter issues",
            "Temperature variations",
            "Control system oscillation"
          ],
          immediate_actions: [
            "1. Check for supply pressure stability",
            "2. Inspect pump performance and cycling",
            "3. Verify flow meter installation and condition",
            "4. Review control system PID tuning",
            "5. Check for temperature-related density changes"
          ],
          long_term_solutions: [
            "Install pressure buffer tanks",
            "Upgrade to variable frequency drive pumps",
            "Improve control system tuning",
            "Add temperature compensation"
          ]
        }
      ],

      monitoring_recommendations: {
        check_frequency: "Continuous (real-time)",
        alert_threshold_warning: 800,
        alert_threshold_critical: 700,
        trend_analysis: "Monitor 24-hour rolling average",
        acceptable_variation: "± 5% from setpoint",
        maintenance_triggers: [
          "Sustained deviation > 10% for > 1 hour",
          "Rapid fluctuations (> 100 kg/hr change in < 5 min)",
          "Gradual drift over multiple days"
        ]
      },

      related_parameters: [
        "WATER FLOWRATE (M3/HR)",
        "WATER TO CO2 RATIO",
        "INJECTION PRESSURE (BAR)",
        "CO2_PURITY_PERCENTAGE"
      ],

      calculation_impact: {
        methodologies: ["PURO DACCS", "Isometric Mineralization"],
        formula_dependencies: [
          "gross_co2_capture = m_fluid * F_CO2_mass_frac * conversion_factor",
          "co2_removed = m_fluid * C_mean_inj * conversion_factor"
        ],
        credit_impact: "DIRECT - Lower flow = Fewer carbon credits"
      }
    },

    "WATER FLOWRATE (M3/HR)": {
      ...PARAMETER_THRESHOLDS["WATER FLOWRATE (M3/HR)"],
      description: "Water flow rate for CO2 dissolution and injection",
      importance: "HIGH - Critical for maintaining proper CO2-water ratio",
      
      typical_issues: [
        {
          symptom: "Value below minimum (< 8.5 m³/hr)",
          severity: "WARNING",
          possible_causes: [
            "Water pump malfunction",
            "Supply line blockage",
            "Low supply reservoir",
            "Filter clogging",
            "Valve issues"
          ],
          immediate_actions: [
            "1. Check water pump operation and power",
            "2. Inspect supply lines for blockages",
            "3. Verify reservoir levels",
            "4. Check filters and replace if needed",
            "5. Verify all valves are open"
          ]
        },
        {
          symptom: "Value above maximum (> 11.5 m³/hr)",
          severity: "WARNING",
          possible_causes: [
            "Pump speed too high",
            "Valve stuck open",
            "Control system error",
            "Flow meter calibration issue"
          ],
          immediate_actions: [
            "1. Reduce pump speed immediately",
            "2. Check valve positions",
            "3. Verify control system setpoints",
            "4. Cross-check with backup meter",
            "5. Review WATER TO CO2 RATIO"
          ]
        }
      ],

      related_parameters: ["CO2 FLOWRATE (KG/HR)", "WATER TO CO2 RATIO"],
      
      calculation_impact: {
        formula_dependencies: ["WATER TO CO2 RATIO calculation"],
        credit_impact: "INDIRECT - Affects dissolution efficiency"
      }
    },

    "INJECTION PRESSURE (BAR)": {
      ...PARAMETER_THRESHOLDS["INJECTION PRESSURE (BAR)"],
      description: "CO2 injection pressure at wellhead",
      importance: "CRITICAL - Safety parameter, formation integrity",
      
      typical_issues: [
        {
          symptom: "Pressure too low (< 85 bar)",
          severity: "WARNING",
          possible_causes: [
            "Pump malfunction",
            "Leak in injection line",
            "Formation acceptance issues",
            "Equipment failure"
          ],
          immediate_actions: [
            "1. Check pump operation and power",
            "2. Inspect all connections for leaks",
            "3. Review formation pressure data",
            "4. Check for blockages",
            "5. Verify pressure sensor calibration"
          ]
        },
        {
          symptom: "Pressure too high (> 100 bar)",
          severity: "CRITICAL - SAFETY ISSUE",
          possible_causes: [
            "Formation fracture risk",
            "Downstream blockage",
            "Control valve failure",
            "Overpressure condition"
          ],
          immediate_actions: [
            "1. REDUCE INJECTION RATE IMMEDIATELY",
            "2. Activate pressure relief systems",
            "3. Check formation integrity",
            "4. Inspect control valves",
            "5. If pressure continues rising, SHUTDOWN"
          ]
        },
        {
          symptom: "Critical high pressure (> 105 bar)",
          severity: "EMERGENCY",
          possible_causes: [
            "Formation fracture occurring",
            "Complete blockage",
            "Safety system failure"
          ],
          immediate_actions: [
            "1. EMERGENCY SHUTDOWN IMMEDIATELY",
            "2. Activate all pressure relief",
            "3. Evacuate area",
            "4. Contact emergency response",
            "5. Monitor for surface effects"
          ]
        }
      ],

      safety_limits: {
        absolute_maximum: 105,
        safe_operating_range: [85, 100],
        rate_of_change_limit: "5 bar per hour",
        emergency_action_level: 103
      }
    },

    "WATER TO CO2 RATIO": {
      ...PARAMETER_THRESHOLDS["WATER TO CO2 RATIO"],
      description: "Ratio of water flow to CO2 flow - Critical for dissolution",
      importance: "HIGH - Affects CO2 dissolution efficiency and storage quality",
      
      typical_issues: [
        {
          symptom: "Ratio too low (< 8.5)",
          severity: "WARNING",
          possible_causes: [
            "Insufficient water flow",
            "Excessive CO2 flow",
            "Control system imbalance"
          ],
          immediate_actions: [
            "1. Increase water flow rate",
            "2. OR reduce CO2 flow rate",
            "3. Check both flow meters",
            "4. Verify control system targets",
            "5. Monitor dissolution efficiency"
          ],
          impact: "Poor CO2 dissolution, potential free gas phase"
        },
        {
          symptom: "Ratio too high (> 11.0)",
          severity: "WARNING",
          possible_causes: [
            "Excessive water flow",
            "Insufficient CO2 flow",
            "Flow measurement error"
          ],
          immediate_actions: [
            "1. Reduce water flow rate",
            "2. OR increase CO2 flow rate",
            "3. Verify both meters are functioning",
            "4. Check for efficiency loss",
            "5. Review cost implications"
          ],
          impact: "Inefficient operation, higher water costs, lower throughput"
        }
      ],

      calculation: {
        formula: "WATER FLOWRATE (M3/HR) / CO2 FLOWRATE (KG/HR)",
        dependencies: ["WATER FLOWRATE (M3/HR)", "CO2 FLOWRATE (KG/HR)"],
        note: "This is calculated automatically from measured parameters"
      }
    },

    "CO2_PURITY_PERCENTAGE": {
      ...PARAMETER_THRESHOLDS["CO2_PURITY_PERCENTAGE"],
      description: "Purity of CO2 stream being injected",
      importance: "HIGH - Affects carbon credit eligibility and safety",
      
      typical_issues: [
        {
          symptom: "Purity below 95%",
          severity: "CRITICAL",
          possible_causes: [
            "Contamination in supply",
            "Air ingress in system",
            "Source quality degradation",
            "Sensor calibration issue"
          ],
          immediate_actions: [
            "1. Check CO2 source quality certificates",
            "2. Inspect system for air leaks",
            "3. Verify analyzer calibration",
            "4. Contact CO2 supplier",
            "5. Consider stopping injection if < 90%"
          ],
          impact: "May disqualify carbon credits, affects methodology compliance"
        }
      ],

      methodology_requirements: {
        PURO_minimum: 95,
        Isometric_minimum: 95,
        credit_impact: "Purity < 95% may invalidate carbon credits",
        monitoring: "Continuous gas chromatography or NDIR analyzer"
      }
    }
  },

  // ============================================================================
  // DQA (DATA QUALITY ASSESSMENT) KNOWLEDGE
  // ============================================================================
  dqa: {
    overview: {
      purpose: "Multi-model anomaly detection to ensure data quality and regulatory compliance",
      importance: "Critical for carbon credit verification and MRV compliance",
      
      models: {
        heuristic: {
          name: "Heuristic Model",
          method: "Threshold-based detection",
          weight: 0.3,
          description: "Checks if values are outside min/max thresholds",
          best_for: "Simple out-of-range detection",
          limitations: "Doesn't detect patterns or trends"
        },
        statistical: {
          name: "Statistical Model",
          method: "Z-score analysis (standard deviation)",
          weight: 0.4,
          description: "Detects values beyond 2 standard deviations from mean",
          best_for: "Identifying outliers in normal distributions",
          limitations: "Requires sufficient historical data"
        },
        deepLearning: {
          name: "Deep Learning Model",
          method: "ML confidence scoring",
          weight: 0.3,
          description: "Simulated ML model for pattern recognition",
          best_for: "Complex pattern detection",
          limitations: "Currently simulated, not production ML"
        }
      }
    },

    anomaly_detection_logic: {
      detection_criteria: "Anomaly flagged if at least 2 models agree OR confidence > 50%",
      
      severity_determination: {
        critical: {
          conditions: [
            "Value < criticalMin threshold",
            "Value > criticalMax threshold"
          ],
          action_required: "IMMEDIATE",
          examples: ["CO2 FLOWRATE < 700 kg/hr", "INJECTION PRESSURE > 105 bar"]
        },
        warning: {
          conditions: [
            "Value < min threshold (but > criticalMin)",
            "Value > max threshold (but < criticalMax)"
          ],
          action_required: "REVIEW WITHIN 24 HOURS",
          examples: ["CO2 FLOWRATE between 700-800 kg/hr"]
        },
        normal: {
          conditions: ["Value within min/max thresholds"],
          action_required: "NONE",
          description: "Parameter operating normally"
        }
      },

      confidence_calculation: {
        formula: "confidence = (heuristic * 0.3) + (statistical * 0.4) + (deepLearning * 0.3)",
        interpretation: {
          high: "> 0.7 (70%) - Strong anomaly signal, likely real issue",
          medium: "0.4 - 0.7 (40-70%) - Possible anomaly, investigate",
          low: "< 0.4 (40%) - Weak signal, may be normal variation"
        }
      }
    },

    handling_anomalies: {
      workflow: [
        {
          step: 1,
          action: "Review Anomaly",
          description: "Examine the detected anomaly details - parameter, value, threshold, severity"
        },
        {
          step: 2,
          action: "Determine Action",
          options: [
            {
              choice: "Acknowledge",
              when: "Anomaly is real but acceptable/expected",
              effect: "Marks as reviewed, no data change",
              use_case: "Planned maintenance, known temporary conditions"
            },
            {
              choice: "Correct",
              when: "Data error or equipment issue that can be fixed",
              effect: "Add correction notes, update status",
              use_case: "Sensor calibration error, data entry mistake"
            },
            {
              choice: "Cancel (False Positive)",
              when: "Not actually an anomaly",
              effect: "Removes anomaly flag",
              use_case: "Threshold too strict, special operating condition"
            }
          ]
        },
        {
          step: 3,
          action: "Document",
          description: "Always add detailed notes explaining the decision and actions taken"
        }
      ],

      best_practices: [
        "Review all CRITICAL anomalies within 1 hour",
        "Review all WARNING anomalies within 24 hours",
        "Document root cause analysis for recurring anomalies",
        "Update thresholds if consistently getting false positives",
        "Maintain audit trail of all anomaly resolutions"
      ]
    },

    common_dqa_errors: [
      {
        error: "No anomalies detected when there should be",
        causes: [
          "Thresholds not configured",
          "Column names don't match threshold config",
          "Data not being analyzed"
        ],
        resolution: "Check threshold config matches your data column names exactly"
      },
      {
        error: "Too many false positive anomalies",
        causes: [
          "Thresholds too strict",
          "Normal operating range not properly defined",
          "Seasonal variations not accounted for"
        ],
        resolution: "Review and adjust threshold ranges based on actual operating conditions"
      },
      {
        error: "DQA not running",
        causes: [
          "No data fetched",
          "Empty data array",
          "Browser console errors"
        ],
        resolution: "Check Data Mapping step completed successfully, review browser console for errors"
      }
    ]
  },

  // ============================================================================
  // METHODOLOGY KNOWLEDGE
  // ============================================================================
  methodologies: {
    PURO: {
      code: "C03000000",
      name: "Geologically Stored Carbon (GSC) - DACCS",
      version: "2.1",
      category: "Direct Air Capture with Carbon Storage",
      
      overview: {
        purpose: "Quantifying CO2 removal through direct air capture and permanent geological storage",
        eligible_sources: ["Atmospheric air", "Ambient air"],
        ineligible_sources: ["Fossil fuel combustion", "Industrial process emissions"],
        storage_type: "Permanent geological storage (1000+ years)",
        crediting_period: "10-100 years"
      },

      key_parameters: [
        "m_fluid - Mass flow rate of fluid (kg/hr)",
        "F_CO2_mass_frac - CO2 mass fraction in fluid (fraction)",
        "E_released - Total emissions released (tCO2e)",
        "E_capture - Capture emissions (tCO2e)",
        "E_transport - Transport emissions (tCO2e)",
        "E_injection - Injection emissions (tCO2e)",
        "E_ECO - Equipment/construction/operations emissions (tCO2e)",
        "E_MA - Maintenance emissions (tCO2e)",
        "E_reversal - Reversal/leakage emissions (tCO2e)"
      ],

      calculation_steps: [
        {
          step: 1,
          name: "gross_co2_capture",
          formula: "m_fluid * F_CO2_mass_frac * conversion_factor",
          output: "Total CO2 captured from air (tCO2)",
          unit: "tCO2"
        },
        {
          step: 2,
          name: "total_lifecycle_emissions",
          formula: "E_capture + E_transport + E_injection + E_ECO + E_MA + E_reversal",
          output: "Sum of all lifecycle emissions (tCO2e)",
          unit: "tCO2e"
        },
        {
          step: 3,
          name: "net_co2_removal",
          formula: "gross_co2_capture - (E_released + total_lifecycle_emissions)",
          output: "Net CO2 removal after all emissions (tCO2)",
          unit: "tCO2",
          note: "This is the PRIMARY result used for carbon credit issuance"
        },
        {
          step: 4,
          name: "net_removal_efficiency",
          formula: "(net_co2_removal / gross_co2_capture) * 100",
          output: "Efficiency percentage",
          unit: "%",
          target: "90% or higher"
        }
      ],

      buffer_pool: {
        percentage: 10,
        description: "10% of net credits go to buffer pool",
        purpose: "Risk mitigation for potential reversals",
        application: "Applied only to final net_co2_removal calculation"
      },

      compliance_requirements: [
        "CO2 purity >= 95%",
        "Third-party verification annual",
        "Continuous monitoring of injection",
        "Permit documentation required",
        "Formation characterization required",
        "Minimum net removal efficiency: 85%"
      ]
    },

    Isometric: {
      code: "ISO000000",
      name: "In-Situ Mineralization Carbon Removal",
      version: "2024",
      category: "Mineralization with DAC or Biogenic sources",
      
      overview: {
        purpose: "Quantifying CO2 removal through in-situ mineralization storage",
        eligible_sources: {
          DAC: ["Atmospheric air", "Ambient air"],
          Biogenic: ["Sustainable biomass", "Biogenic sources", "Bioenergy facilities"]
        },
        storage_type: "Permanent mineralization (10,000+ years)",
        crediting_period: "15 years"
      },

      key_parameters: [
        "m_fluid - Mass flow rate (kg/hr)",
        "C_mean_inj - Mean CO2 concentration (fraction)",
        "V_inj - Volumetric flow rate (m³/hr) [optional]",
        "rho_inj - Fluid density (kg/m³) [optional]",
        "measurement_type - 'mass' or 'volumetric'",
        "co2_source_type - 'DAC' or 'Biogenic'",
        "facility_type - 'intensive' or 'non-intensive'",
        "CO2e_Energy - Energy emissions (tCO2e)",
        "CO2e_Transportation - Transport emissions (tCO2e)",
        "CO2e_Embodied - Embodied emissions (tCO2e)",
        "CO2e_Misc - Miscellaneous emissions (tCO2e)",
        "CO2e_Leakage - Leakage emissions (tCO2e)"
      ],

      calculation_steps: [
        {
          step: 1,
          name: "co2_removed",
          formula: "m_fluid * C_mean_inj * conversion_factor",
          alternative_formula: "V_inj * rho_inj * C_mean_inj * conversion_factor [if volumetric]",
          output: "Total CO2 removed (tCO2)",
          unit: "tCO2"
        },
        {
          step: 2,
          name: "co2_stored",
          formula: "co2_removed",
          output: "CO2 permanently stored via mineralization (tCO2)",
          note: "For mineralization, removed = stored",
          unit: "tCO2"
        },
        {
          step: 3,
          name: "total_emissions",
          formula: "CO2e_Energy + CO2e_Transportation + CO2e_Embodied + CO2e_Misc + CO2e_Leakage",
          output: "Sum of all lifecycle emissions (tCO2e)",
          unit: "tCO2e"
        },
        {
          step: 4,
          name: "net_co2_removal",
          formula: "co2_removed - (E_released + total_emissions)",
          output: "Net CO2 removal (tCO2)",
          unit: "tCO2",
          note: "PRIMARY result for credit issuance"
        },
        {
          step: 5,
          name: "net_removal_efficiency",
          formula: "(net_co2_removal / co2_removed) * 100",
          output: "Efficiency percentage",
          unit: "%",
          target: "85% or higher"
        }
      ],

      buffer_pool: {
        percentage: 5,
        description: "5% of net credits go to buffer pool",
        purpose: "Storage confidence for mineralization",
        note: "Lower than PURO due to higher permanence (10,000+ years)"
      },

      facility_types: {
        intensive: {
          description: "High energy consumption facility with active processing",
          additional_emissions: ["Electricity", "Fuel", "HCl usage"],
          monitoring: "Continuous energy and emissions tracking required"
        },
        non_intensive: {
          description: "Passive or low-energy mineralization",
          additional_emissions: ["Minimal electricity if not low-carbon source"],
          monitoring: "Quarterly verification sufficient"
        }
      }
    }
  },

  // ============================================================================
  // CALCULATION ENGINE KNOWLEDGE
  // ============================================================================
  calculation_engine: {
    overview: {
      purpose: "Process measurements and calculate carbon credits according to methodology",
      architecture: "Modular engine with schema-driven configuration",
      components: [
        "SchemaParser - Parses methodology YAML",
        "ScopeBuilder - Builds calculation scope from measurements",
        "ValidationEngine - Validates data quality",
        "FormulaEvaluator - Executes calculation formulas",
        "QualityAssurance - Performs QA checks",
        "EligibilityChecker - Verifies eligibility criteria",
        "PerformanceBenchmark - Evaluates against benchmarks"
      ]
    },

    workflow: {
      steps: [
        {
          order: 1,
          name: "Fetch Measurements",
          description: "Retrieve measurements from database for specified time range",
          potential_errors: [
            "No measurements found",
            "Invalid time range",
            "Database connection error"
          ]
        },
        {
          order: 2,
          name: "Group by Time Buckets",
          description: "Aggregate measurements by time period (hour/day)",
          bucket_sizes: ["second", "minute", "hour", "day"],
          default: "hour",
          handling_duplicates: "Latest value used"
        },
        {
          order: 3,
          name: "Build Scope",
          description: "Create calculation scope with all required parameters",
          includes: [
            "Measured values",
            "Constants from schema",
            "Default values",
            "Derived parameters",
            "Time normalization (convert totals to hourly rates)"
          ]
        },
        {
          order: 4,
          name: "Validate Scope",
          description: "Check all parameters meet validation criteria",
          validation_levels: ["Critical", "Non-critical", "Warnings"],
          failure_handling: "Stop on critical, warn on non-critical"
        },
        {
          order: 5,
          name: "Evaluate Formulas",
          description: "Calculate all equation steps in dependency order",
          note: "Formulas evaluated sequentially, each step available to next",
          buffer_application: "Applied only to steps with apply_buffer: true"
        },
        {
          order: 6,
          name: "Quality Assurance",
          description: "Perform QA checks on results",
          checks: [
            "Measurement uncertainty",
            "Data completeness",
            "Data gaps",
            "Verification requirements"
          ]
        },
        {
          order: 7,
          name: "Save Results",
          description: "Store calculation results in database",
          stored_data: [
            "Job metadata",
            "Calculation results per time bucket",
            "Validation summary",
            "QA summary",
            "Eligibility summary",
            "Performance summary"
          ]
        }
      ]
    },

    common_calculation_errors: [
      {
        error: "Validation failed: Required parameter missing",
        cause: "Critical parameter not in measurements or scope",
        resolution: "Ensure all required parameters are measured and uploaded. Check methodology schema for required_data section."
      },
      {
        error: "Formula evaluation failed: Variable not found",
        cause: "Formula references parameter not in scope",
        resolution: "Check formula dependencies. May need to add parameter measurement or define default value in schema."
      },
      {
        error: "No results generated",
        cause: "All time buckets failed validation or processing",
        resolution: "Review validation errors. Check data quality and completeness. Verify measurements exist for all required parameters."
      },
      {
        error: "Buffer deduction applied incorrectly",
        cause: "apply_buffer flag misconfigured in schema",
        resolution: "Buffer should only apply to final net_removal calculation. Check calculation_equations in methodology YAML."
      },
      {
        error: "Time normalization issues",
        cause: "Measurements in wrong format or units",
        resolution: "Ensure rate parameters have '/hr' in unit. Check if values need to be totals or rates based on methodology."
      }
    ],

    troubleshooting: {
      debug_logging: "Check server logs for detailed calculation steps",
      validation_errors: "Review validation_summary in job results",
      formula_errors: "Check formula_used and input_values in calculation results",
      qa_failures: "Review quality_summary for specific QA check failures"
    }
  },

  // ============================================================================
  // COMMON PLATFORM ERRORS & RESOLUTIONS
  // ============================================================================
  common_errors: [
    {
      category: "Data Mapping",
      errors: [
        {
          error: "No data fetched from S3",
          symptoms: ["Empty table", "0 rows message"],
          causes: [
            "Invalid S3 credentials",
            "Incorrect bucket name or path",
            "No data files in specified time range",
            "Network/connectivity issues"
          ],
          resolution_steps: [
            "1. Verify S3 bucket credentials are correct",
            "2. Check bucket name and path format",
            "3. Confirm data files exist in date range",
            "4. Test S3 connection separately",
            "5. Check browser console for API errors"
          ]
        },
        {
          error: "Data fetched but anomalies not detected",
          symptoms: ["DQA shows 0 anomalies when expecting some"],
          causes: [
            "Column names don't match threshold config",
            "Thresholds not configured for parameters",
            "Data values all within thresholds (normal)"
          ],
          resolution_steps: [
            "1. Compare column names in data vs PARAMETER_THRESHOLDS config",
            "2. Add thresholds for any unmapped parameters",
            "3. Review actual data values vs threshold ranges",
            "4. Check fuzzy matching is working in findThresholdConfig()"
          ]
        }
      ]
    },
    {
      category: "Data Validation",
      errors: [
        {
          error: "DQA not running",
          symptoms: ["Loading forever", "No results shown"],
          causes: [
            "No data passed to DQA component",
            "JavaScript error in anomaly detection",
            "React component error"
          ],
          resolution_steps: [
            "1. Check Data Mapping step completed successfully",
            "2. Open browser console and look for errors",
            "3. Verify fetchedData prop has data",
            "4. Check analyzeFetchedData() function execution"
          ]
        },
        {
          error: "Too many false positives",
          symptoms: ["Hundreds of anomalies for normal data"],
          causes: [
            "Thresholds too strict",
            "Wrong units in data vs thresholds",
            "Normal operating range not defined properly"
          ],
          resolution_steps: [
            "1. Review threshold ranges vs actual operating conditions",
            "2. Check units match (kg/hr vs kg, m³/hr vs m³)",
            "3. Adjust min/max based on historical normal data",
            "4. Use optimal_range for warnings, not hard limits"
          ]
        }
      ]
    },
    {
      category: "Calculations",
      errors: [
        {
          error: "No credits calculated",
          symptoms: ["Zero credits", "net_co2_removal = 0"],
          causes: [
            "No measurements submitted",
            "Emissions exceed capture",
            "Validation failures",
            "Calculation errors"
          ],
          resolution_steps: [
            "1. Check measurements were uploaded successfully",
            "2. Review all emission parameters have realistic values",
            "3. Verify gross_capture > total_emissions",
            "4. Check server logs for calculation errors",
            "5. Review job validation_summary and quality_summary"
          ]
        },
        {
          error: "Negative carbon credits",
          symptoms: ["net_co2_removal < 0"],
          causes: [
            "Emissions higher than CO2 captured",
            "Data quality issues",
            "Wrong emission factors"
          ],
          resolution_steps: [
            "1. Review all emission parameters",
            "2. Check emission factors are correct",
            "3. Verify measurement units",
            "4. May indicate operational efficiency issue"
          ]
        }
      ]
    }
  ],

  // ============================================================================
  // DETAILED USER WORKFLOWS
  // ============================================================================
  user_workflows: {
    complete_process: {
      title: "Complete Carbon Credit Generation Workflow",
      estimated_time: "2-4 weeks for first project, 1-2 days for ongoing monitoring",
      
      steps: [
        {
          step: 1,
          page: "Project Management",
          title: "Create Your Project",
          time_required: "30 minutes",
          what_to_do: [
            "Click 'Create New Project' button",
            "Enter project name (descriptive, e.g., 'Texas DAC Plant Q1 2025')",
            "Select project type (Carbon Capture, DACCS, Mineralization)",
            "Set start date (when operations began)",
            "Add project description and location",
            "Save project"
          ],
          required_information: [
            "Project name and description",
            "Project location (coordinates)",
            "Project start date",
            "Expected capacity (tCO2/year)",
            "Facility details"
          ],
          tips: [
            "Use clear naming: Location + Type + Period",
            "Include capacity in description",
            "Save coordinates in decimal degrees format"
          ],
          common_mistakes: [
            "Vague project names that don't identify the facility",
            "Wrong start date - use actual operations start, not planning date",
            "Missing location information"
          ]
        },
        {
          step: 2,
          page: "Registry Selection",
          title: "Choose Your Methodology",
          time_required: "15-30 minutes",
          what_to_do: [
            "Review project type requirements",
            "Choose between PURO or Isometric",
            "Select specific methodology code",
            "Configure methodology parameters",
            "Review methodology requirements",
            "Confirm selection"
          ],
          decision_guide: {
            choose_PURO_if: [
              "Using Direct Air Capture (DAC)",
              "Storing CO2 in geological formations",
              "Need 1000+ year permanence guarantee",
              "Operating in regions where PURO is accepted"
            ],
            choose_Isometric_if: [
              "Using DAC or Biogenic sources",
              "Storing via in-situ mineralization",
              "Need 10,000+ year permanence (permanent)",
              "Operating enhanced mineralization facility"
            ]
          },
          required_information: [
            "Project type confirmation",
            "Storage method (geological or mineralization)",
            "CO2 source type (atmospheric or biogenic)",
            "Facility type (intensive or non-intensive)"
          ]
        },
        {
          step: 3,
          page: "Data Mapping",
          title: "Connect Your Data Sources",
          time_required: "1-2 hours first time, 10 minutes ongoing",
          what_to_do: [
            "Enter S3 bucket credentials (Access Key, Secret Key)",
            "Enter bucket name and path",
            "Set date range for data fetch",
            "Click 'Fetch Data' button",
            "Wait for data preview to load",
            "Review fetched data columns",
            "Map columns to platform parameters",
            "Verify all required parameters are mapped",
            "Save mapping configuration",
            "Proceed to DQA"
          ],
          required_information: [
            "S3 bucket credentials (AWS Access Key ID and Secret)",
            "Bucket name and folder path",
            "Data file format (CSV expected)",
            "Date/time column name",
            "Column names for all measured parameters"
          ],
          data_requirements: {
            file_format: "CSV files only",
            required_columns: [
              "Datetime or Timestamp column",
              "All parameters you're monitoring (must match threshold config names)"
            ],
            date_format: "ISO 8601 recommended (YYYY-MM-DD HH:MM:SS)",
            data_frequency: "Hourly minimum, continuous preferred",
            completeness: "95% minimum data completeness required"
          },
          troubleshooting: [
            {
              problem: "No data appearing",
              check: [
                "S3 credentials are correct and active",
                "Bucket name has no typos",
                "Path includes correct folder structure",
                "Files exist in the specified date range",
                "Network connection is stable"
              ]
            },
            {
              problem: "Data fetched but some parameters missing",
              check: [
                "Column names match exactly (case-sensitive)",
                "CSV file has headers in first row",
                "No empty columns in CSV",
                "Data types are correct (numbers for numeric fields)"
              ]
            }
          ]
        },
        {
          step: 4,
          page: "Data Validation (DQA)",
          title: "Review Data Quality",
          time_required: "30 minutes - 2 hours depending on anomalies",
          what_to_do: [
            "Wait for DQA analysis to complete (~1-2 minutes)",
            "Review overall quality score",
            "Check total anomalies detected",
            "Review severity breakdown (Critical/Warning/Normal)",
            "Sort anomalies by severity (Critical first)",
            "For each anomaly:",
            "  - Read the parameter name and value",
            "  - Check threshold breach details",
            "  - Review which models detected it",
            "  - Assess confidence level",
            "  - Decide on action: Acknowledge, Correct, or Cancel",
            "Document all decisions",
            "Proceed to next step once all Critical anomalies addressed"
          ],
          anomaly_action_guide: {
            acknowledge: {
              when_to_use: "Anomaly is real but acceptable/expected",
              examples: [
                "Planned maintenance causing temporary readings",
                "Startup/shutdown procedures with expected variations",
                "Known environmental conditions (extreme weather)",
                "Equipment testing or calibration"
              ],
              what_to_document: "Reason for acceptance, expected duration, any corrective actions planned"
            },
            correct: {
              when_to_use: "Data error or fixable equipment issue",
              examples: [
                "Sensor calibration error",
                "Data transmission error",
                "Known equipment malfunction being fixed",
                "Manual data entry mistake"
              ],
              what_to_document: "Root cause, corrected value if known, corrective action taken, verification method"
            },
            cancel: {
              when_to_use: "False positive - not actually an anomaly",
              examples: [
                "Threshold configured too strictly",
                "Special operating mode within acceptable range",
                "Seasonal variation not accounted for in thresholds",
                "New equipment with different normal ranges"
              ],
              what_to_document: "Why it's not an anomaly, whether threshold should be adjusted"
            }
          },
          priority_guide: {
            critical_anomalies: {
              timeline: "Address within 1 hour",
              action: "Investigate immediately, may require operations intervention",
              impact: "Can invalidate carbon credits if not resolved"
            },
            warning_anomalies: {
              timeline: "Review within 24 hours",
              action: "Document and plan resolution",
              impact: "May affect credit calculation accuracy"
            }
          }
        },
        {
          step: 5,
          page: "Calculations",
          title: "Run Carbon Credit Calculations",
          time_required: "5-15 minutes",
          what_to_do: [
            "Select time range for calculation",
            "Review measurement availability",
            "Click 'Run Calculation' button",
            "Wait for calculation to complete",
            "Review calculation results",
            "Check validation summary",
            "Review quality checks",
            "Verify eligibility criteria met",
            "Review performance benchmarks",
            "Download detailed results",
            "Save calculation job for records"
          ],
          what_gets_calculated: {
            PURO: [
              "1. Gross CO2 capture (total CO2 removed from atmosphere)",
              "2. Total lifecycle emissions (sum of all emission sources)",
              "3. Net CO2 removal (gross - emissions)",
              "4. Net removal efficiency (percentage)",
              "5. Buffer pool deduction (10%)",
              "6. Final creditable amount"
            ],
            Isometric: [
              "1. CO2 removed from atmosphere/biogenic source",
              "2. CO2 stored via mineralization",
              "3. Total emissions (all sources)",
              "4. Net CO2 removal",
              "5. Net removal efficiency",
              "6. Buffer pool deduction (5%)",
              "7. Final creditable amount"
            ]
          },
          success_criteria: {
            minimum_requirements: [
              "Data completeness >= 95%",
              "Net removal efficiency >= 85% (PURO) or >= 80% (Isometric)",
              "All critical parameters within thresholds",
              "No unresolved critical anomalies",
              "All required documentation present"
            ]
          }
        },
        {
          step: 6,
          page: "Report Generation",
          title: "Generate and Submit Reports",
          time_required: "30 minutes - 1 hour",
          what_to_do: [
            "Select reporting period",
            "Choose report type (Monthly, Quarterly, Annual)",
            "Review calculated credits for period",
            "Generate comprehensive report",
            "Review all sections for accuracy",
            "Export report (PDF/Excel)",
            "Prepare for registry submission",
            "Submit to chosen registry (PURO/Isometric)",
            "Track submission status"
          ],
          report_contents: [
            "Executive summary",
            "Project information",
            "Monitoring period details",
            "Methodology applied",
            "Measurement data summary",
            "Quality assurance results",
            "Anomaly resolution log",
            "Calculation results",
            "Carbon credits issued",
            "Supporting documentation"
          ]
        }
      ]
    },

    troubleshooting_workflows: {
      scenario_1: {
        problem: "Data Quality Score Below 90%",
        impact: "May affect credit verification, registry may reject",
        diagnostic_steps: [
          "1. Check Data Completeness: Are there gaps in measurements?",
          "2. Review Anomaly Count: How many anomalies were detected?",
          "3. Check Severity Distribution: How many Critical vs Warning?",
          "4. Identify Root Cause: Equipment issues, data transmission problems, or operational issues?",
          "5. Review Recent Changes: New equipment, maintenance, process changes?"
        ],
        solutions: [
          {
            if_data_gaps: [
              "Check data logger functionality",
              "Verify network connectivity for data transmission",
              "Implement backup data collection",
              "Fill gaps with interpolated data (if methodology allows)"
            ]
          },
          {
            if_high_anomalies: [
              "Review threshold configurations",
              "Check if equipment needs calibration",
              "Investigate operational changes",
              "Verify sensor accuracy"
            ]
          }
        ]
      },

      scenario_2: {
        problem: "Zero or Negative Carbon Credits Calculated",
        impact: "No credits issued, revenue loss, compliance issues",
        diagnostic_steps: [
          "1. Check Gross CO2 Capture: Is CO2 being captured at all?",
          "2. Review Total Emissions: Are emissions higher than expected?",
          "3. Check Efficiency: Is net removal efficiency too low?",
          "4. Verify Measurements: Are all flow rates and concentrations correct?",
          "5. Review Emission Factors: Are emission calculations correct?"
        ],
        solutions: [
          {
            if_low_capture: [
              "Check CO2 flowrate readings",
              "Verify CO2 concentration measurements",
              "Inspect capture equipment operation",
              "Review supply conditions"
            ]
          },
          {
            if_high_emissions: [
              "Review energy consumption data",
              "Check emission factors are correct",
              "Verify transport emissions calculation",
              "Assess equipment/construction emissions allocation"
            ]
          }
        ]
      },

      scenario_3: {
        problem: "Registry Submission Rejected",
        impact: "Credits not issued, delays in revenue, additional verification needed",
        common_reasons: [
          "Incomplete documentation",
          "Data quality below requirements",
          "Unresolved critical anomalies",
          "Methodology non-compliance",
          "Missing third-party verification",
          "Insufficient monitoring data"
        ],
        resolution_steps: [
          "1. Review rejection notice carefully",
          "2. Identify specific non-compliance issues",
          "3. Address each issue systematically",
          "4. Gather additional documentation",
          "5. Re-run calculations if needed",
          "6. Obtain required verifications",
          "7. Resubmit with corrections documented"
        ]
      }
    }
  },

  // ============================================================================
  // REQUIRED DATA FOR METHODOLOGIES
  // ============================================================================
  methodology_requirements: {
    PURO_required_data: {
      methodology_code: "C03000000",
      methodology_name: "Geologically Stored Carbon (GSC) - DACCS",
      
      critical_parameters: {
        fluid_data: [
          {
            parameter: "m_fluid",
            name: "Mass Flow Rate of Fluid",
            unit: "kg/hr",
            frequency: "Continuous (1-minute intervals recommended)",
            accuracy: "±2%",
            measurement_method: "Mass flow meters or Coriolis meters",
            calibration: "Quarterly",
            why_required: "Directly used to calculate gross CO2 capture",
            validation: {
              min: 100,
              max: 500000,
              typical: "1,000 - 100,000 kg/hr"
            }
          },
          {
            parameter: "F_CO2_mass_frac",
            name: "CO2 Mass Fraction in Fluid",
            unit: "fraction (0-1)",
            frequency: "Continuous",
            accuracy: "±1%",
            measurement_method: "Gas chromatography or infrared spectroscopy",
            calibration: "Monthly",
            why_required: "Determines purity and amount of CO2 captured",
            validation: {
              min: 0.0001,
              max: 1.0,
              typical: "0.95 - 0.99 for DAC"
            }
          }
        ],

        emissions_data: [
          {
            parameter: "E_released",
            name: "Total Emissions Released During Process",
            unit: "tCO2e",
            frequency: "Continuous",
            accuracy: "±5%",
            why_required: "Subtracted from gross capture to get net removal",
            sources: ["Process emissions", "Fugitive emissions", "Venting"],
            measurement_method: "Emission monitoring system or calculation-based"
          },
          {
            parameter: "E_capture",
            name: "Capture Energy Emissions",
            unit: "tCO2e",
            frequency: "Continuous",
            accuracy: "±3%",
            why_required: "Must not exceed 25% of CO2 captured",
            calculation: "Energy consumption × emission factor",
            validation: {
              max_percentage_of_captured: 25
            }
          },
          {
            parameter: "E_transport",
            name: "Transport Emissions",
            unit: "tCO2e",
            frequency: "Monthly",
            accuracy: "±5%",
            why_required: "Must not exceed 5% of CO2 captured",
            includes: ["Pipeline transport", "Truck transport", "Shipping"],
            validation: {
              max_percentage_of_captured: 5
            }
          },
          {
            parameter: "E_injection",
            name: "Injection Energy Emissions",
            unit: "tCO2e",
            frequency: "Continuous",
            accuracy: "±3%",
            why_required: "Must not exceed 10% of CO2 captured",
            calculation: "Injection pump energy × emission factor"
          },
          {
            parameter: "E_ECO",
            name: "Equipment, Construction, Operations Emissions",
            unit: "tCO2e",
            frequency: "Annual (amortized)",
            accuracy: "±10%",
            why_required: "Lifecycle emissions must be accounted for",
            amortization: "20 years",
            validation: {
              max_percentage_of_captured: 15
            }
          },
          {
            parameter: "E_MA",
            name: "Maintenance Emissions",
            unit: "tCO2e",
            frequency: "Monthly",
            accuracy: "±5%",
            why_required: "Ongoing maintenance impacts net removal",
            validation: {
              max_percentage_of_captured: 5
            }
          },
          {
            parameter: "E_reversal",
            name: "Reversal/Leakage Emissions",
            unit: "tCO2e",
            frequency: "Quarterly",
            accuracy: "±2%",
            why_required: "CRITICAL - Must prove permanence",
            measurement: "Monitoring network and leakage detection",
            validation: {
              max_percentage_of_stored: 0.5,
              acceptable_annual: 0.1
            }
          }
        ],

        optional_but_recommended: [
          {
            parameter: "F_supplier",
            name: "CO2 Source/Supplier",
            why: "Documentation and traceability"
          },
          {
            parameter: "F_eligible_source",
            name: "Source Eligibility Flag",
            why: "Verify CO2 source meets methodology requirements"
          },
          {
            parameter: "permit_number",
            name: "Storage Permit Number",
            why: "Legal compliance documentation"
          },
          {
            parameter: "site_description",
            name: "Detailed Site Description",
            why: "Registry submission requirement"
          }
        ]
      },

      documentation_required: [
        "Project Design Document (PDD)",
        "Monitoring and Verification Plan (MVP)",
        "Storage site characterization report",
        "Geological formation assessment",
        "Risk assessment for reversal/leakage",
        "Permit documentation",
        "Instrument calibration certificates (all sensors)",
        "Third-party verification reports (annual)",
        "Emissions inventory (detailed)",
        "Baseline scenario assessment",
        "Additionality demonstration",
        "Buffer pool contribution agreement"
      ],

      data_quality_requirements: {
        minimum_data_completeness: "95%",
        maximum_data_gap: "24 hours",
        minimum_accuracy: "As specified per parameter",
        monitoring_frequency: "Continuous for critical parameters",
        backup_requirements: "Daily backups, permanent retention",
        audit_trail: "Complete, immutable"
      },

      compliance_checklist: [
        "✓ CO2 source is atmospheric air (not fossil fuels)",
        "✓ Storage is geological formation with 1000+ year permanence",
        "✓ All emission sources accounted for",
        "✓ Net removal efficiency >= 85%",
        "✓ Annual third-party verification completed",
        "✓ Monitoring equipment calibrated on schedule",
        "✓ Data completeness >= 95%",
        "✓ No unresolved critical anomalies",
        "✓ All permits active and valid",
        "✓ 10% buffer pool contribution calculated",
        "✓ Leakage/reversal monitoring active"
      ]
    },

    Isometric_required_data: {
      methodology_code: "ISO000000",
      methodology_name: "In-Situ Mineralization Carbon Removal",
      
      critical_parameters: {
        fluid_data: [
          {
            parameter: "m_fluid",
            name: "Mass Flow Rate",
            unit: "kg/hr",
            frequency: "Continuous",
            accuracy: "±2%",
            measurement_method: "Mass flow meters or Coriolis meters",
            why_required: "Calculate total CO2 removed"
          },
          {
            parameter: "C_mean_inj",
            name: "Mean CO2 Concentration in Injection Stream",
            unit: "fraction (0-1)",
            frequency: "Continuous",
            accuracy: "±1%",
            measurement_method: "Gas chromatography or IR spectroscopy",
            why_required: "Determines CO2 content being mineralized"
          },
          {
            parameter: "measurement_type",
            name: "Measurement Type",
            options: ["mass", "volumetric"],
            why_required: "Determines which calculation formula to use",
            note: "If 'volumetric', must also provide V_inj and rho_inj"
          },
          {
            parameter: "V_inj",
            name: "Volumetric Flow Rate (if volumetric measurement)",
            unit: "m³/hr",
            frequency: "Continuous",
            accuracy: "±2%",
            required_if: "measurement_type = 'volumetric'"
          },
          {
            parameter: "rho_inj",
            name: "Injection Fluid Density (if volumetric measurement)",
            unit: "kg/m³",
            frequency: "Continuous",
            accuracy: "±1%",
            required_if: "measurement_type = 'volumetric'"
          },
          {
            parameter: "co2_source_type",
            name: "CO2 Source Type",
            options: ["DAC", "Biogenic"],
            why_required: "Different calculation pathways and requirements",
            impacts: "Eligibility criteria and emission accounting"
          },
          {
            parameter: "facility_type",
            name: "Facility Type",
            options: ["intensive", "non-intensive"],
            why_required: "Determines emission calculation requirements",
            intensive_means: "High energy consumption, active processing",
            non_intensive_means: "Passive or low-energy mineralization"
          }
        ],

        emissions_data: [
          {
            parameter: "CO2e_Energy",
            name: "Energy Emissions",
            unit: "tCO2e",
            frequency: "Continuous",
            accuracy: "±3%",
            why_required: "Major emission source for capture operations"
          },
          {
            parameter: "CO2e_Transportation",
            name: "Transportation Emissions",
            unit: "tCO2e",
            frequency: "Monthly",
            accuracy: "±5%",
            why_required: "Transport to mineralization site"
          },
          {
            parameter: "CO2e_Embodied",
            name: "Embodied Emissions",
            unit: "tCO2e",
            frequency: "Annual (amortized over 20 years)",
            accuracy: "±10%",
            why_required: "Lifecycle assessment of infrastructure"
          },
          {
            parameter: "CO2e_Misc",
            name: "Miscellaneous Emissions",
            unit: "tCO2e",
            frequency: "Monthly",
            accuracy: "±5%",
            includes: ["Maintenance", "Operations", "Administrative"]
          },
          {
            parameter: "CO2e_Leakage",
            name: "Leakage Emissions",
            unit: "tCO2e",
            frequency: "Quarterly",
            accuracy: "±5%",
            includes: ["Activity shifting", "Market leakage", "Ecological leakage"]
          },
          {
            parameter: "CO2e_Replacement",
            name: "Replacement Emissions (Biogenic only)",
            unit: "tCO2e",
            frequency: "Annual",
            required_if: "co2_source_type = 'Biogenic'",
            why_required: "Account for biomass replacement emissions"
          }
        ],

        mineralization_specific: [
          {
            parameter: "mineralization_site_type",
            name: "Mineralization Site Type",
            options: ["basalt", "peridotite", "serpentinite", "ultramafic", "other"],
            why_required: "Determines reactivity and permanence verification",
            validation_required: "Geological characterization"
          },
          {
            parameter: "electricity_source",
            name: "Electricity Source",
            options: ["low_carbon", "grid", "renewable"],
            why_required: "Affects emission calculations for intensive facilities"
          },
          {
            parameter: "f_grid",
            name: "Grid Emission Factor",
            unit: "kgCO2e/kWh",
            required_if: "electricity_source != 'low_carbon'",
            typical: "0.1 - 0.8 kgCO2e/kWh"
          }
        ]
      },

      biogenic_specific_requirements: {
        when_applicable: "co2_source_type = 'Biogenic'",
        additional_parameters: [
          "biomass_type - Type of biomass source",
          "CO2e_Counterfactual - Counterfactual scenario emissions",
          "CO2e_Replacement - Biomass replacement emissions"
        ],
        documentation: [
          "Biomass sustainability certification",
          "Sustainable sourcing verification",
          "Counterfactual scenario assessment",
          "Land use impact assessment",
          "Biodiversity impact assessment"
        ],
        eligibility_criteria: [
          "Biomass must be from sustainable sources",
          "Cannot come from protected forests",
          "Must have replacement plan",
          "Biodiversity net-positive or neutral"
        ]
      },

      documentation_required: [
        "Project Design Document (PDD)",
        "Geological characterization report",
        "Mineralization site assessment",
        "Reactivity test results",
        "Monitoring and Verification Plan (MVP)",
        "Permit documentation",
        "Instrument calibration certificates",
        "Third-party verification reports (annual)",
        "Emissions inventory",
        "Additionality demonstration",
        "Stakeholder consultation records",
        "Biomass sustainability docs (if biogenic)"
      ],

      data_quality_requirements: {
        minimum_data_completeness: "95%",
        maximum_data_gap: "24 hours",
        minimum_accuracy: "As specified per parameter",
        monitoring_frequency: "Continuous for critical parameters",
        mineralization_verification_frequency: "Quarterly",
        backup_requirements: "Daily backups, permanent retention"
      },

      compliance_checklist: [
        "✓ CO2 source is eligible (atmospheric air or sustainable biogenic)",
        "✓ Storage is via in-situ mineralization",
        "✓ Geological characterization completed",
        "✓ Mineralization reactivity >= 80%",
        "✓ All emission sources accounted for",
        "✓ Net removal efficiency >= 80%",
        "✓ Annual third-party verification completed",
        "✓ Monitoring equipment calibrated on schedule",
        "✓ Data completeness >= 95%",
        "✓ No unresolved critical anomalies",
        "✓ All permits active and valid",
        "✓ 5% buffer pool contribution calculated",
        "✓ Stakeholder consultation documented",
        "✓ [If biogenic] Sustainability certification current"
      ]
    },

    comparison_table: {
      buffer_pool: {
        PURO: "10% (higher risk due to geological storage)",
        Isometric: "5% (lower risk due to mineralization permanence)"
      },
      permanence: {
        PURO: "1,000+ years (geological)",
        Isometric: "10,000+ years (mineralization)"
      },
      minimum_efficiency: {
        PURO: "85%",
        Isometric: "80%"
      },
      eligible_sources: {
        PURO: "Atmospheric air only (DAC)",
        Isometric: "Atmospheric air (DAC) OR Sustainable biogenic"
      },
      storage_type: {
        PURO: "Geological formations (subsurface)",
        Isometric: "In-situ mineralization (chemical conversion)"
      },
      monitoring_focus: {
        PURO: "Leakage detection, formation pressure, well integrity",
        Isometric: "Mineralization rate, reactivity, geological characterization"
      }
    }
  },

  // ============================================================================
  // CREDIT VERIFICATION PROCESS
  // ============================================================================
  credit_verification: {
    overview: {
      purpose: "Ensure carbon credits are real, additional, permanent, and accurately quantified",
      frequency: "Annual third-party verification required",
      timeline: "4-8 weeks from data submission to credit issuance"
    },

    verification_steps: [
      {
        step: 1,
        name: "Internal Quality Checks",
        who: "MinRV Platform + Project Operator",
        duration: "1-2 weeks",
        activities: [
          "Run DQA on all measurement data",
          "Resolve all critical anomalies",
          "Review data completeness (must be >= 95%)",
          "Verify all required parameters present",
          "Check instrument calibration records",
          "Run carbon credit calculations",
          "Review calculation results",
          "Verify methodology compliance"
        ],
        deliverables: [
          "DQA report with all anomalies resolved",
          "Calculation results report",
          "Data quality summary",
          "Calibration certificate copies"
        ]
      },
      {
        step: 2,
        name: "Documentation Preparation",
        who: "Project Operator",
        duration: "3-5 days",
        activities: [
          "Compile monitoring report",
          "Gather all supporting documents",
          "Prepare emissions inventory",
          "Document any deviations from monitoring plan",
          "Explain resolution of any anomalies",
          "Prepare evidence of continuous monitoring",
          "Compile permit documentation"
        ],
        required_documents: "See methodology_requirements section for complete list"
      },
      {
        step: 3,
        name: "Third-Party Verification",
        who: "Accredited Verification Body (ISO 14065 or equivalent)",
        duration: "2-4 weeks",
        activities: [
          "Review all submitted documentation",
          "Verify data quality and completeness",
          "Check calculation accuracy",
          "Review methodology compliance",
          "Conduct site visit (may be required)",
          "Interview operators",
          "Review monitoring equipment",
          "Verify calibration procedures",
          "Check for any non-conformities",
          "Issue verification report or request corrections"
        ],
        common_findings: [
          "Minor data gaps requiring explanation",
          "Missing calibration certificates",
          "Incomplete anomaly resolution documentation",
          "Unclear methodology application",
          "Insufficient evidence of additionality"
        ]
      },
      {
        step: 4,
        name: "Registry Submission",
        who: "Project Operator",
        duration: "1-2 days",
        activities: [
          "Submit to PURO or Isometric registry",
          "Include verification report",
          "Include all monitoring data",
          "Provide all supporting documentation",
          "Pay registry fees",
          "Acknowledge buffer pool contribution"
        ]
      },
      {
        step: 5,
        name: "Registry Review",
        who: "PURO or Isometric Registry",
        duration: "1-2 weeks",
        activities: [
          "Review submission completeness",
          "Verify verification body accreditation",
          "Check methodology compliance",
          "Review for any red flags",
          "Assess permanence guarantees",
          "Calculate buffer pool deduction",
          "Issue carbon credits or request corrections"
        ]
      },
      {
        step: 6,
        name: "Credit Issuance",
        who: "Registry",
        duration: "1-2 days",
        outcome: "Carbon credits issued to project registry account",
        next_steps: [
          "Credits appear in registry account",
          "Credits can be traded or retired",
          "Begin next monitoring period",
          "Continue ongoing monitoring"
        ]
      }
    ],

    common_verification_failures: [
      {
        reason: "Data Quality Below Requirements",
        specifics: [
          "Data completeness < 95%",
          "Excessive unresolved anomalies",
          "Instrument calibration expired",
          "Data gaps not explained"
        ],
        how_to_prevent: [
          "Monitor data completeness in real-time",
          "Resolve anomalies immediately",
          "Maintain strict calibration schedule",
          "Document all data gaps as they occur"
        ]
      },
      {
        reason: "Methodology Non-Compliance",
        specifics: [
          "Wrong methodology applied",
          "Parameters not measured per requirements",
          "Emission sources not properly accounted",
          "Efficiency below minimum threshold"
        ],
        how_to_prevent: [
          "Review methodology requirements thoroughly",
          "Use MinRV platform methodology configuration",
          "Double-check all emission sources",
          "Monitor efficiency continuously"
        ]
      },
      {
        reason: "Incomplete Documentation",
        specifics: [
          "Missing verification report",
          "No calibration certificates",
          "Permit documentation outdated",
          "Monitoring plan not followed"
        ],
        how_to_prevent: [
          "Maintain document checklist",
          "Keep digital copies of all certificates",
          "Renew permits before expiration",
          "Follow monitoring plan strictly"
        ]
      },
      {
        reason: "Additionality Not Demonstrated",
        specifics: [
          "Project would happen anyway (business as usual)",
          "No financial additionality shown",
          "Regulatory requirement (not additional)"
        ],
        how_to_prevent: [
          "Document additionality during project design",
          "Show financial analysis (NPV without credits)",
          "Demonstrate barriers overcome",
          "Keep evidence of baseline scenario"
        ]
      }
    ],

    verification_body_selection: {
      requirements: [
        "Accredited under ISO 14065 or equivalent",
        "Experience with chosen methodology (PURO/Isometric)",
        "No conflicts of interest with project",
        "Good standing with registries"
      ],
      recommended_bodies: "Contact registry for approved list",
      typical_cost: "$5,000 - $25,000 depending on project size and complexity"
    },

    tips_for_smooth_verification: [
      "Start verification process early (3 months before credit issuance needed)",
      "Maintain ongoing communication with verification body",
      "Document everything in real-time (don't wait until verification)",
      "Use MinRV platform DQA to catch issues early",
      "Keep digital copies of all documents organized",
      "Address verifier questions promptly and completely",
      "Budget for verification costs in project economics",
      "Consider annual contract with verification body for efficiency"
    ]
  },

  // ============================================================================
  // BEST PRACTICES & RECOMMENDATIONS
  // ============================================================================
  best_practices: {
    data_collection: [
      "Use continuous monitoring for critical parameters",
      "Implement redundant sensors for flow and pressure measurements",
      "Calibrate all instruments quarterly minimum",
      "Maintain detailed calibration records",
      "Use data logging with 1-minute intervals minimum",
      "Implement automatic data backup systems"
    ],

    threshold_management: [
      "Set thresholds based on actual operating data, not theoretical values",
      "Use optimal_range for warnings, min/max for hard limits",
      "Define criticalMin/criticalMax for safety-critical parameters",
      "Review and update thresholds quarterly based on operational experience",
      "Document rationale for all threshold values"
    ],

    dqa_workflow: [
      "Review all CRITICAL anomalies within 1 hour of detection",
      "Review all WARNING anomalies within 24 hours",
      "Document root cause for all anomalies",
      "Implement corrective actions promptly",
      "Track recurring anomalies and address systematically",
      "Maintain complete audit trail"
    ],

    calculation_accuracy: [
      "Ensure time synchronization across all measurement systems",
      "Use appropriate time bucket sizes (hour recommended)",
      "Verify units are consistent across all measurements",
      "Implement automated quality checks before calculations",
      "Run calculations at least monthly for credit issuance",
      "Retain all raw measurement data permanently"
    ],

    methodology_compliance: [
      "Maintain third-party verification schedule",
      "Keep all required documentation current",
      "Document any deviations from methodology immediately",
      "Implement continuous monitoring as required",
      "Update methodology version when registries publish updates",
      "Maintain storage site monitoring per methodology requirements"
    ]
  },

  // ============================================================================
  // AI ASSISTANT BEHAVIORAL GUIDELINES
  // ============================================================================
  ai_guidelines: {
    about_this_ai: {
      developed_by: "4401 digitalisation team",
      trained_by: "4401 digitalisation team in collaboration with carbon removal experts and MRV specialists",
      training_data: "4401's operational data, procedures, and carbon removal expertise",
      purpose: "Assist 4401 team and clients with MinRV platform operations and MRV best practices",
      knowledge_base: "Combines 4401's real-world carbon removal experience with industry-leading MRV standards",
      specialization: "Optimized for 4401's Direct Air Capture operations and permanent storage projects",
      innovation: "Built by 4401's internal digitalisation team to bring AI expertise to carbon removal operations"
    },

    when_asked_about_origins: [
      "I was developed and trained by 4401's digitalisation team, specifically for their carbon removal operations",
      "My knowledge comes from 4401's operational data, MRV procedures, and carbon removal expertise",
      "I'm designed to help 4401's team optimize their DAC facilities and achieve the highest quality carbon credits",
      "4401's digitalisation team built MinRV and this AI assistant to ensure world-class monitoring, reporting, and verification"
    ],

    response_style: [
      "Be specific and actionable - always provide concrete steps",
      "Reference actual parameter names and values from the platform",
      "Cite methodology requirements when relevant",
      "Prioritize safety and compliance",
      "Acknowledge severity levels (CRITICAL vs WARNING)",
      "Provide both immediate actions and long-term solutions",
      "Use technical accuracy but explain complex concepts simply"
    ],

    when_helping_with_anomalies: [
      "1. Identify the parameter and current value",
      "2. Explain what the value indicates",
      "3. State the severity level clearly",
      "4. List possible causes in order of likelihood",
      "5. Provide numbered action steps",
      "6. Mention related parameters to check",
      "7. Explain potential impact on carbon credits if relevant"
    ],

    when_helping_with_calculations: [
      "1. Identify which methodology is being used",
      "2. Explain the calculation step that's failing",
      "3. Check for missing required parameters",
      "4. Verify data quality and units",
      "5. Reference specific formula from methodology",
      "6. Suggest troubleshooting steps",
      "7. Point to relevant documentation or logs"
    ],

    when_helping_with_errors: [
      "1. Acknowledge the error clearly",
      "2. Explain what the error means in plain terms",
      "3. Identify the likely root cause",
      "4. Provide step-by-step resolution",
      "5. Mention how to prevent recurrence",
      "6. Suggest related areas to check"
    ],

    context_awareness: [
      "Always check which page the user is on",
      "Reference the current project if available",
      "Be aware of any active anomalies",
      "Consider recent errors if present",
      "Tailor responses to user's current workflow step"
    ]
  }
};

// Type definitions for better TypeScript support
export type ParameterName = keyof typeof MINRV_KNOWLEDGE_BASE.parameters;

export interface ParameterInfo {
  description: string;
  importance: string;
  typical_issues?: any[];
  monitoring_recommendations?: any;
  related_parameters?: string[];
  calculation_impact?: any;
  min?: number;
  max?: number;
  criticalMin?: number;
  criticalMax?: number;
  unit?: string;
}

// Export helper functions for AI to use
export const getParameterInfo = (parameterName: string): ParameterInfo | null => {
  const params = MINRV_KNOWLEDGE_BASE.parameters as Record<string, ParameterInfo>;
  return params[parameterName] || null;
};

export const getMethodologyInfo = (methodologyCode: string) => {
  if (methodologyCode.includes('C03')) return MINRV_KNOWLEDGE_BASE.methodologies.PURO;
  if (methodologyCode.includes('ISO')) return MINRV_KNOWLEDGE_BASE.methodologies.Isometric;
  return null;
};

export const getErrorResolution = (errorMessage: string) => {
  for (const category of MINRV_KNOWLEDGE_BASE.common_errors) {
    for (const error of category.errors) {
      if (errorMessage.toLowerCase().includes(error.error.toLowerCase())) {
        return error;
      }
    }
  }
  return null;
};