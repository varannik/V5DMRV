import React from "react";

const styles = {
  container: {},
  section: {
    background: 'linear-gradient(145deg, #ffffff 0%, #fff8f0 100%)',
    borderRadius: '20px',
    padding: '32px',
    boxShadow: '0 8px 32px rgba(255, 122, 26, 0.12)',
    border: '1px solid rgba(255, 122, 26, 0.15)',
    marginTop: '24px',
    animation: 'fadeIn 0.8s ease-out',
  },
    header: {
      marginBottom: '32px',
      paddingBottom: '20px',
      borderBottom: '3px solid rgba(255, 122, 26, 0.2)',
      background: 'linear-gradient(135deg, #ff914d 0%, #ff7425 100%)',
      margin: '-32px -32px 32px -32px',
      padding: '24px 32px',
      borderRadius: '20px 20px 0 0',
    },
    title: {
      fontSize: '24px',
      fontWeight: '800',
      margin: '0',
      color: '#000000',
      letterSpacing: '-0.5px',
    },
    grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
    gap: '20px',
    marginBottom: '28px',
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '20px',
  },
  card: {
    background: 'linear-gradient(145deg, #ffffff 0%, #fafafa 100%)',
    borderRadius: '18px',
    border: '1px solid rgba(255, 122, 26, 0.12)',
    padding: '24px',
    transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
    position: 'relative' as const,
    overflow: 'hidden',
    animation: 'slideIn 0.6s ease-out',
    display: 'flex',
    flexDirection: 'column' as const,
    minHeight: '160px',
  },
  cardHeader: {
    marginBottom: '16px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '12px',
    flexWrap: 'wrap' as const,
  },
  cardTitle: {
    fontSize: '13px',
    fontWeight: '700',
    color: '#6b7280',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.6px',
    lineHeight: '1.4',
    flex: 1,
    minWidth: '0',
  },
  cardValue: {
    fontSize: '32px',
    fontWeight: '800',
    color: '#1f2937',
    margin: 'auto 0',
    lineHeight: 1.2,
    letterSpacing: '-0.5px',
  },
  status: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '8px 14px',
    borderRadius: '24px',
    fontSize: '11px',
    fontWeight: '800',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.8px',
    whiteSpace: 'nowrap' as const,
    boxShadow: '0 3px 10px rgba(0, 0, 0, 0.12)',
    flexShrink: 0,
  },
  statusSuccess: {
    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    color: 'white',
    boxShadow: '0 4px 12px rgba(16, 185, 129, 0.35)',
  },
  statusWarning: {
    background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    color: 'white',
    boxShadow: '0 4px 12px rgba(245, 158, 11, 0.35)',
  },
  statusError: {
    background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
    color: 'white',
    boxShadow: '0 4px 12px rgba(239, 68, 68, 0.35)',
  },
  statusInfo: {
    background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
    color: 'white',
    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.35)',
  },
  sectionHeader: {
    fontSize: '22px',
    fontWeight: '700',
    color: '#1f2937',
    margin: '32px 0 24px 0',
    paddingBottom: '12px',
    borderBottom: '2px solid rgba(255, 122, 26, 0.15)',
  },
  emptyState: {
    textAlign: 'center' as const,
    padding: '40px 20px',
    color: '#9ca3af',
    fontSize: '15px',
    fontWeight: '500',
  },
};

const keyframes = `
  @keyframes fadeIn {
    from {
      opacity: 0;
      transform: translateY(30px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  
  @keyframes slideIn {
    from {
      opacity: 0;
      transform: scale(0.95) translateY(20px);
    }
    to {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
  }
`;

export interface ParameterCard {
  title: string;
  value: string;
  subtitle?: string;
  status: "success" | "warning" | "error" | "info";
  statusText: string;
  description?: string;
}

export interface StatsCard {
  title: string;
  value: string;
  subtitle?: string;
  status: "success" | "warning" | "error" | "info";
  statusText: string;
  trend?: string;
}

interface ValidationError {
  severity: string;
  parameter: string;
  message: string;
  value?: string;
}

interface ValidationSummary {
  errors: ValidationError[];
  warnings: ValidationError[];
  summary?: {
    validRows?: number;
    invalidRows?: number;
    warningCount?: number;
    totalRows?: number;
  };
  scope?: any;
  validatedData?: any;
  inputData?: any;
}

interface CriticalParametersProps {
  data?: ValidationSummary;
  scope?: any;
}

