"use client";
 
import React from "react";
import { Typography, Tag } from "antd";
import { AiFillCloseCircle, AiFillWarning } from "react-icons/ai";
import { InfoCircleOutlined } from "@ant-design/icons";
 
const { Title, Text } = Typography;

interface ErrorItem {
  parameter?: string; // Optional now (cross-param errors don't have single parameter)
  column?: string;
  value?: string | number;
  message: string;
  severity: "error" | "warning" | "info";
  
  // ✅ NEW: Cross-parameter validation fields
  type?: string; // e.g., "cross_parameter_validation"
  rule_name?: string; // e.g., "net_removal_must_be_positive"
  rule?: string; // e.g., "CORCs_net_removal >= 0"
  applies_to?: string[]; // e.g., ["CORCs_net_removal"]
  values?: Record<string, number>; // e.g., { CORCs_net_removal: -10 }
  methodology_reference?: string;
  description?: string;
}
 
interface Props {
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
  };
  errors: ErrorItem[];
}

// ✅ Helper to check if error is a cross-parameter validation error
const isCrossParameterError = (error: ErrorItem): boolean => {
  return error.type === 'cross_parameter_validation' || !!error.rule_name || !!error.applies_to;
};
 
const CsvErrorReport: React.FC<Props> = ({ summary, errors }) => {
  // ✅ Separate errors by type
  const standardErrors = errors.filter(e => e.severity === 'error' && !isCrossParameterError(e));
  const crossParamErrors = errors.filter(e => e.severity === 'error' && isCrossParameterError(e));
  const warnings = errors.filter(e => e.severity === 'warning');
  const infos = errors.filter(e => e.severity === 'info');
  
  return (
    <div
      style={{
        maxWidth: "100%",
        margin: "0 auto",
        borderRadius: 12,
        border: "none",
        boxShadow: "none",
        padding: "0",
        marginBottom: "20px",
        backgroundColor: "#fff",
      }}
    >
      <h4 style={{ fontSize: "16px", color: "rgba(7, 8, 8, 0.50)", marginTop:'10px' }}>
        Validation Summary
      </h4>
      {/* Validation Summary */}
      <div
        style={{
          display: "flex",
          textAlign: "center",
          marginBottom: 24,
          gap: "20px",
        }}
      >
        <div>
          <Title level={4} style={{ margin: 0 }}>
            {summary.totalRows}
          </Title>
          <Text type="secondary">Total Rows</Text>
        </div>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            {summary.validRows}
          </Title>
          <Text type="secondary">Valid Rows</Text>
        </div>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            {summary.invalidRows}
          </Title>
          <Text type="secondary">Invalid Rows</Text>
        </div>
      </div>

      {/* ✅ Cross-Parameter Validation Errors Section */}
      {crossParamErrors.length > 0 && (
        <div
          style={{
            backgroundColor: "#fff1f0",
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{ display: "flex", alignItems: "center", marginBottom: 12 }}
          >
            <AiFillCloseCircle
              style={{ color: "#ff4d4f", marginRight: 5, fontSize: "24px" }}
            />
            <p style={{ color: "#ff4d4f", fontWeight: "500", marginBottom: "0" }}>
              Cross-Parameter Validation Errors ({crossParamErrors.length})
            </p>
          </div>

          {crossParamErrors.map((error, index) => (
            <div
              key={`cross-${index}`}
              style={{
                position: "relative",
                backgroundColor: "#ffffff",
                borderRadius: 6,
                padding: "16px 20px",
                marginBottom: 12,
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Tag color="red">CROSS-CHECK</Tag>
                {error.rule_name && (
                  <Text strong style={{ fontSize: "14px" }}>
                    {error.rule_name.replace(/_/g, ' ').toUpperCase()}
                  </Text>
                )}
              </div>
              
              {error.message && (
                <div>
                  <Text type="secondary" style={{ fontSize: "12px" }}>Message:</Text>
                  <p style={{ marginBottom: "0", color: "#ff4d4f", fontWeight: "500" }}>
                    {error.message}
                  </p>
                </div>
              )}
              
              {error.applies_to && error.applies_to.length > 0 && (
                <div>
                  <Text type="secondary" style={{ fontSize: "12px" }}>Parameters Checked:</Text>
                  <p style={{ marginBottom: "0" }}>
                    {error.applies_to.join(', ')}
                  </p>
                </div>
              )}
              
              {error.values && Object.keys(error.values).length > 0 && (
                <div>
                  <Text type="secondary" style={{ fontSize: "12px" }}>Current Values:</Text>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                    {Object.entries(error.values).map(([param, val]) => (
                      <Tag key={param} color="blue">
                        {param}: {typeof val === 'number' ? val.toFixed(4) : val}
                      </Tag>
                    ))}
                  </div>
                </div>
              )}
              
              {error.rule && (
                <div>
                  <Text type="secondary" style={{ fontSize: "12px" }}>Validation Rule:</Text>
                  <p style={{ marginBottom: "0", fontFamily: "monospace", backgroundColor: "#f5f5f5", padding: "4px 8px", borderRadius: "4px" }}>
                    {error.rule}
                  </p>
                </div>
              )}
              
              {error.methodology_reference && (
                <div>
                  <Text type="secondary" style={{ fontSize: "12px" }}>Reference:</Text>
                  <Text style={{ marginLeft: "8px", fontSize: "12px" }}>
                    {error.methodology_reference}
                  </Text>
                </div>
              )}

              <div
                style={{
                  height: "calc(100% - 16px)",
                  width: "4px",
                  borderRadius: "10px",
                  position: "absolute",
                  left: "0",
                  top: "50%",
                  transform: "translateY(-50%)",
                  backgroundColor: "#F84747",
                }}
              ></div>
            </div>
          ))}
        </div>
      )}
 
      {/* ✅ Standard Parameter Errors Section */}
      {standardErrors.length > 0 && (
        <div
          style={{
            backgroundColor: "#fff1f0",
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{ display: "flex", alignItems: "center", marginBottom: 12 }}
          >
            <AiFillCloseCircle
              style={{ color: "#ff4d4f", marginRight: 5, fontSize: "24px" }}
            />
            <p style={{ color: "#ff4d4f", fontWeight: "500", marginBottom: "0" }}>
              Parameter Validation Errors ({standardErrors.length})
            </p>
          </div>
 
          {/* Individual Errors */}
          {standardErrors.map((error, index) => (
            <div
              key={`error-${index}`}
              style={{
                position: "relative",
                backgroundColor: "#ffffff",
                borderRadius: 6,
                padding: "16px 20px",
                marginBottom: 12,
                display: "flex",
                alignItems: "start",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              <div>
                <Text type="secondary">Parameter</Text>{" "}
                <p style={{ marginBottom: "0" }}>{error?.parameter || 'N/A'}</p>
              </div>
              <div>
                <Text type="secondary">Column</Text>{" "}
                <p style={{ marginBottom: "0" }}>{error?.column || 'N/A'}</p>
              </div>
              <div>
                <Text type="secondary">Value</Text>{" "}
                <p style={{ marginBottom: "0" }}>{error?.value}</p>
              </div>
              <div style={{ width: "250px" }}>
                <Text type="secondary">Message</Text>{" "}
                <p style={{ marginBottom: "0", textWrap: "wrap" }}>
                  {error?.message}
                </p>
              </div>
 
              <div
                style={{
                  height: "calc(100% - 16px)",
                  width: "3px",
                  borderRadius: "10px",
                  position: "absolute",
                  left: "0",
                  top: "50%",
                  transform: "translateY(-50%)",
                  backgroundColor: "#F84747",
                }}
              ></div>
            </div>
          ))}
        </div>
      )}

      {/* ✅ Warnings Section */}
      {warnings.length > 0 && (
        <div
          style={{
            backgroundColor: "#fffbe6",
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{ display: "flex", alignItems: "center", marginBottom: 12 }}
          >
            <AiFillWarning
              style={{ color: "#faad14", marginRight: 5, fontSize: "24px" }}
            />
            <p style={{ color: "#faad14", fontWeight: "500", marginBottom: "0" }}>
              Warnings ({warnings.length})
            </p>
          </div>

          {warnings.map((warning, index) => (
            <div
              key={`warning-${index}`}
              style={{
                position: "relative",
                backgroundColor: "#ffffff",
                borderRadius: 6,
                padding: "16px 20px",
                marginBottom: 12,
              }}
            >
              <div>
                {warning.type === 'cross_parameter_validation' ? (
                  <>
                    <Tag color="orange">WARNING</Tag>
                    {warning.rule_name && (
                      <Text strong>{warning.rule_name.replace(/_/g, ' ')}</Text>
                    )}
                    <p style={{ marginTop: "8px", marginBottom: "0" }}>{warning.message}</p>
                    {warning.applies_to && (
                      <Text type="secondary" style={{ fontSize: "12px", marginTop: "8px", display: "block" }}>
                        Parameters: {warning.applies_to.join(', ')}
                      </Text>
                    )}
                  </>
                ) : (
                  <>
                    <Text strong>{warning.parameter || 'General Warning'}: </Text>
                    <Text>{warning.message}</Text>
                  </>
                )}
              </div>

              <div
                style={{
                  height: "calc(100% - 16px)",
                  width: "3px",
                  borderRadius: "10px",
                  position: "absolute",
                  left: "0",
                  top: "50%",
                  transform: "translateY(-50%)",
                  backgroundColor: "#faad14",
                }}
              ></div>
            </div>
          ))}
        </div>
      )}

      {/* ✅ Info Section */}
      {infos.length > 0 && (
        <div
          style={{
            backgroundColor: "#e6f7ff",
            borderRadius: 8,
            padding: 16,
          }}
        >
          <div
            style={{ display: "flex", alignItems: "center", marginBottom: 12 }}
          >
            <InfoCircleOutlined
              style={{ color: "#1890ff", marginRight: 5, fontSize: "24px" }}
            />
            <p style={{ color: "#1890ff", fontWeight: "500", marginBottom: "0" }}>
              Information ({infos.length})
            </p>
          </div>

          {infos.map((info, index) => (
            <div
              key={`info-${index}`}
              style={{
                position: "relative",
                backgroundColor: "#ffffff",
                borderRadius: 6,
                padding: "16px 20px",
                marginBottom: 12,
              }}
            >
              <div>
                <Text>{info.message}</Text>
                {info.applies_to && (
                  <Text type="secondary" style={{ fontSize: "12px", marginTop: "8px", display: "block" }}>
                    Parameters: {info.applies_to.join(', ')}
                  </Text>
                )}
              </div>

              <div
                style={{
                  height: "calc(100% - 16px)",
                  width: "3px",
                  borderRadius: "10px",
                  position: "absolute",
                  left: "0",
                  top: "50%",
                  transform: "translateY(-50%)",
                  backgroundColor: "#1890ff",
                }}
              ></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
 
export default CsvErrorReport;