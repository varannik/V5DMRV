import React from "react";
import { IoWarning } from "react-icons/io5";
import { MdError } from "react-icons/md";

const styles = {
  container: {
    marginTop: '24px',
    background: 'linear-gradient(145deg, #ffffff 0%, #fff8f0 100%)',
    borderRadius: '20px',
    padding: '32px',
    boxShadow: '0 8px 32px rgba(255, 122, 26, 0.12)',
    border: '1px solid rgba(255, 122, 26, 0.15)',
    animation: 'fadeIn 0.9s ease-out',
  },
  title: {
    fontSize: '26px',
    fontWeight: '800',
    margin: '0 0 28px 0',
    background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 50%, #ffa552 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    letterSpacing: '-0.5px',
  },
  actionsList: {
    margin: '0',
    padding: '0',
    listStyle: 'none',
  },
  actionItemError: {
    position: 'relative' as const,
    padding: '18px 20px 18px 28px',
    color: '#1f2937',
    borderRadius: '14px',
    background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(239, 68, 68, 0.12) 100%)',
    lineHeight: 1.6,
    marginBottom: '14px',
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    border: '1px solid rgba(239, 68, 68, 0.25)',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    animation: 'slideIn 0.6s ease-out',
    cursor: 'default',
    boxShadow: '0 2px 8px rgba(239, 68, 68, 0.15)',
  },
  actionItemWarning: {
    position: 'relative' as const,
    padding: '18px 20px 18px 28px',
    color: '#1f2937',
    borderRadius: '14px',
    background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.08) 0%, rgba(251, 191, 36, 0.12) 100%)',
    lineHeight: 1.6,
    marginBottom: '14px',
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    border: '1px solid rgba(251, 191, 36, 0.25)',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    animation: 'slideIn 0.6s ease-out',
    cursor: 'default',
    boxShadow: '0 2px 8px rgba(251, 191, 36, 0.15)',
  },
  actionItemBeforeError: {
    content: '""',
    position: 'absolute' as const,
    left: '0',
    top: '50%',
    transform: 'translateY(-50%)',
    width: '5px',
    height: 'calc(100% - 20px)',
    background: 'linear-gradient(180deg, #ef4444 0%, #dc2626 100%)',
    borderRadius: '0 4px 4px 0',
    boxShadow: '0 0 10px rgba(239, 68, 68, 0.5)',
  },
  actionItemBeforeWarning: {
    content: '""',
    position: 'absolute' as const,
    left: '0',
    top: '50%',
    transform: 'translateY(-50%)',
    width: '5px',
    height: 'calc(100% - 20px)',
    background: 'linear-gradient(180deg, #fbbf24 0%, #f59e0b 100%)',
    borderRadius: '0 4px 4px 0',
    boxShadow: '0 0 10px rgba(251, 191, 36, 0.5)',
  },
  errorIcon: {
    fontSize: '24px',
    color: '#ef4444',
    flexShrink: 0,
    filter: 'drop-shadow(0 2px 4px rgba(239, 68, 68, 0.3))',
  },
  warningIcon: {
    fontSize: '24px',
    color: '#f59e0b',
    flexShrink: 0,
    filter: 'drop-shadow(0 2px 4px rgba(245, 158, 11, 0.3))',
  },
  actionText: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#1f2937',
    lineHeight: '1.6',
  },
  emptyState: {
    textAlign: 'center' as const,
    padding: '40px 20px',
    color: '#9ca3af',
    fontSize: '15px',
    fontWeight: '500',
  },
  severityBadge: {
    padding: '4px 10px',
    borderRadius: '12px',
    fontSize: '11px',
    fontWeight: '700',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    marginLeft: 'auto',
    flexShrink: 0,
  },
  errorBadge: {
    backgroundColor: '#ef4444',
    color: '#ffffff',
    boxShadow: '0 2px 6px rgba(239, 68, 68, 0.3)',
  },
  warningBadge: {
    backgroundColor: '#fbbf24',
    color: '#ffffff',
    boxShadow: '0 2px 6px rgba(251, 191, 36, 0.3)',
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
      transform: translateX(-25px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }
`;

interface ActionItem {
  id: string;
  text: string;
  severity: 'ERROR' | 'WARNING';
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
}

interface NextActionsProps {
  data?: ValidationSummary;
}

const ActionRequired: React.FC<NextActionsProps> = ({ data }) => {
  const [hoveredItem, setHoveredItem] = React.useState<string | null>(null);

  // Generate action items from validation data
  const generateActionItems = (): ActionItem[] => {
    const actions: ActionItem[] = [];
    
    if (!data) return actions;

    const errors = data.errors || [];
    const warnings = data.warnings || [];

    // Count errors by type
    const errorCount = errors.length;
    // const warningCount = warnings.length;

    // Add action for errors
    if (errorCount > 0) {
      actions.push({
        id: 'fix-errors',
        text: `Fix ${errorCount} invalid row${errorCount > 1 ? 's' : ''} before proceeding to calculation`,
        severity: 'ERROR',
      });
    }

    // Group warnings by parameter
    const warningsByParameter: { [key: string]: ValidationError[] } = {};
    warnings.forEach((warning) => {
      const param = warning.parameter;
      if (!warningsByParameter[param]) {
        warningsByParameter[param] = [];
      }
      warningsByParameter[param].push(warning);
    });

    // Add actions for warnings
    Object.entries(warningsByParameter).forEach(([parameter, paramWarnings]) => {
      const count = paramWarnings.length;
      const firstWarning = paramWarnings[0];
      
      actions.push({
        id: `warning-${parameter}`,
        text: `Review ${count} warning${count > 1 ? 's' : ''} for ${parameter}: ${firstWarning.message}`,
        severity: 'WARNING',
      });
    });

    return actions;
  };

  const actionItems = generateActionItems();

  // Don't render if no actions
  if (actionItems.length === 0) {
    return null;
  }

  const getItemStyle = (severity: 'ERROR' | 'WARNING', isHovered: boolean) => {
    const baseStyle = severity === 'ERROR' ? styles.actionItemError : styles.actionItemWarning;
    
    if (isHovered) {
      return {
        ...baseStyle,
        transform: 'translateX(10px) scale(1.01)',
        boxShadow: severity === 'ERROR' 
          ? '0 6px 20px rgba(239, 68, 68, 0.25)'
          : '0 6px 20px rgba(251, 191, 36, 0.25)',
        background: severity === 'ERROR'
          ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.12) 0%, rgba(239, 68, 68, 0.16) 100%)'
          : 'linear-gradient(135deg, rgba(251, 191, 36, 0.12) 0%, rgba(251, 191, 36, 0.16) 100%)',
        border: severity === 'ERROR'
          ? '1px solid rgba(239, 68, 68, 0.35)'
          : '1px solid rgba(251, 191, 36, 0.35)',
      };
    }
    
    return baseStyle;
  };

  return (
    <>
      <style>{keyframes}</style>
      <div style={styles.container}>
        <h1 style={styles.title}>Next Actions Required</h1>

        {actionItems.length > 0 ? (
          <ul style={styles.actionsList}>
            {actionItems.map((item, index) => (
              <li
                key={item.id}
                style={{
                  ...getItemStyle(item.severity, hoveredItem === item.id),
                  animationDelay: `${index * 0.1}s`,
                }}
                onMouseEnter={() => setHoveredItem(item.id)}
                onMouseLeave={() => setHoveredItem(null)}
              >
                <div style={item.severity === 'ERROR' ? styles.actionItemBeforeError : styles.actionItemBeforeWarning} />
                
                {item.severity === 'ERROR' ? (
                  <MdError style={styles.errorIcon} />
                ) : (
                  <IoWarning style={styles.warningIcon} />
                )}
                
                <span style={styles.actionText}>{item.text}</span>
                
                <span style={{
                  ...styles.severityBadge,
                  ...(item.severity === 'ERROR' ? styles.errorBadge : styles.warningBadge)
                }}>
                  {item.severity}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div style={styles.emptyState}>
            ✓ No actions required - all validations passed
          </div>
        )}
      </div>
    </>
  );
};

export default ActionRequired;