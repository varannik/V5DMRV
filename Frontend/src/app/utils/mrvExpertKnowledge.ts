// src/app/utils/mrvExpertKnowledge.ts
/**
 * ============================================================================
 * MRV EXPERT-LEVEL KNOWLEDGE MODULE
 * ============================================================================
 * This module contains advanced MRV expertise including:
 * - Carbon market mechanisms and dynamics
 * - International standards and frameworks
 * - Advanced verification techniques
 * - Risk assessment and management
 * - Financial modeling and economics
 * - Regulatory compliance frameworks
 * - Industry benchmarks and best practices
 * ============================================================================
 */

export const MRV_EXPERT_KNOWLEDGE = {

    // ============================================================================
    // CARBON MARKET FUNDAMENTALS
    // ============================================================================
    carbon_markets: {
      overview: {
        definition: "Carbon markets enable trading of carbon credits (representing 1 tCO2 reduced or removed) to meet climate targets",
        purpose: "Create economic incentive for emissions reduction and carbon removal",
        market_size: "Global voluntary carbon market ~$2 billion (2023), projected $50+ billion by 2030",
        growth_drivers: [
          "Corporate net-zero commitments",
          "ESG investment mandates",
          "Regulatory pressure (EU CBAM, etc.)",
          "Article 6 of Paris Agreement implementation",
          "Quality standards improvement"
        ]
      },
  
      market_types: {
        compliance_markets: {
          description: "Mandatory markets regulated by governments",
          examples: [
            "EU ETS (European Union Emissions Trading System)",
            "California Cap-and-Trade",
            "RGGI (Regional Greenhouse Gas Initiative)",
            "China National ETS",
            "UK ETS"
          ],
          characteristics: [
            "Legally binding emission caps",
            "Allowances allocated or auctioned",
            "Heavy penalties for non-compliance",
            "Prices typically higher ($50-100+ per tCO2)",
            "Strict additionality not always required"
          ],
          relevance_to_minrv: "Limited - MinRV focuses on voluntary market CDR"
        },
  
        voluntary_markets: {
          description: "Companies voluntarily purchase credits for carbon neutrality/offsetting",
          examples: [
            "Verra (VCS/VCM)",
            "Gold Standard",
            "PURO.earth (CO2 removal)",
            "Isometric",
            "Climate Action Reserve",
            "ACR (American Carbon Registry)"
          ],
          characteristics: [
            "No regulatory mandate",
            "Quality varies significantly",
            "Prices range $5-$200+ per tCO2",
            "Strict additionality required",
            "Focus on co-benefits (SDGs)"
          ],
          relevance_to_minrv: "PRIMARY - MinRV enables voluntary carbon removal credits"
        }
      },
  
      credit_types: {
        carbon_offsets: {
          definition: "Credits from emissions reduction (avoided emissions)",
          examples: [
            "Renewable energy projects replacing fossil fuels",
            "Forest conservation (avoided deforestation)",
            "Methane capture from landfills",
            "Energy efficiency improvements"
          ],
          characteristics: [
            "Prevent emissions that would have occurred",
            "Baseline/counterfactual critical",
            "Additionality often debated",
            "Not permanent removal",
            "Typically lower price ($5-50/tCO2)"
          ],
          quality_concerns: [
            "Baseline inflation (overcrediting)",
            "Leakage (emissions shift elsewhere)",
            "Permanence risk (forests can burn)",
            "Additionality doubts (would have happened anyway)"
          ]
        },
  
        carbon_removal: {
          definition: "Credits from physically removing CO2 from atmosphere",
          examples: [
            "Direct Air Capture (DAC) - MinRV focus",
            "Bioenergy with CCS (BECCS)",
            "Enhanced weathering",
            "Biochar",
            "Ocean alkalinity enhancement"
          ],
          characteristics: [
            "Actual CO2 removed from atmosphere",
            "Measurable and verifiable",
            "High permanence (especially geological/mineralization)",
            "Climate positive (reverses emissions)",
            "Premium pricing ($100-$1000+ per tCO2)"
          ],
          why_premium: [
            "Scarce supply (technology nascent)",
            "High quality and permanence",
            "Meets SBTi requirements for neutralization",
            "Corporate preference for credible claims",
            "Future-proof (regulatory trend favoring removal)"
          ],
          minrv_advantage: "MinRV specializes in high-quality removal credits (DAC + storage)"
        }
      },
  
      pricing_dynamics: {
        factors_affecting_price: [
          {
            factor: "Methodology Quality",
            impact: "High-quality methodologies (PURO, Isometric) command 2-5x premium over weak offsets",
            example: "DAC with geological storage: $300-600/tCO2 vs cookstove offsets: $5-15/tCO2"
          },
          {
            factor: "Permanence",
            impact: "Longer permanence = higher price",
            example: "Mineralization (10,000 years): premium vs forest (100 years): discount"
          },
          {
            factor: "Vintage (Year)",
            impact: "Recent vintage preferred, commands premium",
            example: "2024 vintage may trade 10-20% higher than 2020 vintage"
          },
          {
            factor: "Co-Benefits",
            impact: "SDG alignment, biodiversity, community benefits add 10-30% premium",
            example: "Project with UN SDG alignment gets higher price"
          },
          {
            factor: "Verification Quality",
            impact: "Rigorous third-party verification adds confidence and premium",
            example: "ISO 14065 accredited verifier vs unknown verifier"
          },
          {
            factor: "Supply/Demand",
            impact: "Market dynamics - scarcity drives prices up",
            example: "Corporate rush before compliance deadlines increases demand"
          },
          {
            factor: "Buyer Type",
            impact: "Direct corporate buyers pay more than intermediaries",
            example: "Microsoft pays premium for DAC vs broker buying commodity credits"
          }
        ],
  
        price_benchmarks: {
          commodity_offsets: "$5-20 per tCO2 (avoided deforestation, cookstoves)",
          quality_offsets: "$20-50 per tCO2 (verified renewable energy, improved methodology)",
          carbon_removal: "$100-300 per tCO2 (biochar, enhanced weathering)",
          dac_geological: "$300-600 per tCO2 (DAC + geological storage - PURO)",
          dac_mineralization: "$400-800 per tCO2 (DAC + mineralization - Isometric)",
          emerging_tech: "$500-1000+ per tCO2 (novel removal methods, early adopters)"
        },
  
        market_trends: {
          shift_to_removal: "Corporate buyers increasingly prefer removal over offsets",
          quality_premium_widening: "Price gap between high and low quality credits expanding",
          transparency_demands: "Buyers requiring detailed MRV data and documentation",
          long_term_contracts: "Offtake agreements becoming common (5-10 year commitments)",
          regulatory_influence: "EU and US regulations favoring high-permanence removal"
        }
      },
  
      key_buyers: {
        tech_companies: {
          examples: ["Microsoft", "Google", "Meta", "Stripe", "Shopify"],
          preferences: [
            "High-quality removal only",
            "Long-term permanence (1000+ years)",
            "Transparent MRV and data access",
            "Willing to pay premium ($300-1000/tCO2)",
            "Advance market commitments (AMCs)"
          ],
          volume: "Typically 1,000 - 100,000 tCO2 per year"
        },
  
        financial_institutions: {
          examples: ["JP Morgan", "Goldman Sachs", "Swiss Re"],
          preferences: [
            "Diversified portfolio approach",
            "Mix of removal and avoidance",
            "Focus on vintage and liquidity",
            "Price-conscious ($50-200/tCO2 range)"
          ],
          volume: "Large buyers: 100,000+ tCO2 annually"
        },
  
        corporates: {
          examples: ["Airlines", "Energy companies", "Consumer goods"],
          preferences: [
            "Mix of quality levels for different claims",
            "Co-benefits important (SDGs, community)",
            "Geographic preference (local projects)",
            "Moderate pricing ($30-150/tCO2)"
          ],
          volume: "Varies widely: 500 - 50,000 tCO2/year"
        }
      }
    },
  
    // ============================================================================
    // REGULATORY AND STANDARDS FRAMEWORK
    // ============================================================================
    regulatory_framework: {
      international_agreements: {
        paris_agreement: {
          overview: "2015 UN climate agreement limiting warming to well below 2°C, preferably 1.5°C",
          article_6: {
            description: "Establishes international carbon market mechanisms",
            key_provisions: [
              "Article 6.2: Bilateral carbon trading between countries",
              "Article 6.4: Centralized UN carbon market mechanism (successor to CDM)",
              "Corresponding adjustments to prevent double counting",
              "Share of proceeds for adaptation fund"
            ],
            impact_on_mrv: [
              "Stricter MRV requirements than previous mechanisms",
              "Digital MRV systems preferred",
              "Real-time monitoring encouraged",
              "Transparency central to framework"
            ],
            timeline: "Implementation ongoing (2024-2025)"
          },
          ndc_commitments: {
            description: "Nationally Determined Contributions - country climate pledges",
            relevance: "Countries may use carbon markets to meet NDC targets",
            implication: "CDR projects could sell to countries via Article 6.2"
          }
        },
  
        ipcc_guidelines: {
          overview: "Intergovernmental Panel on Climate Change - scientific basis for climate policy",
          relevance_to_mrv: [
            "2006 IPCC Guidelines for National GHG Inventories",
            "2019 Refinement provides updated methodologies",
            "AR6 report emphasizes need for CDR at scale",
            "Provides emission factors and calculation methods"
          ],
          key_principles: [
            "Transparency",
            "Accuracy",
            "Completeness",
            "Consistency",
            "Comparability"
          ]
        },
  
        unfccc_mechanisms: {
          cdm: {
            name: "Clean Development Mechanism",
            status: "Legacy system (2005-2020), being phased out",
            lessons_learned: [
              "Additionality challenges (many projects not additional)",
              "Baseline inflation issues",
              "Excessive bureaucracy",
              "Long approval times (18-24 months)"
            ],
            relevant_to_new_projects: "Methodologies provide useful reference, but not directly applicable"
          },
          article_6_4: {
            name: "Paris Agreement Mechanism (successor to CDM)",
            status: "Being implemented 2024-2025",
            improvements: [
              "Streamlined approval process",
              "Stronger additionality tests",
              "Digital MRV integration",
              "Focus on real, additional, permanent reductions/removals"
            ]
          }
        }
      },
  
      quality_standards: {
        iso_14064: {
          name: "ISO 14064 - GHG Accounting and Verification",
          parts: [
            {
              part: "ISO 14064-1",
              scope: "Organization-level GHG inventories",
              relevance: "How companies account for their emissions"
            },
            {
              part: "ISO 14064-2",
              scope: "Project-level GHG quantification",
              relevance: "DIRECTLY APPLICABLE - Framework for carbon projects",
              key_requirements: [
                "Project boundary definition",
                "Baseline scenario establishment",
                "Monitoring plan",
                "Quantification methodology",
                "Data quality management"
              ]
            },
            {
              part: "ISO 14064-3",
              scope: "Verification and validation",
              relevance: "Standards for third-party verifiers",
              requirements: [
                "Verifier competence",
                "Independence and impartiality",
                "Verification process",
                "Reporting requirements"
              ]
            }
          ],
          adoption: "Widely used in voluntary markets, basis for many methodologies"
        },
  
        iso_14065: {
          name: "ISO 14065 - Accreditation of Verification Bodies",
          purpose: "Ensures verifiers meet competence and independence standards",
          requirements: [
            "Technical competence in GHG accounting",
            "Independence from project developers",
            "Quality management systems",
            "Accreditation by national body",
            "Regular audits and reviews"
          ],
          relevance_to_minrv: "Third-party verifiers MUST be ISO 14065 accredited for PURO/Isometric"
        },
  
        sbti: {
          name: "Science Based Targets initiative",
          purpose: "Framework for corporate climate targets aligned with Paris Agreement",
          net_zero_standard: {
            key_requirements: [
              "90% absolute emissions reduction from baseline",
              "Only high-quality carbon removal for neutralization (final 10%)",
              "No offsets count toward reduction targets",
              "Removal must be permanent (>1000 years)"
            ],
            implication_for_minrv: "DAC with geological/mineralization storage qualifies for neutralization",
            why_important: "2000+ companies committed to SBTi - major demand driver for removal"
          }
        },
  
        oxford_principles: {
          name: "Oxford Offsetting Principles",
          purpose: "Academic framework for responsible carbon credit use",
          principles: [
            "Cut emissions first (don't use offsets to delay reduction)",
            "Shift to carbon removal over time",
            "Prefer long-term storage",
            "Support portfolio of solutions",
            "Transparent accounting"
          ],
          influence: "Increasingly adopted by leading companies as voluntary standard"
        }
      },
  
      registry_specific_requirements: {
        puro_earth: {
          focus: "Carbon dioxide removal (CDR) only",
          methodology_approval: "Rigorous scientific review process",
          unique_features: [
            "Only CDR credits (no offsets)",
            "Supplier model (methodology approved, not individual projects)",
            "CO2 removal certificates (CORCs) - not traditional credits",
            "Continuous monitoring required",
            "Real-time data transparency"
          ],
          verification: [
            "Annual third-party verification mandatory",
            "ISO 14065 accredited verifiers required",
            "Detailed MRV data review",
            "Site visits may be required"
          ],
          issuance_timeline: "Typically 4-6 weeks after verification report submitted"
        },
  
        isometric: {
          focus: "Durable carbon removal with enhanced transparency",
          methodology_approach: "Protocol-based, open-source methodologies",
          unique_features: [
            "Real-time monitoring dashboard",
            "Public data transparency",
            "Advanced MRV technology integration",
            "Focus on mineralization and durable storage",
            "Lower buffer for permanent storage (5% vs 10%)"
          ],
          verification: [
            "Quarterly monitoring required",
            "Annual third-party verification",
            "Geological characterization mandatory for mineralization",
            "Stakeholder consultation documented"
          ],
          durability_ratings: "Projects rated by permanence (Tier 1: 1000+ years most valuable)"
        }
      },
  
      emerging_regulations: {
        eu_carbon_removal_certification: {
          name: "EU Carbon Removal Certification Framework (CRCF)",
          status: "Proposed 2022, implementation 2024-2025",
          requirements: [
            "QU.A.L.ITY criteria: Quantification, Additionality, Long-term storage, Sustainability",
            "Independent verification mandatory",
            "Registry of certified removals",
            "Harmonized MRV standards"
          ],
          impact: "Will become gold standard for CDR in Europe"
        },
  
        us_developments: {
          irs_45q: {
            name: "Section 45Q Tax Credit for Carbon Capture",
            credits: "$85/tCO2 for geological storage, $180/tCO2 for utilization",
            requirements: [
              "Minimum capture thresholds",
              "Secure geological storage",
              "Monitoring and verification",
              "EPA reporting (Subpart RR)"
            ],
            stacking: "Can combine with voluntary market credits (check project-specific rules)"
          },
          ftc_green_claims: {
            name: "FTC Green Guides",
            purpose: "Prevent greenwashing in environmental claims",
            requirements: [
              "Substantiation for all claims",
              "Clear disclosure of offsets vs removal",
            "Avoid misleading permanence claims",
              "Transparent methodology"
            ],
            risk: "Companies making false carbon neutral claims face penalties"
          }
        }
      }
    },
  
    // ============================================================================
    // ADVANCED MRV TECHNIQUES
    // ============================================================================
    advanced_mrv: {
      monitoring_technologies: {
        flow_measurement: {
          coriolis_meters: {
            principle: "Measures mass flow based on Coriolis effect",
            accuracy: "±0.1-0.2% of rate",
            advantages: [
              "Direct mass measurement (no density correction needed)",
              "High accuracy",
              "Works with multiphase fluids",
              "Measures density simultaneously"
            ],
            disadvantages: [
              "Expensive ($5,000-50,000+)",
              "Requires straight pipe runs",
              "Can be affected by vibration"
            ],
            best_for: "Critical CO2 flow measurement in PURO/Isometric projects",
            calibration: "Annually minimum, quarterly recommended"
          },
          ultrasonic_meters: {
            principle: "Transit-time or Doppler shift measurement",
            accuracy: "±0.5-2% of rate",
            advantages: [
              "Non-invasive (clamp-on available)",
              "No pressure drop",
              "Low maintenance",
              "Works with large pipes"
            ],
            disadvantages: [
              "Requires clean fluids",
              "Affected by temperature",
              "Lower accuracy than Coriolis"
            ],
            best_for: "Large-scale water flow measurement",
            calibration: "Annually"
          },
          differential_pressure: {
            principle: "Orifice plate, venturi, or flow nozzle",
            accuracy: "±1-5% of rate",
            advantages: [
              "Simple and robust",
              "Low cost ($500-5,000)",
              "Well understood technology"
            ],
            disadvantages: [
              "Pressure loss",
              "Wear over time",
              "Requires density/temperature compensation"
            ],
            best_for: "Non-critical measurements, budget constrained projects",
            calibration: "Semi-annually due to wear"
          }
        },
  
        concentration_measurement: {
          gas_chromatography: {
            principle: "Separate and quantify gas components",
            accuracy: "±0.5-1% absolute",
            advantages: [
              "Gold standard for CO2 purity",
              "Detects all impurities",
              "High precision",
              "Provides detailed composition"
            ],
            disadvantages: [
              "Expensive ($30,000-100,000+)",
              "Requires skilled operation",
              "Sample-based (not continuous)",
              "Maintenance intensive"
            ],
            best_for: "Verification of CO2 purity for credit issuance",
            frequency: "Daily samples minimum, hourly for critical periods",
            calibration: "Monthly with certified standards"
          },
          ndir_analyzers: {
            name: "Non-Dispersive Infrared",
            principle: "CO2 absorbs IR at specific wavelengths",
            accuracy: "±1-2% of reading",
            advantages: [
              "Continuous measurement",
              "Moderate cost ($5,000-20,000)",
              "Minimal maintenance",
              "Real-time data"
            ],
            disadvantages: [
              "Cross-sensitivity to other gases",
              "Drift over time",
              "Less accurate than GC"
            ],
            best_for: "Continuous CO2 monitoring with periodic GC verification",
            calibration: "Monthly zero/span checks, quarterly full calibration"
          }
        },
  
        pressure_and_temperature: {
          best_practices: [
            "Use redundant sensors (2-3) for critical parameters",
            "Install at multiple points along flow path",
            "Choose appropriate pressure range (25-50% of max scale for optimal accuracy)",
            "Use explosion-proof enclosures for CO2 environments",
            "Implement automatic drift compensation",
            "Log calibration data automatically"
          ],
          accuracy_targets: {
            pressure: "±0.25% of span minimum",
            temperature: "±0.5°C minimum"
          },
          calibration: "Quarterly minimum, monthly for high-stakes applications"
        },
  
        data_logging: {
          requirements: [
            "Minimum 1-minute sampling frequency for continuous parameters",
            "Automated data validation and flagging",
            "Redundant storage (local + cloud)",
            "Immutable audit trail (blockchain optional but recommended)",
            "Real-time visualization and alerting",
            "Automatic gap detection and notification"
          ],
          data_quality_checks: [
            "Range checks (min/max thresholds)",
            "Rate of change limits",
            "Consistency checks (cross-parameter validation)",
            "Statistical anomaly detection",
            "Communication error detection",
            "Redundant sensor comparison"
          ],
          backup_strategy: [
            "Real-time replication to cloud",
            "Daily local backups",
            "Monthly offline archival",
            "Minimum 10-year retention (permanent for key data)",
            "Geographic redundancy (multiple data centers)"
          ]
        }
      },
  
      quality_control_methods: {
        uncertainty_analysis: {
          purpose: "Quantify and minimize measurement uncertainty",
          method: "ISO GUM (Guide to Expression of Uncertainty in Measurement)",
          components: [
            {
              source: "Instrument accuracy",
              typical_contribution: "30-50% of total uncertainty",
              mitigation: "Use high-accuracy instruments, regular calibration"
            },
            {
              source: "Installation effects",
              typical_contribution: "20-30%",
              mitigation: "Follow manufacturer installation requirements strictly"
            },
            {
              source: "Process variability",
              typical_contribution: "20-40%",
              mitigation: "Statistical averaging, identify and control process disturbances"
            },
            {
              source: "Calibration uncertainty",
              typical_contribution: "5-15%",
              mitigation: "Use accredited calibration labs, certified reference standards"
            }
          ],
          target: "Combined uncertainty <5% for carbon credit calculations",
          reporting: "Document uncertainty analysis in verification reports"
        },
  
        inter_comparison: {
          purpose: "Validate measurement accuracy through comparison",
          methods: [
            {
              type: "Parallel measurement",
              description: "Install two independent meters in series",
              acceptance: "Agreement within ±2% indicates good performance"
            },
            {
              type: "Round-robin testing",
              description: "Test samples analyzed by multiple laboratories",
              acceptance: "Results within ±5% between labs"
            },
            {
              type: "Reference method comparison",
              description: "Compare operational method to gold standard",
              frequency: "Annually minimum",
              example: "NDIR vs Gas Chromatography for CO2"
            }
          ]
        },
  
        data_validation_hierarchy: {
          level_1: {
            name: "Automated real-time validation",
            checks: [
              "Range checks",
              "Rate of change limits",
              "Communication status",
              "Sensor health diagnostics"
            ],
            frequency: "Every data point (1-minute intervals)"
          },
          level_2: {
            name: "Daily quality review",
            checks: [
              "Data completeness",
              "Trend analysis",
              "Anomaly detection",
              "Cross-parameter consistency"
            ],
            responsibility: "Operations staff"
          },
          level_3: {
            name: "Weekly/Monthly QA/QC",
            checks: [
              "Calibration drift analysis",
              "Long-term trend validation",
              "Systematic error detection",
              "Audit trail review"
            ],
            responsibility: "QA manager"
          },
          level_4: {
            name: "Verification audit",
            checks: [
              "Complete data validation",
              "Uncertainty quantification",
              "Regulatory compliance",
              "Methodology adherence"
            ],
            frequency: "Annual",
            responsibility: "Third-party verifier"
          }
        }
      },
  
      advanced_anomaly_detection: {
        statistical_methods: {
          control_charts: {
            types: [
              "X-bar (mean) charts for process average",
              "R (range) charts for process variability",
              "CUSUM (cumulative sum) for detecting small shifts",
              "EWMA (exponentially weighted moving average) for trends"
            ],
            application: "Detect process drift before thresholds breached",
            alarm_rules: [
              "1 point beyond 3-sigma limits",
              "2 of 3 consecutive points beyond 2-sigma",
              "4 of 5 consecutive points beyond 1-sigma",
              "8 consecutive points on one side of centerline"
            ]
          },
          multivariate_analysis: {
            method: "Principal Component Analysis (PCA) or Hotelling T²",
            advantage: "Detect patterns across multiple correlated parameters",
            example: "Simultaneous changes in pressure, flow, and temperature indicating system issue",
            implementation: "Requires baseline period to establish normal operating envelope"
          }
        },
  
        machine_learning: {
          supervised_learning: {
            method: "Train on labeled anomalies",
            algorithms: [
              "Random Forest for classification",
              "XGBoost for imbalanced datasets",
              "Neural networks for complex patterns"
            ],
            challenge: "Requires labeled training data (normal vs anomaly)",
            accuracy: "90-95% possible with good training data"
          },
          unsupervised_learning: {
            method: "Detect deviations from normal patterns without labels",
            algorithms: [
              "Isolation Forest",
              "Local Outlier Factor (LOF)",
              "Autoencoders (neural networks)"
            ],
            advantage: "Works without pre-labeled anomalies",
            accuracy: "75-85% typical, many false positives initially"
          },
          time_series: {
            method: "LSTM (Long Short-Term Memory) neural networks",
            purpose: "Predict next values and detect deviations",
            advantage: "Captures temporal dependencies",
            implementation: "Requires significant historical data (months-years)"
          }
        },
  
        root_cause_analysis: {
          when_anomaly_detected: [
            {
              step: 1,
              action: "Isolate timing and duration",
              tools: "Time-series plots, event logs"
            },
            {
              step: 2,
              action: "Check correlated parameters",
              tools: "Correlation matrix, scatter plots"
            },
            {
              step: 3,
              action: "Review operational events",
              tools: "Operator logs, maintenance records"
            },
            {
              step: 4,
              action: "Inspect equipment",
              tools: "Physical inspection, diagnostics"
            },
            {
              step: 5,
              action: "Test hypothesis",
              tools: "Controlled experiments if possible"
            },
            {
              step: 6,
              action: "Document findings",
              tools: "RCA report template"
            }
          ],
          fishbone_categories: [
            "Measurement (sensor drift, calibration)",
            "Method (calculation error, wrong formula)",
            "Material (CO2 quality, water quality)",
            "Machine (equipment malfunction, wear)",
            "Environment (temperature, pressure ambient)",
            "People (operator error, training gap)"
          ]
        }
      }
    },
  
    // ============================================================================
    // FINANCIAL AND ECONOMIC CONSIDERATIONS
    // ============================================================================
    financial_modeling: {
      project_economics: {
        capital_expenditure: {
          dac_facility: {
            cost_per_tCO2_per_year: "$1,000-3,000 (varies by technology)",
            example: "10,000 tCO2/year facility = $10-30 million capex",
            components: [
              "DAC equipment (40-50% of cost)",
              "Storage infrastructure (15-25%)",
              "Site preparation (10-15%)",
              "Monitoring systems (5-10%)",
              "Contingency (10-15%)"
            ],
            financing: [
              "Equity investment",
              "Project finance debt",
              "Government grants (IRA, DOE programs)",
              "Carbon credit pre-purchases (Frontier, others)",
              "Blended finance structures"
            ]
          },
          monitoring_system: {
            sensors_and_meters: "$50,000-200,000 depending on scale",
            data_logging_system: "$20,000-100,000",
            scada_system: "$50,000-300,000 for large facilities",
            calibration_equipment: "$10,000-50,000",
            backup_systems: "$20,000-100,000",
            total_typical: "$150,000-750,000 for complete MRV system"
          }
        },
  
        operating_expenditure: {
          annual_costs: [
            {
              category: "Energy",
              typical: "$50-150 per tCO2 (electricity for DAC)",
              optimization: "Renewable energy PPAs, demand response programs"
            },
            {
              category: "Maintenance",
              typical: "3-5% of capex annually",
              breakdown: "Routine maintenance, consumables, repairs"
            },
            {
              category: "Labor",
              typical: "2-4 FTE for 10,000 tCO2/year facility ($200-500k/year)",
              roles: "Operations, maintenance, QA/QC, admin"
            },
            {
              category: "Verification",
              typical: "$10,000-50,000 annually",
              factors: "Project size, complexity, verifier rates"
            },
            {
              category: "Registry fees",
              typical: "$5-15 per tCO2 issued",
              registries: "PURO, Isometric, others"
            },
            {
              category: "Insurance",
              typical: "1-2% of capex annually",
              types: "Property, liability, business interruption"
            },
            {
              category: "Monitoring and reporting",
              typical: "$20,000-100,000 annually",
              includes: "Data management, IT, compliance"
            }
          ],
          total_opex: "$100-300 per tCO2 typical for DAC projects"
        },
  
        revenue_model: {
          carbon_credit_sales: {
            price_range: "$300-800 per tCO2 for DAC removal",
            payment_structures: [
              {
                type: "Spot market",
                description: "Sell credits after issuance at market price",
                pros: "Flexibility, potential upside",
                cons: "Price risk, no revenue certainty"
              },
              {
                type: "Forward contracts",
                description: "Sell future credits at fixed price",
                pros: "Revenue certainty, easier financing",
                cons: "Miss potential upside, counterparty risk",
                typical_term: "3-7 years"
              },
              {
                type: "Offtake agreements",
                description: "Long-term purchase commitment",
                pros: "Bankable, enables project finance",
                cons: "Complex negotiations, volume commitments",
                typical_term: "5-15 years",
                buyers: "Microsoft, Google, Stripe, etc."
              }
            ],
            vintage_value: "Credits issued in current/recent years trade at premium (10-20% vs older vintages)"
          },
  
          tax_incentives: {
            us_45q: {
              credit: "$85/tCO2 for geological storage (inflation adjusted)",
              requirements: [
                "Minimum 1,000 tCO2/year for DAC (100,000 for industrial)",
                "12-year credit period",
                "Begin construction by 2033",
                "Secure geological storage required"
              ],
              stacking: "Can sell 45Q credits AND voluntary carbon credits (check specific rules)",
              value_add: "Significantly improves project economics"
            },
            other_incentives: [
              "State-level incentives (vary by location)",
              "Renewable energy credits (if using renewable power)",
              "Property tax exemptions (some jurisdictions)",
              "Accelerated depreciation (bonus depreciation)"
            ]
          }
        },
  
        financial_viability: {
          breakeven_analysis: {
            revenue_required: "Total opex + capex amortization + return on investment",
            typical_breakeven: "$400-600/tCO2 for DAC projects",
            sensitivity: [
              "Energy cost (-/+ $50/tCO2 for 10% change in electricity price)",
              "Capex (-/+ $30/tCO2 for 10% change in construction cost)",
              "Capacity factor (-/+ $100/tCO2 for 10% change in utilization)"
            ]
          },
          npv_modeling: {
            key_inputs: [
              "Capex and opex projections",
              "Carbon credit price assumptions (include escalation)",
              "Production volume ramp-up",
              "Discount rate (8-15% typical)",
              "Project lifetime (15-20 years)",
              "Tax incentives (45Q value)",
              "Terminal value assumptions"
            ],
            sensitivities_to_test: [
              "Carbon price -/+ 30%",
              "Capex -/+ 20%",
              "Opex -/+ 20%",
              "Production ramp slower/faster"
            ],
            target_npv: "Positive NPV at conservative assumptions for bankability"
          },
          irr_targets: {
            equity_investors: "15-25% IRR target",
            project_finance: "10-15% IRR sufficient if stable cash flows",
            corporate_strategic: "May accept lower returns for strategic value"
          }
        },
  
        risk_factors: {
          price_risk: {
            description: "Carbon credit prices may fluctuate",
            mitigation: [
              "Long-term offtake agreements",
              "Diversified buyer base",
              "Floor price contracts",
              "Hedge with derivatives (if available)"
            ]
          },
          volume_risk: {
            description: "Production may be below target",
            causes: "Equipment downtime, feed quality, operational issues",
            mitigation: [
              "Conservative production estimates",
              "Equipment redundancy",
              "Strong O&M program",
              "Flexible offtake agreements (volume bands)"
            ]
          },
          regulatory_risk: {
            description: "Rules may change, affecting credits or incentives",
            mitigation: [
              "Diversify across registries",
              "Monitor regulatory developments",
              "Flexible project design",
              "Political risk insurance (international projects)"
            ]
          },
          technology_risk: {
            description: "Technology may underperform or fail",
            mitigation: [
              "Proven technology selection",
              "Performance guarantees from vendors",
              "Insurance coverage",
              "Technical due diligence"
            ]
          }
        }
      },
  
      market_intelligence: {
        price_forecasts: {
          short_term: "2024-2026: $300-500/tCO2 for quality removal (relatively stable)",
          medium_term: "2027-2030: $400-800/tCO2 (growing corporate demand)",
          long_term: "2030+: $500-1000+/tCO2 (regulatory mandates, supply constraints)",
          drivers: [
            "Corporate net-zero commitments (2000+ companies)",
            "SBTi requirement for high-quality removal",
            "EU CRCF and other regulatory developments",
            "Supply scarcity (limited DAC capacity)",
            "Quality premiums widening"
          ],
          risks_to_forecast: [
            "Technology breakthrough reducing DAC costs",
            "Oversupply if many projects come online",
            "Regulatory changes",
            "Economic recession reducing corporate demand"
          ]
        },
  
        competitive_landscape: {
          major_dac_developers: [
            "Climeworks (Switzerland) - Largest operational capacity",
            "Carbon Engineering (Canada/US) - Focus on low-cost DAC",
            "Global Thermostat (US) - Modular systems",
            "Heirloom (US) - Enhanced mineralization",
            "Mission Zero (UK) - Novel capture chemistry"
          ],
          differentiators: [
            "Technology efficiency (energy per tCO2)",
            "Capex/opex competitiveness",
            "Storage permanence (geological vs mineralization)",
            "Geographic advantages (cheap renewable energy, storage access)",
            "Offtake agreements (de-risked revenue)"
          ]
        },
  
        strategic_partnerships: {
          buyer_coalitions: [
            {
              name: "Frontier",
              members: "Stripe, Alphabet, Shopify, Meta, McKinsey",
              commitment: "$1 billion AMC for carbon removal",
              focus: "Emerging technologies, long-term contracts"
            },
            {
              name: "NextGen CDR Facility",
              description: "World Bank initiative",
              focus: "Scaling CDR in developing countries"
            }
          ],
          technology_providers: [
            "Equipment vendors (capture, storage)",
            "Engineering firms (design, construction)",
            "Monitoring technology companies",
            "Software providers (MRV platforms like MinRV)"
          ]
        }
      }
    },
  
    // ============================================================================
    // EXPERT DECISION FRAMEWORKS
    // ============================================================================
    expert_frameworks: {
      project_feasibility_assessment: {
        go_no_go_criteria: [
          {
            criterion: "Economic viability",
            threshold: "NPV > 0 at conservative carbon price ($300/tCO2)",
            weight: "30%",
            assessment: "Financial modeling, sensitivity analysis"
          },
          {
            criterion: "Technology readiness",
            threshold: "TRL 7+ (demonstrated at scale)",
            weight: "25%",
            assessment: "Technology assessment, reference projects"
          },
          {
            criterion: "Storage permanence",
            threshold: ">1000 years for quality credit pricing",
            weight: "20%",
            assessment: "Geological characterization, mineralization rate"
          },
          {
            criterion: "Regulatory pathway",
            threshold: "Clear path to permits and approvals",
            weight: "15%",
            assessment: "Regulatory review, stakeholder analysis"
          },
          {
            criterion: "Buyer interest",
            threshold: "LOI or contract for >30% of volume",
            weight: "10%",
            assessment: "Market sounding, buyer discussions"
          }
        ],
        decision_matrix: {
          score_high: "All criteria met, proceed with full development",
          score_medium: "Some gaps, proceed with risk mitigation plan",
          score_low: "Significant concerns, do not proceed or major redesign"
        }
      },
  
      methodology_selection: {
        decision_tree: [
          {
            question: "What is your CO2 source?",
            options: {
              atmospheric_air: {
                next: "What is your storage method?",
                options: {
                  geological_formation: {
                    recommendation: "PURO C03000000",
                    rationale: "Designed specifically for DAC + geological storage",
                    buffer: "10%",
                    permanence: "1000+ years"
                  },
                  in_situ_mineralization: {
                    recommendation: "Isometric ISO000000",
                    rationale: "Optimized for mineralization, lower buffer",
                    buffer: "5%",
                    permanence: "10,000+ years"
                  }
                }
              },
              biogenic: {
                recommendation: "Isometric ISO000000 (Biogenic pathway)",
                requirements: [
                  "Sustainability certification",
                  "Counterfactual analysis",
                  "Land use assessment",
                  "Additional emissions (CO2e_Replacement)"
                ],
                considerations: "More documentation, but eligible for removal market"
              }
            }
          }
        ],
        comparison_factors: [
          {
            factor: "Buffer pool",
            PURO: "10% (higher due to geological leakage risk)",
            Isometric: "5% (lower due to permanent mineralization)",
            impact: "5% difference in net credits issued"
          },
          {
            factor: "Permanence claim",
            PURO: "1000+ years (geological storage)",
            Isometric: "10,000+ years (mineralization)",
            impact: "Isometric may command higher price premium"
          },
          {
            factor: "Monitoring requirements",
            PURO: "Continuous + quarterly leakage monitoring",
            Isometric: "Continuous + quarterly mineralization verification",
            impact: "Similar effort, different focus"
          },
          {
            factor: "Buyer preference",
            PURO: "Well-established, broadly accepted",
            Isometric: "Growing preference for ultra-permanent storage",
            impact: "Test market demand for both"
          }
        ]
      },
  
      operational_optimization: {
        efficiency_improvement: {
          energy_optimization: [
            {
              measure: "Renewable energy procurement",
              impact: "Reduce E_capture by 50-80%",
              cost: "Varies by location, may increase opex initially",
              benefit: "Higher credit price, better ESG profile"
            },
            {
              measure: "Heat integration",
              impact: "Reduce energy consumption by 10-20%",
              cost: "Capex for heat exchangers",
              benefit: "Lower opex, faster payback (1-3 years)"
            },
            {
              measure: "Process optimization",
              impact: "Increase capture efficiency by 5-10%",
              cost: "Control system upgrades, engineering",
              benefit: "More CO2 captured per unit energy"
            }
          ],
          quality_improvements: [
            {
              measure: "Upgrade monitoring system",
              impact: "Reduce data gaps from 10% to <5%",
              cost: "$50,000-200,000",
              benefit: "Higher DQA score, easier verification, avoid credit rejection"
            },
            {
              measure: "Automated anomaly detection",
              impact: "Detect issues 50% faster",
              cost: "$20,000-100,000 (software + integration)",
              benefit: "Prevent critical anomalies, reduce downtime"
            },
            {
              measure: "Redundant sensors",
              impact: "Improve measurement confidence",
              cost: "$10,000-50,000 per parameter",
              benefit: "Lower verification risk, support higher credit prices"
            }
          ],
          production_optimization: [
            {
              measure: "Predictive maintenance",
              impact: "Reduce unplanned downtime by 30-50%",
              cost: "$30,000-150,000 (sensors + software)",
              benefit: "Higher production volume, more credits"
            },
            {
              measure: "Automated control",
              impact: "Maintain optimal operating point",
              cost: "$50,000-300,000 (advanced control system)",
              benefit: "5-15% efficiency improvement"
            }
          ]
        },
  
        troubleshooting_methodology: {
          systematic_approach: [
            "1. Define the problem precisely (symptom, timing, impact)",
            "2. Gather data (measurements, logs, observations)",
            "3. Develop hypotheses (possible causes)",
            "4. Test hypotheses systematically",
            "5. Identify root cause (5 Whys technique)",
            "6. Implement corrective action",
            "7. Verify effectiveness",
            "8. Document and prevent recurrence"
          ],
          common_pitfalls: [
            "Jumping to conclusions without data",
            "Treating symptoms instead of root cause",
            "Incomplete testing of hypotheses",
            "Poor documentation",
            "Failure to implement preventive measures"
          ]
        }
      },
  
      verification_preparation: {
        timeline: {
          "6_months_before": [
            "Select and engage verifier",
            "Review methodology requirements",
            "Identify documentation gaps",
            "Begin gap-filling activities"
          ],
          "3_months_before": [
            "Complete data quality review",
            "Resolve all critical anomalies",
            "Compile supporting documentation",
            "Pre-verification audit (internal or consultant)"
          ],
          "1_month_before": [
            "Finalize monitoring report",
            "Prepare verification evidence package",
            "Schedule verifier site visit (if required)",
            "Brief internal team on verification process"
          ],
          "during_verification": [
            "Respond promptly to verifier requests",
            "Facilitate site access if needed",
            "Provide clarifications as needed",
            "Track all communications"
          ],
          "after_verification": [
            "Address any non-conformities",
            "Submit to registry with verification report",
            "Track registry review process",
            "Prepare for credit issuance"
          ]
        },
  
        verifier_selection: {
          evaluation_criteria: [
            {
              criterion: "Accreditation",
              requirement: "ISO 14065 mandatory",
              check: "Verify with accreditation body (e.g., ANSI-ASQ)"
            },
            {
              criterion: "Methodology experience",
              requirement: "Prior PURO/Isometric verifications",
              check: "Request reference projects, talk to references"
            },
            {
              criterion: "Technical competence",
              requirement: "Team expertise in DAC, MRV, geology",
              check: "Review team CVs, interview lead verifier"
            },
            {
              criterion: "Independence",
              requirement: "No conflicts of interest",
              check: "Formal independence declaration"
            },
            {
              criterion: "Responsiveness",
              requirement: "Clear communication, reasonable timelines",
              check: "Check references, initial interactions"
            },
            {
              criterion: "Cost",
              requirement: "Competitive but not cheapest",
              check: "3-5 quotes, beware lowest bidder (may lack expertise)"
            }
          ]
        }
      }
    }
  };
  
  // Export helper function
  export const getMRVExpertAdvice = (topic: string): any => {
    const kb = MRV_EXPERT_KNOWLEDGE;
    
    // Search through the knowledge base for relevant information
    const topicLower = topic.toLowerCase();
    
    if (topicLower.includes('price') || topicLower.includes('market')) {
      return kb.carbon_markets.pricing_dynamics;
    }
    
    if (topicLower.includes('verif') || topicLower.includes('audit')) {
      return kb.expert_frameworks.verification_preparation;
    }
    
    if (topicLower.includes('regulation') || topicLower.includes('compliance')) {
      return kb.regulatory_framework;
    }
    
    if (topicLower.includes('monitor') || topicLower.includes('sensor')) {
      return kb.advanced_mrv.monitoring_technologies;
    }
    
    if (topicLower.includes('financial') || topicLower.includes('economic')) {
      return kb.financial_modeling;
    }
    
    return null;
  };