// ✅ Helper function for case-insensitive parameter lookup
const findParameterValue = (obj: any, key: string): any => {
  if (!obj) return undefined;
  
  // Try exact match first
  if (obj[key] !== undefined && obj[key] !== null) {
    return obj[key];
  }
  
  // Try case-insensitive match
  const lowerKey = key.toLowerCase();
  for (const [objKey, value] of Object.entries(obj)) {
    if (objKey.toLowerCase() === lowerKey) {
      return value;
    }
  }
  
  // Try without underscores
  const noUnderscoreKey = key.replace(/_/g, '');
  for (const [objKey, value] of Object.entries(obj)) {
    const objKeyNoUnderscore = (objKey as string).replace(/_/g, '');
    if (objKeyNoUnderscore.toLowerCase() === noUnderscoreKey.toLowerCase()) {
      return value;
    }
  }
  
  return undefined;
};

const CriticalParameters: React.FC<CriticalParametersProps> = ({ data, scope }) => {
  const [hoveredCard, setHoveredCard] = React.useState<string | null>(null);

  // Debug: Log what data we're receiving
  React.useEffect(() => {
    console.log('🔍 CriticalParameters - Received data:', data);
    console.log('🔍 CriticalParameters - Received scope:', scope);
    console.log('🔍 CriticalParameters - data.scope:', data?.scope);
    
    if (scope) {
      console.log('🔍 CriticalParameters - Scope keys:', Object.keys(scope));
      console.log('🔍 CriticalParameters - Scope values:', scope);
    }
    if (data?.scope) {
      console.log('🔍 CriticalParameters - data.scope keys:', Object.keys(data.scope));
      console.log('🔍 CriticalParameters - data.scope values:', data.scope);
    }
  }, [data, scope]);

  // Critical parameters for carbon capture calculations - only show these
  const criticalParameterKeys = [
    'm_fluid',           // Mass flow rate - critical for CO2 capture calculations
    'F_CO2_mass_frac',   // CO2 mass fraction - essential for capture efficiency
    'E_reversal',        // Leakage emissions - required for net capture calculation
    'E_transport',       // Transport emissions - needed for total emissions
    'E_capture',         // Capture process emissions - critical for net calculation
    'F_eligible_source', // Source eligibility - determines if CO2 is eligible for credits
    'T_capture',         // Capture temperature - affects efficiency calculations
    'P_capture',         // Capture pressure - influences capture performance
    'CO2_purity',        // CO2 purity - affects credit eligibility
    'capture_efficiency' // Capture efficiency - core calculation parameter
  ];

  // Generate parameter cards dynamically
  const generateParameterCards = (): ParameterCard[] => {
    const cards: ParameterCard[] = [];

    const allIssues = [...(data?.errors || []), ...(data?.warnings || [])];

    criticalParameterKeys.forEach((paramKey) => {
      // Find if this parameter has any issues
      const paramIssues = allIssues.filter((issue) => issue.parameter === paramKey);
      const hasError = paramIssues.some((issue) => issue.severity.toUpperCase() === 'ERROR');
      const hasWarning = paramIssues.some((issue) => issue.severity.toUpperCase() === 'WARNING');

      // ✅ ENHANCED: Get the actual value with smart case-insensitive matching
      let actualValue: any = undefined;

      // Priority 1: Check passed scope prop with smart matching
      actualValue = findParameterValue(scope, paramKey);

      // Priority 2: Check data.scope with smart matching
      if (actualValue === undefined) {
        actualValue = findParameterValue(data?.scope, paramKey);
      }

      // Priority 3: Check other nested locations with smart matching
      if (actualValue === undefined && data) {
        actualValue = findParameterValue((data as any).validatedData, paramKey) || 
                     findParameterValue((data as any).inputData, paramKey) ||
                     findParameterValue((data as any).parameters, paramKey);
      }

      // Priority 4: Try to extract from validation issues
      if (actualValue === undefined || actualValue === null) {
        const issueWithValue = paramIssues.find((issue) => 
          issue.value !== undefined && 
          issue.value !== null && 
          issue.value !== '' &&
          issue.value !== '-'
        );
        
        if (issueWithValue?.value) {
          const val = issueWithValue.value;
          // Parse the value if it's a string
          if (!isNaN(Number(val)) && val !== '') {
            actualValue = Number(val);
          } else if (val.toLowerCase() === 'true') {
            actualValue = true;
          } else if (val.toLowerCase() === 'false') {
            actualValue = false;
          } else {
            actualValue = val;
          }
        }
      }

      // No demo/sample values — show actual data only (Isometric dMRV compliance)
      // If no real data is available, actualValue stays null and shows "No Data"
      
      // Determine status
      let status: "success" | "warning" | "error" | "info" = "info";
      let statusText = "No Data";

      if (hasError) {
        status = "error";
        statusText = "Needs Verification";
      } else if (hasWarning) {
        status = "warning";
        statusText = "Review Needed";
      } else if (actualValue !== undefined && actualValue !== null) {
        status = "success";
        statusText = "Within Range";
      }

      // Format the display value
      let displayValue = "";
      if (actualValue !== undefined && actualValue !== null) {
        if (typeof actualValue === 'boolean') {
          displayValue = actualValue ? "TRUE" : "FALSE";
        } else if (typeof actualValue === 'number') {
          displayValue = formatNumber(actualValue, paramKey);
        } else {
          displayValue = String(actualValue);
        }
      }

      // Get parameter title
      const title = getParameterTitle(paramKey);

      cards.push({
        title,
        value: displayValue,
        status,
        statusText,
      });
    });

    return cards;
  };

  // Generate stats cards dynamically
  const generateStatsCards = (): StatsCard[] => {
    const stats: StatsCard[] = [];

    if (!data) return stats;

    const summary = data.summary || {};
    const totalRows = summary.totalRows || (summary.validRows || 0) + (summary.invalidRows || 0);
    const validRows = summary.validRows || 0;

    // Data Completeness
    const completeness = totalRows > 0 ? ((validRows / totalRows) * 100).toFixed(1) : "0.0";
    stats.push({
      title: "Data Completeness",
      value: `${completeness}%`,
      status: parseFloat(completeness) >= 95 ? "success" : parseFloat(completeness) >= 80 ? "warning" : "error",
      statusText: parseFloat(completeness) >= 95 ? "Excellent" : parseFloat(completeness) >= 80 ? "Good" : "Poor",
    });

    // Missing/Invalid Values
    const invalidCount = summary.invalidRows || 0;
    stats.push({
      title: "Invalid Rows",
      value: String(invalidCount),
      status: invalidCount === 0 ? "success" : invalidCount < 5 ? "warning" : "error",
      statusText: invalidCount === 0 ? "Clear" : "Review",
    });

    // Warning Count
    const warningCount = summary.warningCount || 0;
    stats.push({
      title: "Total Warnings",
      value: String(warningCount),
      status: warningCount === 0 ? "success" : warningCount < 10 ? "warning" : "error",
      statusText: warningCount === 0 ? "Clear" : "Review",
    });

    // Error Count
    const errorCount = data.errors?.length || 0;
    stats.push({
      title: "Total Errors",
      value: String(errorCount),
      status: errorCount === 0 ? "success" : "error",
      statusText: errorCount === 0 ? "Clear" : "Fix Required",
    });

    return stats;
  };

  const parameters = generateParameterCards();
  const stats = generateStatsCards();

  const getStatusStyle = (status: string) => {
    switch (status) {
      case "success":
        return styles.statusSuccess;
      case "warning":
        return styles.statusWarning;
      case "error":
        return styles.statusError;
      case "info":
        return styles.statusInfo;
      default:
        return {};
    }
  };

  // Don't render if no data at all
  if (!data && !scope) {
    return null;
  }

  return (
    <>
      <style>{keyframes}</style>
      <div style={styles.container}>
        <div style={styles.section}>
          <div style={styles.header}>
            <h1 style={styles.title}>Critical Parameters Overview</h1>
          </div>

          {parameters.length > 0 ? (
            <div style={styles.grid}>
              {parameters.map((param, index) => {
                const cardKey = `param-${index}`;
                return (
                  <div
                    key={index}
                    style={{
                      ...styles.card,
                      ...(hoveredCard === cardKey ? {
                        transform: 'translateY(-8px) scale(1.03)',
                        boxShadow: '0 16px 40px rgba(255, 122, 26, 0.2)',
                        border: '1px solid rgba(255, 122, 26, 0.25)',
                      } : {}),
                      animationDelay: `${index * 0.08}s`,
                    }}
                    onMouseEnter={() => setHoveredCard(cardKey)}
                    onMouseLeave={() => setHoveredCard(null)}
                  >
                    <div style={styles.cardHeader}>
                      <h3 style={styles.cardTitle}>{param.title}</h3>
                      <div
                        style={{
                          ...styles.status,
                          ...getStatusStyle(param.status),
                        }}
                      >
                        {param.statusText}
                      </div>
                    </div>

                    <div style={styles.cardValue}>{param.value}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={styles.emptyState}>No critical parameters data available</div>
          )}
        </div>

        <div style={styles.section}>
          <h2 style={styles.sectionHeader}>Quality Metrics</h2>

          {stats.length > 0 ? (
            <div style={styles.statsGrid}>
              {stats.map((stat, index) => {
                const cardKey = `stat-${index}`;
                return (
                  <div
                    key={index}
                    style={{
                      ...styles.card,
                      ...(hoveredCard === cardKey ? {
                        transform: 'translateY(-8px) scale(1.03)',
                        boxShadow: '0 16px 40px rgba(255, 122, 26, 0.2)',
                        border: '1px solid rgba(255, 122, 26, 0.25)',
                      } : {}),
                      animationDelay: `${index * 0.08}s`,
                    }}
                    onMouseEnter={() => setHoveredCard(cardKey)}
                    onMouseLeave={() => setHoveredCard(null)}
                  >
                    <div style={styles.cardHeader}>
                      <h3 style={styles.cardTitle}>{stat.title}</h3>
                      <div
                        style={{
                          ...styles.status,
                          ...getStatusStyle(stat.status),
                        }}
                      >
                        {stat.statusText}
                      </div>
                    </div>

                    <div style={styles.cardValue}>{stat.value}</div>

                    {stat.subtitle && (
                      <div style={{
                        fontSize: '13px',
                        color: '#9ca3af',
                        marginTop: '8px',
                        fontWeight: '500',
                      }}>
                        {stat.subtitle}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={styles.emptyState}>No quality metrics available</div>
          )}
        </div>
      </div>
    </>
  );
};

// Helper function to format numbers based on parameter type
function formatNumber(value: number, paramKey: string): string {
  if (paramKey === 'm_fluid') {
    return `${value.toLocaleString()} kg/hr`;
  } else if (paramKey === 'F_CO2_mass_frac') {
    return `${value.toFixed(3)}`;
  } else if (paramKey.startsWith('E_')) {
    return `${value.toFixed(2)} tCO2e`;
  } else if (paramKey === 'T_capture') {
    return `${value.toFixed(1)}°C`;
  } else if (paramKey === 'P_capture') {
    return `${value.toFixed(1)} bar`;
  } else if (paramKey === 'CO2_purity') {
    return `${value.toFixed(1)}%`;
  } else if (paramKey === 'capture_efficiency') {
    return `${value.toFixed(1)}%`;
  }
  return value.toString();
}

// Helper function to get readable parameter titles
// function getParameterTitle(paramKey: string): string {
//   const titles: { [key: string]: string } = {
//     'm_fluid': 'M_FLUID - Mass Flow Rate',
//     'F_CO2_mass_frac': 'F_CO2_MASS_FRAC - CO₂ Fraction',
//     'E_reversal': 'E_REVERSAL - Leakage',
//     'E_transport': 'E_TRANSPORT - Transport',
//     'E_capture': 'E_CAPTURE - Capture Emissions',
//     'F_eligible_source': 'F_ELIGIBLE_SOURCE - Source Valid',
//   };
//   return titles[paramKey] || paramKey.toUpperCase();
// }

// Helper function to get readable parameter titles
function getParameterTitle(paramKey: string): string {
  const titles: { [key: string]: string } = {
    'm_fluid': 'M_FLUID - Mass Flow Rate',
    'F_CO2_mass_frac': 'F_CO2_MASS_FRAC - CO₂ Fraction',
    'E_reversal': 'E_REVERSAL - Leakage Emissions',
    'E_transport': 'E_TRANSPORT - Transport Emissions',
    'E_capture': 'E_CAPTURE - Capture Process Emissions',
    'F_eligible_source': 'F_ELIGIBLE_SOURCE - Source Eligibility',
    'T_capture': 'T_CAPTURE - Capture Temperature',
    'P_capture': 'P_CAPTURE - Capture Pressure',
    'CO2_purity': 'CO2_PURITY - CO₂ Purity Level',
    'capture_efficiency': 'CAPTURE_EFFICIENCY - Capture Efficiency'
  };
  
  // If not in predefined titles, format the key nicely
  if (titles[paramKey]) {
    return titles[paramKey];
  }
  
  // Convert snake_case to Title Case
  return paramKey
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export default CriticalParameters;