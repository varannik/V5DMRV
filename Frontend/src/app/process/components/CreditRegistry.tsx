"use client";

import { 
  DatabaseOutlined,
  KeyOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  RocketOutlined,
  SafetyOutlined,
  BookOutlined,
  LoadingOutlined,
  GlobalOutlined,
  CalendarOutlined,
  InfoCircleOutlined,
  FileTextOutlined,
  DownOutlined,
  SearchOutlined,
  SettingOutlined
} from "@ant-design/icons";
import { Button, Card, Flex, Select, message, Input, Badge, Modal, Spin, Typography } from "antd";
import * as React from "react";
import { ChangeEvent, useEffect, useState } from "react";
import {
  getAllRegistry,
  getSchemaTableData,
} from "@/app/services/api/getAllRegistry";
import { getMethodology } from "@/app/services/api/getMethodology";
import styles from "../page.module.css";
import buttonStyles from "./CreditRegistry.module.css";
import { MdCheckCircleOutline } from "react-icons/md";
import clsx from "clsx";
import { useAppContext } from "@/context/AppContext";
import { setMethodology_LS, setRegistry } from "@/app/utils/localStorage";
import { API_BASE_URL } from "@/app/services/schema";
import { getAIHelp } from "@/app/services/api/bedrockHelp";

const { Option } = Select;
const { Title } = Typography;

interface IAppProps {
  setCSVdata: React.Dispatch<React.SetStateAction<any[]>>;
}

const FALLBACK_REGISTRIES = ["Isometric", "Puro"];

const CreditRegistry: React.FC<IAppProps> = ({ setCSVdata }) => {
  const { setCurrent, setNavigateFrom } = useAppContext();
  const [registries, setRegistries] = useState<any[]>(FALLBACK_REGISTRIES);
  const [selectedRegistry, setSelectedRegistry] = useState<null | string>(null);
  const [verified, setVerified] = useState<null | boolean>(false);
  const [methodology, setMethodology] = useState<any[]>([]);
  const [selectedMethodology, setSelectedMethodology] = useState<null | string>(null);
  const [postTitle, setPostTitle] = useState<null | string>(null);
  const [clientSecretInput, setClientSecretInput] = useState<null | string>(null);
  const [messageApi, contextHolder] = message.useMessage();
  const [lastVerifiedRegistry, setLastVerifiedRegistry] = useState<null | string>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedMethodologyDetails, setSelectedMethodologyDetails] = useState<{
    version: string;
    releaseDate: string;
    standard: string;
    category: string;
    description: string;
  } | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [errorModal, setErrorModal] = useState({
    visible: false,
    title: "",
    message: ""
  });
  const [successModal, setSuccessModal] = useState({
    visible: false,
    title: "",
    message: ""
  });
  const [infoModal, setInfoModal] = useState({
    visible: false,
    title: "",
    message: ""
  });
  const [warningModal, setWarningModal] = useState({
    visible: false,
    title: "",
    message: ""
  });
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotResponse, setCopilotResponse] = useState<{
    explanation?: string;
    rootCause?: string;
    recommendations?: string[];
    resources?: string[];
    estimatedImpact?: string;
  } | null>(null);
  const [validationState, setValidationState] = useState<{
    registry: 'success' | 'error' | 'default';
    apiKey: 'success' | 'error' | 'default';
    methodology: 'success' | 'error' | 'default';
  }>({
    registry: 'default',
    apiKey: 'default',
    methodology: 'default'
  });

  // Auto-load saved credentials on mount -- enter once, connected forever
  useEffect(() => {
    const storedApiKey = localStorage.getItem("verifiedApiKey");
    const storedRegistry = localStorage.getItem("verifiedRegistry") || localStorage.getItem("registry") || localStorage.getItem("selectedRegistry");
    if (storedApiKey && storedRegistry) {
      setPostTitle(storedApiKey);
      setVerified(true);
      setLastVerifiedRegistry(storedRegistry);
      // Also pre-select the registry in the dropdown so it never shows empty
      setSelectedRegistry(storedRegistry);
      setRegistry(storedRegistry);

      // For Isometric: also restore the client secret so re-verification works
      if (storedRegistry.toLowerCase() === 'isometric') {
        const storedSecret = localStorage.getItem("isometricClientSecret");
        if (storedSecret) {
          setClientSecretInput(storedSecret);
        }
      }
    } else if (!storedRegistry) {
      // If no registry was ever saved, try to restore just the selection
      const savedReg = localStorage.getItem("registry") || localStorage.getItem("selectedRegistry");
      if (savedReg) {
        setSelectedRegistry(savedReg);
        setRegistry(savedReg);
      }
    }
  }, []);

  useEffect(() => {
    const fetchRegistry = async () => {
      let fetched: string[] = FALLBACK_REGISTRIES;
      try {
        const res = await getAllRegistry();
        if (res?.data && Array.isArray(res.data) && res.data.length > 0) {
          fetched = res.data;
        }
      } catch (err) {
        console.warn("Failed to fetch registries, using fallback:", err);
      }
      // Guarantee we never set an empty array
      setRegistries(fetched.length > 0 ? fetched : FALLBACK_REGISTRIES);

      // Restore previously selected registry from localStorage if available
      const storedRegistry = localStorage.getItem("registry") || localStorage.getItem("selectedRegistry") || localStorage.getItem("verifiedRegistry");
      if (storedRegistry && fetched.includes(storedRegistry)) {
        setSelectedRegistry(storedRegistry);
        setRegistry(storedRegistry);
      } else if (fetched.length > 0) {
        setSelectedRegistry(fetched[0]);
        setRegistry(fetched[0]);
      }
    };
    fetchRegistry();
  }, []);

  useEffect(() => {
    if (!selectedRegistry) return;
    const fetchData = async () => {
      try {
        const res = await getMethodology(selectedRegistry);
        const items = Array.isArray((res as any).data) ? (res as any).data : [];
        setMethodology(items);

        // Auto-restore previously selected methodology from localStorage
        if (!selectedMethodology) {
          const storedMethodology = localStorage.getItem("methodology") || localStorage.getItem("selectedMethodology");
          if (storedMethodology && items.some((m: any) => m.code === storedMethodology)) {
            setSelectedMethodology(storedMethodology);
            fetchMethodologyDetails(storedMethodology);
          }
        }
      } catch (err) {
        console.error("Failed to fetch methodologies:", err);
      }
    };

    fetchData();
  }, [selectedRegistry]);

  useEffect(() => {
    if (selectedRegistry && lastVerifiedRegistry && selectedRegistry !== lastVerifiedRegistry && verified) {
      setInfoModal({
        visible: true,
        title: "Registry Changed",
        message: "Registry changed. Please verify your API key again."
      });
      setVerified(false);
      localStorage.removeItem("verifiedApiKey");
      localStorage.removeItem("verifiedRegistry");
      setLastVerifiedRegistry(null);
    }
  }, [selectedRegistry, lastVerifiedRegistry, verified]);

  const handleRegistrySelect = (value: string) => {
    setSelectedRegistry(value);
    setRegistry(value);
    localStorage.setItem("selectedRegistry", value);
  };

  const handlePostOnchange = (e: ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setPostTitle(newValue);
    setVerified(false);

    const stored = localStorage.getItem("verifiedApiKey");
    if (stored && newValue.trim() !== stored) {
      localStorage.removeItem("verifiedApiKey");
      localStorage.removeItem("verifiedRegistry");
      setLastVerifiedRegistry(null);
    }
  };

  const handleVerify = async () => {
    const title = postTitle?.trim() || null;
    const isIsometric = selectedRegistry?.toLowerCase() === 'isometric';
    
    if (!title || !selectedRegistry) {
      setWarningModal({
        visible: true,
        title: "Missing Required Fields",
        message: "Please complete all required fields."
      });
      setValidationState(prev => ({
        ...prev,
        apiKey: 'error',
        registry: selectedRegistry ? 'success' : 'error'
      }));
      return;
    }

    // Isometric requires both Access Token AND Client Secret
    if (isIsometric && !clientSecretInput?.trim()) {
      setWarningModal({
        visible: true,
        title: "Client Secret Required",
        message: "Isometric requires both an Access Token and a Client Secret. Please enter your Client Secret from Isometric Team Settings."
      });
      setValidationState(prev => ({ ...prev, apiKey: 'error' }));
      return;
    }

    setIsVerifying(true);
    setValidationState(prev => ({ ...prev, apiKey: 'default' }));

    try {
      // For Isometric, also try real API verification with access token + client secret
      const isIsometric = selectedRegistry?.toLowerCase() === 'isometric';
      const realApiParam = isIsometric ? '&realApi=true' : '';
      const url = `${API_BASE_URL}verify-apikey?registry=${encodeURIComponent(selectedRegistry)}${realApiParam}`;
      
      const headers: Record<string, string> = {
        "x-api-key": `${title}`,
        "Content-Type": "application/json; charset=UTF-8",
        Authorization: `Bearer ${(() => { try { return JSON.parse(localStorage.getItem("jwttoken") || "null"); } catch { return null; } })()}`,
      };

      // For Isometric: send access token as x-api-key and client secret as x-client-secret
      if (isIsometric && clientSecretInput) {
        headers["x-client-secret"] = clientSecretInput.trim();
      }

      const res = await fetch(url, {
        method: "GET",
        headers,
      });

      const data = await res.json();

      if (data.success && data.valid) {
        setVerified(true);
        setLastVerifiedRegistry(selectedRegistry);
        localStorage.setItem("verifiedApiKey", title);
        localStorage.setItem("verifiedRegistry", selectedRegistry);
        setValidationState(prev => ({ ...prev, apiKey: 'success' }));
        
        // Store Isometric connection info and persist to database
        if (isIsometric && data.organisation) {
          localStorage.setItem("isometricOrganisation", JSON.stringify(data.organisation));
          localStorage.setItem("isometricSupplier", JSON.stringify(data.supplier || null));
          localStorage.setItem("isometricAccessToken", title);
          localStorage.setItem("isometricClientSecret", clientSecretInput || '');
          localStorage.setItem("isometricConnected", "true");

          // Save credentials to backend database (one-time save, auto-load forever)
          try {
            let jwtToken = null; try { jwtToken = JSON.parse(localStorage.getItem("jwttoken") || "null"); } catch { /* ignore */ }
            await fetch(`${API_BASE_URL}isometric/credentials/save`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`,
              },
              body: JSON.stringify({
                accessToken: title,
                clientSecret: clientSecretInput?.trim(),
                environment: localStorage.getItem('isometricEnvironment') || 'sandbox',
                organisation: data.organisation,
                supplier: data.supplier,
              }),
            });
            console.log('✅ Isometric credentials saved to database');
          } catch (saveErr) {
            console.warn('⚠️ Could not save credentials to database:', saveErr);
          }
        }
        
        // Show professional success modal
        const orgInfo = data.organisation ? ` - ${data.organisation.name}` : '';
        setSuccessModal({
          visible: true,
          title: isIsometric ? "Connected to Isometric" : "API Key Verified Successfully",
          message: isIsometric
            ? `Connected to ${data.organisation?.name || 'Isometric'}. Credentials saved -- you won't need to enter them again.`
            : `API key verified for ${data.registry}${orgInfo}`
        });
      } else {
        setVerified(false);
        localStorage.removeItem("verifiedApiKey");
        localStorage.removeItem("verifiedRegistry");
        setLastVerifiedRegistry(null);
        setValidationState(prev => ({ ...prev, apiKey: 'error' }));
        
        // Show professional error modal
        setErrorModal({
          visible: true,
          title: "API Key Verification Failed",
          message: data.message || "Invalid API key - does not match any configured registry"
        });
      }
    } catch (err) {
      console.error("API Error:", err);
      setVerified(false);
      localStorage.removeItem("verifiedApiKey");
      localStorage.removeItem("verifiedRegistry");
      setLastVerifiedRegistry(null);
      setValidationState(prev => ({ ...prev, apiKey: 'error' }));
      
      // Show professional error modal for network errors
      setErrorModal({
        visible: true,
        title: "Connection Error",
        message: "Network error. Please check your connection and try again."
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleContinue = async () => {
    // Use state values first, fall back to localStorage for resilience after page reload
    const effectiveRegistry = selectedRegistry || localStorage.getItem("registry") || localStorage.getItem("selectedRegistry") || localStorage.getItem("verifiedRegistry");
    const effectiveMethodology = selectedMethodology || localStorage.getItem("methodology") || localStorage.getItem("selectedMethodology");
    const effectiveVerified = verified || !!localStorage.getItem("verifiedApiKey");

    if (!effectiveMethodology || !effectiveVerified || !effectiveRegistry) {
      setWarningModal({
        visible: true,
        title: "Missing Required Fields",
        message: "Please select all required fields and verify them."
      });
      setValidationState(prev => ({
        registry: effectiveRegistry ? 'success' : 'error',
        apiKey: effectiveVerified ? 'success' : 'error',
        methodology: effectiveMethodology ? 'success' : 'error'
      }));
      return;
    }

    // Sync state with the effective values if they came from localStorage
    if (!selectedRegistry && effectiveRegistry) setSelectedRegistry(effectiveRegistry);
    if (!selectedMethodology && effectiveMethodology) setSelectedMethodology(effectiveMethodology);

    setIsLoading(true);
    try {
      // Store registry and methodology in localStorage for project filtering
      localStorage.setItem("selectedRegistry", effectiveRegistry);
      localStorage.setItem("selectedMethodology", effectiveMethodology);
      
      // Dispatch event to notify other components (like ProjectForm) of registry change
      window.dispatchEvent(new CustomEvent('registryChanged', { detail: { registry: effectiveRegistry, methodology: effectiveMethodology } }));
      console.log('📢 Registry changed event dispatched:', effectiveRegistry);
      
      const res = await getSchemaTableData();
      setCSVdata(res);
      setNavigateFrom("continue");
      setCurrent(1); // Changed from 2 to 1 (Project Management is now step 1)
    } catch (err) {
      console.error("API Error:", err);
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
        setErrorModal({
          visible: true,
          title: "Data Loading Error",
          message: `Get rule error: ${errorMessage}`
        });
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch methodology details
  const fetchMethodologyDetails = async (methodologyCode: string) => {
    setIsLoadingDetails(true);
    try {
      let jwtToken = null; try { jwtToken = JSON.parse(localStorage.getItem("jwttoken") || "null"); } catch { /* ignore */ }
      const response = await fetch(`${API_BASE_URL}templates/methodologies/${methodologyCode}`, {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${jwtToken}`,
        },
      });
      if (response.ok) {
        const data = await response.json();
        // Extract methodology info from the response
        const methodologyInfo = data.data?.methodology || {};
        setSelectedMethodologyDetails({
          version: methodologyInfo.version || 'N/A',
          releaseDate: methodologyInfo.date || methodologyInfo.edition || 'N/A',
          standard: methodologyInfo.standard || 'N/A',
          category: methodologyInfo.category || 'N/A',
          description: methodologyInfo.description || 'N/A'
        });
      } else {
        // Fallback: extract details from methodology array
        const methodologyItem = methodology.find(item => item.code === methodologyCode);
        if (methodologyItem) {
          setSelectedMethodologyDetails({
            version: methodologyItem.version || 'N/A',
            releaseDate: methodologyItem.date || methodologyItem.edition || 'N/A',
            standard: methodologyItem.standard || 'N/A',
            category: methodologyItem.category || 'N/A',
            description: methodologyItem.description || 'N/A'
          });
        }
      }
    } catch (error) {
      console.error('Error fetching methodology details:', error);
      // Fallback: extract details from methodology array
      const methodologyItem = methodology.find(item => item.code === methodologyCode);
      if (methodologyItem) {
        setSelectedMethodologyDetails({
          version: methodologyItem.version || 'N/A',
          releaseDate: methodologyItem.date || methodologyItem.edition || 'N/A',
          standard: methodologyItem.standard || 'N/A',
          category: methodologyItem.category || 'N/A',
          description: methodologyItem.description || 'N/A'
        });
      }
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const handleMethodologySelect = (code: string) => {
    if (code === selectedMethodology) {
      // If clicking the same methodology, deselect it
      setSelectedMethodology(null);
      setMethodology_LS(null);
      setSelectedMethodologyDetails(null);
      setValidationState(prev => ({ ...prev, methodology: 'default' }));
    } else {
      // Select new methodology
      setSelectedMethodology(code);
      setMethodology_LS(code);
      setValidationState(prev => ({ ...prev, methodology: 'success' }));
      // Clear previous details and fetch new ones
      setSelectedMethodologyDetails(null);
      fetchMethodologyDetails(code);
    }
  };

  const runCopilot = async () => {
    if (!selectedMethodology) {
      messageApi.warning("Select a methodology first");
      return;
    }
    setCopilotOpen(true);
    setCopilotLoading(true);
    setCopilotResponse(null);
    try {
      const res = await getAIHelp({
        methodology: selectedMethodologyDetails?.standard || selectedMethodology,
        parameter: selectedMethodologyDetails?.description || "Methodology overview",
        errorMessage:
          "Provide key steps to implement this methodology, eligibility checkpoints, critical parameters, and required documents.",
        severity: "info",
        context: {
          projectType: selectedRegistry || undefined,
          currentData: selectedMethodologyDetails || undefined,
        },
      });
      setCopilotResponse(res);
    } catch (err: any) {
      console.error(err);
      messageApi.error("Co-pilot could not generate guidance. Showing fallback tips.");
      setCopilotResponse({
        explanation: "Here is a quick methodology checklist to unblock you.",
        rootCause: "AI call unavailable. Use the steps below.",
        recommendations: [
          "Confirm registry + methodology version and required parameters (monitoring hours, C_stored, emissions inputs).",
          "Validate data completeness for key fields (flow rates, leakage, reversals) and rerun validation.",
          "Prepare required docs: monitoring logs, calibration evidence, LCA assumptions, and risk/buffer justification.",
        ],
        resources: [
          "Methodology PDF / official standard",
          "Your monitoring and emissions input forms",
          "Recent validation report in the platform",
        ],
        estimatedImpact: "Medium",
      });
    } finally {
      setCopilotLoading(false);
    }
  };

      return (
        <section style={{ 
          padding: "clamp(12px, 2vw, 24px)", 
          minHeight: "calc(100vh - 100px)",
          background: "transparent",
          width: "100%",
          margin: "0 auto"
        }}>
        {contextHolder}
  
        {/* Page Header */}
        <div style={{
          marginBottom: "32px",
        }}>
            <Title level={2} style={{ 
              margin: 0, 
              fontWeight: 800, 
              letterSpacing: '-0.5px',
              color: "black",
              fontSize: "28px"
            }}>
              Registry Selection
            </Title>
            <p style={{
              fontSize: "clamp(14px, 2vw, 16px)",
              color: "#6b7280",
              margin: 0,
              fontWeight: "500"
            }}>
              Choose your carbon credit registry and methodology to begin
            </p>
          </div>
  
          {/* Registry Selection Card */}
          <div className={buttonStyles.modernCard}>
            <div className={buttonStyles.cardDecoration} />
            <div className={buttonStyles.cardDecorationAlt} />
            
            <div style={{ display: "flex", alignItems: "center", gap: "20px", marginBottom: "40px", position: "relative", zIndex: 1 }}>
                <div style={{ 
                  width: "64px", 
                  height: "64px", 
                  borderRadius: "20px", 
                  background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 12px 24px rgba(249, 115, 22, 0.25)",
                  transform: "rotate(-2deg)"
                }}>
                <GlobalOutlined style={{ color: "white", fontSize: "28px" }} />
              </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "clamp(22px, 3vw, 26px)", fontWeight: "900", color: "#111", letterSpacing: "-0.8px" }}>Registry & Credentials</h3>
                  <p style={{ margin: "4px 0 0 0", fontSize: "16px", color: "#64748b", fontWeight: "500" }}>Configure your project registry integration</p>
                </div>
            </div>
    
            <div style={{ 
              display: "grid", 
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", 
              gap: "clamp(24px, 4vw, 48px)", 
              alignItems: "start",
              position: "relative",
              zIndex: 1
            }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <label style={{ fontSize: "14px", fontWeight: "700", color: "#1e293b", textTransform: "uppercase", letterSpacing: "1px", marginLeft: "4px" }}>Select Registry Provider</label>
                <div className={buttonStyles.inputWrapper}>
                  <Select
                    placeholder="Search registry..."
                    style={{ width: "100%", height: "54px" }}
                    showSearch={false}
                    onChange={(value) => {
                      handleRegistrySelect(value);
                      setValidationState(prev => ({ ...prev, registry: 'success' }));
                    }}
                    value={selectedRegistry}
                    size="large"
                    variant="borderless"
                    className="custom-registry-select"
                    suffixIcon={<DownOutlined style={{ fontSize: '14px', color: '#f97316' }} />}
                  >
                    {(registries.length > 0 ? registries : FALLBACK_REGISTRIES).map((user) => (
                      <Option key={user} value={user}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                          {user}
                        </div>
                      </Option>
                    ))}
                  </Select>
                </div>
                <p style={{ fontSize: '13px', color: '#94a3b8', margin: '4px 0 0 8px' }}>The registry where your project is officially listed</p>
              </div>
    
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {selectedRegistry?.toLowerCase() === 'isometric' ? (
                    <>
                      {/* Isometric: show connected status or credential fields */}
                      {verified && lastVerifiedRegistry?.toLowerCase() === 'isometric' ? (
                        <>
                          {/* Already connected -- show status, not fields */}
                          {(() => {
                            let orgData: any = null; try { orgData = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem("isometricOrganisation") || 'null') : null; } catch { orgData = null; }
                            return (
                              <div style={{
                                background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                                border: '2px solid #bbf7d0',
                                borderRadius: 16,
                                padding: '20px 24px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 16,
                              }}>
                                <div style={{
                                  width: 48, height: 48, borderRadius: 12,
                                  background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  flexShrink: 0,
                                }}>
                                  <CheckCircleOutlined style={{ color: 'white', fontSize: 24 }} />
                                </div>
                                <div style={{ flex: 1 }}>
                                  <div style={{ fontWeight: 800, color: '#16a34a', fontSize: 15 }}>
                                    Connected to Isometric
                                  </div>
                                  <div style={{ color: '#64748b', fontSize: 13, marginTop: 2 }}>
                                    {orgData ? `${orgData.name} (${orgData.id})` : 'Credentials saved'}
                                  </div>
                                </div>
                                <Button
                                  size="small"
                                  type="text"
                                  style={{ color: '#94a3b8', fontSize: 12 }}
                                  onClick={() => {
                                    setVerified(false);
                                    setLastVerifiedRegistry(null);
                                    localStorage.removeItem("verifiedApiKey");
                                    localStorage.removeItem("verifiedRegistry");
                                    localStorage.removeItem("isometricConnected");
                                    localStorage.removeItem("isometricOrganisation");
                                    setPostTitle(null);
                                    setClientSecretInput(null);
                                  }}
                                >
                                  Reconnect
                                </Button>
                              </div>
                            );
                          })()}
                        </>
                      ) : (
                        <>
                          {/* Not connected yet -- show credential fields */}
                          <label style={{ fontSize: "14px", fontWeight: "700", color: "#1e293b", textTransform: "uppercase", letterSpacing: "1px", marginLeft: "4px" }}>Access Token</label>
                          <div className={buttonStyles.inputWrapper}>
                            <Input
                              placeholder="Paste your Isometric access token"
                              prefix={<KeyOutlined style={{ color: "#f97316", fontSize: '18px', marginRight: '8px' }} />}
                              value={postTitle ?? ""}
                              onChange={handlePostOnchange}
                              variant="borderless"
                              style={{ width: "100%", height: "54px" }}
                              size="large"
                              type="password"
                            />
                          </div>
                          <label style={{ fontSize: "14px", fontWeight: "700", color: "#1e293b", textTransform: "uppercase", letterSpacing: "1px", marginLeft: "4px", marginTop: "4px" }}>Client Secret</label>
                          <div className={buttonStyles.inputWrapper}>
                            <Input
                              placeholder="Paste your Isometric client secret"
                              prefix={<SafetyOutlined style={{ color: "#f97316", fontSize: '18px', marginRight: '8px' }} />}
                              value={clientSecretInput ?? ""}
                              onChange={(e) => { setClientSecretInput(e.target.value); setVerified(false); }}
                              variant="borderless"
                              style={{ width: "100%", height: "54px" }}
                              size="large"
                              type="password"
                            />
                          </div>
                          <p style={{ fontSize: '12px', color: '#94a3b8', margin: '0 0 0 8px' }}>
                            Get both from <strong>Isometric Team Settings &gt; API Keys</strong>. You only need to enter this once.
                          </p>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {/* Standard single API key for other registries */}
                      <label style={{ fontSize: "14px", fontWeight: "700", color: "#1e293b", textTransform: "uppercase", letterSpacing: "1px", marginLeft: "4px" }}>Authentication Key</label>
                      <div className={buttonStyles.inputWrapper}>
                        <Input
                          placeholder="••••••••••••••••"
                          prefix={<KeyOutlined style={{ color: "#f97316", fontSize: '18px', marginRight: '8px' }} />}
                          value={postTitle ?? ""}
                          onChange={handlePostOnchange}
                          variant="borderless"
                          style={{ width: "100%", height: "54px" }}
                          size="large"
                          type="password"
                        />
                      </div>
                    </>
                  )}
                  <div style={{ display: "flex", gap: "16px", flexDirection: "column" }}>
                  
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    {verified ? (
                      <div style={{ 
                        height: "54px",
                        padding: "0 28px",
                        background: "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)",
                        borderRadius: "27px",
                        border: "2px solid #bbf7d0",
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        color: "#16a34a",
                        fontWeight: "800",
                        boxShadow: "0 8px 16px rgba(22, 163, 74, 0.1)",
                        animation: "scaleIn 0.4s ease-out"
                      }}>
                        <CheckCircleOutlined style={{ fontSize: "20px" }} /> Identity Verified
                      </div>
                    ) : (
                      <Button
                        type="primary"
                        onClick={handleVerify}
                        loading={isVerifying}
                        className={buttonStyles.verifyButton}
                        style={{ width: "100%", maxWidth: "240px" }}
                      >
                        Verify Credentials
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
  
        {/* Methodology Selection Card */}
        <div className={buttonStyles.modernCard} style={{ marginTop: '32px' }}>
          <div className={buttonStyles.cardDecoration} style={{ background: 'radial-gradient(circle, rgba(249, 115, 22, 0.05) 0%, transparent 70%)', top: 'auto', bottom: '-100px', right: 'auto', left: '-100px' }} />
          
            <div style={{ display: "flex", alignItems: "center", gap: "20px", marginBottom: "40px", position: "relative", zIndex: 1 }}>
              <div style={{ 
                width: "64px", 
                height: "64px", 
                borderRadius: "20px", 
                background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 12px 24px rgba(249, 115, 22, 0.25)",
                transform: "rotate(2deg)"
              }}>
                <BookOutlined style={{ color: "white", fontSize: "28px" }} />
              </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "clamp(22px, 3vw, 26px)", fontWeight: "900", color: "#111", letterSpacing: "-0.8px" }}>Methodology Selection</h3>
                  <p style={{ margin: "4px 0 0 0", fontSize: "16px", color: "#64748b", fontWeight: "500" }}>Choose the scientific framework for your project</p>
                </div>
            </div>


            <div className={buttonStyles.methodologyGrid}>
              {methodology.map((item: any) => (
                <div 
                  key={item.id || item.code}
                  className={clsx(buttonStyles.methodologyCard, selectedMethodology === item.code && buttonStyles.selected)}
                  onClick={() => handleMethodologySelect(item.code)}
                >
                  <div className={buttonStyles.iconBox}>
                    <BookOutlined />
                  </div>
                  
                  <div className={buttonStyles.methodologyContent}>
                    <div className={buttonStyles.methodologyName}>{item.name}</div>
                    <div className={buttonStyles.methodologyCode}>{item.code}</div>
                  </div>

                  {selectedMethodology === item.code && (
                    <div className={buttonStyles.checkBadge}>
                      <CheckCircleOutlined />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>


      {/* Methodology Details Card */}
      {selectedMethodology && (selectedMethodologyDetails || isLoadingDetails) && (
        <Card 
          style={{
            background: "rgba(255, 255, 255, 0.95)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            borderRadius: "24px",
            border: "1px solid rgba(255, 255, 255, 0.2)",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.08), 0 8px 32px rgba(59, 130, 246, 0.12)",
            marginBottom: "32px",
            position: "relative",
            overflow: "hidden"
          }}
          styles={{ body: { padding: "0" } }}
        >
            <div style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: "6px",
              background: "linear-gradient(90deg, #f97316 0%, #fb923c 50%, #ea580c 100%)",
              borderRadius: "24px 24px 0 0"
            }} />
            
            <div style={{ padding: "clamp(20px, 4vw, 32px)" }}>
              <div style={{ 
                display: "flex", 
                alignItems: "center", 
                gap: "12px", 
                marginBottom: "24px",
                justifyContent: "space-between",
                flexWrap: "wrap"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <InfoCircleOutlined style={{ color: "#f97316", fontSize: "20px" }} />
                  <h3 style={{ 
                    margin: 0, 
                    fontSize: "clamp(18px, 2.5vw, 20px)", 
                    fontWeight: "700",
                    color: "#1a1a1a"
                  }}>
                    Methodology Details
                  </h3>
                  <CheckCircleOutlined style={{ color: "#10b981", fontSize: "16px" }} />
                </div>
                  <Button
                    type="primary"
                    icon={<RocketOutlined />}
                    onClick={runCopilot}
                    disabled={!selectedMethodology}
                    style={{
                      borderRadius: 12,
                      background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
                      borderColor: "#f97316",
                      color: "white",
                      fontWeight: 700,
                      marginTop: "8px",
                      boxShadow: "0 4px 12px rgba(249, 115, 22, 0.25)",
                      height: "40px"
                    }}
                  >
                    Methodology Co-pilot
                  </Button>
              </div>

              {isLoadingDetails ? (
                <div style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  padding: "40px",
                  flexDirection: "column",
                  gap: "16px"
                }}>
                  <LoadingOutlined style={{ fontSize: "32px", color: "#f97316" }} />
                  <p style={{ 
                    margin: 0, 
                    fontSize: "16px", 
                    color: "#64748b",
                    fontWeight: "500"
                  }}>
                    Loading methodology details...
                  </p>
                </div>
              ) : selectedMethodologyDetails ? (
                <div style={{ 
                  display: "grid", 
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", 
                  gap: "24px",
                  marginBottom: "20px"
                }}>
                <div style={{
                  padding: "20px",
                  background: "rgba(249, 115, 22, 0.05)",
                  borderRadius: "16px",
                  border: "1px solid rgba(249, 115, 22, 0.1)"
                }}>
                  <div style={{ 
                    display: "flex", 
                    alignItems: "center", 
                    gap: "8px", 
                    marginBottom: "8px" 
                  }}>
                    <FileTextOutlined style={{ color: "#f97316", fontSize: "16px" }} />
                    <span style={{ 
                      fontSize: "14px", 
                      fontWeight: "600", 
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.5px"
                    }}>
                      Version
                    </span>
                  </div>
                  <div style={{ 
                    fontSize: "18px", 
                    fontWeight: "700", 
                    color: "#c2410c",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px"
                  }}>
                    <span style={{
                      background: "linear-gradient(135deg, #f97316 0%, #ea580c 100%)",
                      color: "white",
                      padding: "4px 12px",
                      borderRadius: "8px",
                      fontSize: "14px",
                      fontWeight: "600"
                    }}>
                      v{selectedMethodologyDetails.version}
                    </span>
                  </div>
                </div>

                  <div style={{
                    padding: "20px",
                    background: "rgba(249, 115, 22, 0.05)",
                    borderRadius: "16px",
                    border: "1px solid rgba(249, 115, 22, 0.1)"
                  }}>
                    <div style={{ 
                      display: "flex", 
                      alignItems: "center", 
                      gap: "8px", 
                      marginBottom: "8px" 
                    }}>
                      <CalendarOutlined style={{ color: "#f97316", fontSize: "16px" }} />
                      <span style={{ 
                        fontSize: "14px", 
                        fontWeight: "600", 
                        color: "#64748b",
                        textTransform: "uppercase",
                        letterSpacing: "0.5px"
                      }}>
                        Release Date
                      </span>
                    </div>
                    <div style={{ 
                      fontSize: "18px", 
                      fontWeight: "700", 
                      color: "#c2410c",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px"
                    }}>
                      <CalendarOutlined style={{ fontSize: "16px" }} />
                      {selectedMethodologyDetails.releaseDate}
                    </div>
                  </div>

                <div style={{
                  padding: "20px",
                  background: "rgba(251, 146, 60, 0.05)",
                  borderRadius: "16px",
                  border: "1px solid rgba(251, 146, 60, 0.1)"
                }}>
                  <div style={{ 
                    display: "flex", 
                    alignItems: "center", 
                    gap: "8px", 
                    marginBottom: "8px" 
                  }}>
                    <DatabaseOutlined style={{ color: "#fb923c", fontSize: "16px" }} />
                    <span style={{ 
                      fontSize: "14px", 
                      fontWeight: "600", 
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.5px"
                    }}>
                      Standard
                    </span>
                  </div>
                  <div style={{ 
                    fontSize: "18px", 
                    fontWeight: "700", 
                    color: "#ea580c",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px"
                  }}>
                    <DatabaseOutlined style={{ fontSize: "16px" }} />
                    {selectedMethodologyDetails.standard}
                  </div>
                </div>

                <div style={{
                  padding: "20px",
                  background: "rgba(251, 146, 60, 0.05)",
                  borderRadius: "16px",
                  border: "1px solid rgba(251, 146, 60, 0.1)"
                }}>
                  <div style={{ 
                    display: "flex", 
                    alignItems: "center", 
                    gap: "8px", 
                    marginBottom: "8px" 
                  }}>
                    <GlobalOutlined style={{ color: "#fb923c", fontSize: "16px" }} />
                    <span style={{ 
                      fontSize: "14px", 
                      fontWeight: "600", 
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.5px"
                    }}>
                      Category
                    </span>
                  </div>
                  <div style={{ 
                    fontSize: "18px", 
                    fontWeight: "700", 
                    color: "#ea580c",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px"
                  }}>
                    <GlobalOutlined style={{ fontSize: "16px" }} />
                    {selectedMethodologyDetails.category}
                  </div>
                </div>

                {selectedMethodologyDetails.description && (
                  <div style={{
                    padding: "20px",
                    background: "rgba(255, 255, 255, 0.6)",
                    borderRadius: "16px",
                    border: "1px solid rgba(0, 0, 0, 0.05)",
                    gridColumn: "1 / -1"
                  }}>
                    <div style={{ 
                      display: "flex", 
                      alignItems: "center", 
                      gap: "8px", 
                      marginBottom: "12px" 
                    }}>
                      <FileTextOutlined style={{ color: "#f97316", fontSize: "16px" }} />
                      <span style={{ 
                        fontSize: "14px", 
                        fontWeight: "600", 
                        color: "#374151",
                        textTransform: "uppercase",
                        letterSpacing: "0.5px"
                      }}>
                        Description
                      </span>
                    </div>
                    <p style={{ 
                      margin: 0, 
                      fontSize: "15px", 
                      lineHeight: "1.6", 
                      color: "#4b5563",
                      fontStyle: "italic"
                    }}>
                      {selectedMethodologyDetails.description}
                    </p>
                  </div>
                )}
            </div>
            ) : null}
          </div>
        </Card>
      )}

      {/* Continue Button */}
      <div style={{ textAlign: "center", paddingBottom: "40px" }}>
        <Button
          type="primary"
          icon={isLoading ? <LoadingOutlined /> : <RocketOutlined />}
          onClick={handleContinue}
          loading={isLoading}
          className={buttonStyles.continueButton}
          style={{
            height: "clamp(48px, 6vw, 60px)",
            padding: "0 40px",
            fontSize: "18px",
            borderRadius: "30px"
          }}
        >
          {isLoading ? "Processing..." : "Continue to Project Setup"}
        </Button>
      </div>

      {/* Methodology Co-pilot */}
      <Modal
        open={copilotOpen}
        onCancel={() => setCopilotOpen(false)}
        footer={null}
        title="Methodology Co-pilot"
        width={720}
      >
        {copilotLoading ? (
          <div style={{ textAlign: "center", padding: "24px 0" }}>
            <Spin size="large" />
            <div style={{ marginTop: 12, color: "#4b5563", fontWeight: 600 }}>
              Generating guidance...
            </div>
            <div style={{ color: "#9ca3af", fontSize: 12 }}>
              Using selected methodology and project context
            </div>
          </div>
        ) : copilotResponse ? (
          <div style={{ display: "grid", gap: 12 }}>
            {copilotResponse.explanation && (
              <div>
                <h4 style={{ margin: "0 0 4px 0", color: "#111827" }}>Summary</h4>
                <p style={{ margin: 0, color: "#4b5563" }}>{copilotResponse.explanation}</p>
              </div>
            )}
            {copilotResponse.rootCause && (
              <div>
                <h4 style={{ margin: "0 0 4px 0", color: "#111827" }}>Key Focus</h4>
                <p style={{ margin: 0, color: "#4b5563" }}>{copilotResponse.rootCause}</p>
              </div>
            )}
            {copilotResponse.recommendations && copilotResponse.recommendations.length > 0 && (
              <div>
                <h4 style={{ margin: "0 0 4px 0", color: "#111827" }}>Recommended steps</h4>
                <ul style={{ paddingLeft: 18, margin: 0, color: "#4b5563" }}>
                  {copilotResponse.recommendations.map((rec, idx) => (
                    <li key={idx}>{rec}</li>
                  ))}
                </ul>
              </div>
            )}
            {copilotResponse.resources && copilotResponse.resources.length > 0 && (
              <div>
                <h4 style={{ margin: "0 0 4px 0", color: "#111827" }}>Resources</h4>
                <ul style={{ paddingLeft: 18, margin: 0, color: "#4b5563" }}>
                  {copilotResponse.resources.map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            {copilotResponse.estimatedImpact && (
              <div>
                <h4 style={{ margin: "0 0 4px 0", color: "#111827" }}>Impact</h4>
                <p style={{ margin: 0, color: "#4b5563" }}>{copilotResponse.estimatedImpact}</p>
              </div>
            )}
          </div>
        ) : (
          <p style={{ color: "#6b7280", margin: 0 }}>
            Select a methodology and tap “Methodology Co-pilot” to get tailored guidance.
          </p>
        )}
      </Modal>

      {/* Professional Error Modal */}
      <Modal
        title={
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "12px",
            fontSize: "20px",
            fontWeight: "800",
            color: "#ef4444"
          }}>
            <ExclamationCircleOutlined style={{ fontSize: "24px" }} />
            {errorModal.title}
          </div>
        }
        open={errorModal.visible}
        onCancel={() => setErrorModal({ visible: false, title: "", message: "" })}
        footer={[
          <Button
            key="retry"
            type="primary"
            onClick={() => setErrorModal({ visible: false, title: "", message: "" })}
            className={buttonStyles.verifyButton}
            style={{ 
              background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
              boxShadow: "0 8px 24px rgba(239, 68, 68, 0.25)",
              minWidth: "140px",
              height: "46px"
            }}
          >
            Try Again
          </Button>
        ]}
        centered
        width={520}
      >
        <div style={{ padding: "8px 0" }}>
          <div style={{
            fontSize: "17px",
            fontWeight: "600",
            color: "#1f2937",
            lineHeight: "1.6",
            marginBottom: "12px"
          }}>
            {errorModal.message}
          </div>
          
          <div style={{
            fontSize: "14px",
            color: "#6b7280",
            lineHeight: "1.5",
            padding: "16px",
            background: "rgba(0,0,0,0.03)",
            borderRadius: "16px",
            border: "1px solid rgba(0,0,0,0.05)"
          }}>
            Please check your API key and registry selection. If the problem persists, contact support.
          </div>
        </div>
      </Modal>

      {/* Professional Success Modal */}
        <Modal
          open={successModal.visible}
          onCancel={() => setSuccessModal({ visible: false, title: "", message: "" })}
          footer={null}
          centered
          width={480}
          styles={{
            mask: {
              backdropFilter: 'blur(8px)',
              background: 'rgba(0, 0, 0, 0.15)'
            },
            content: {
              borderRadius: '32px',
              padding: '0',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              border: '1px solid rgba(255, 255, 255, 0.4)'
            }
          }}
        >
          <div style={{
            padding: "48px 32px",
            textAlign: "center",
            background: "linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(255, 255, 255, 0) 100%)"
          }}>
            <div style={{
              width: "80px",
              height: "80px",
              borderRadius: "28px",
              background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 24px",
              boxShadow: "0 12px 24px rgba(16, 185, 129, 0.3)",
              animation: "scaleIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)"
            }}>
              <CheckCircleOutlined style={{ color: "white", fontSize: "42px" }} />
            </div>
            
            <h2 style={{ 
              fontSize: "24px", 
              fontWeight: "800", 
              color: "#111827", 
              marginBottom: "12px",
              letterSpacing: "-0.5px"
            }}>
              {successModal.title}
            </h2>
            
            <p style={{ 
              fontSize: "16px", 
              color: "#4b5563", 
              lineHeight: "1.6",
              marginBottom: "32px",
              padding: "0 20px"
            }}>
              {successModal.message}. Verification successful. All systems are ready for you to proceed.
            </p>

            <Button
              type="primary"
              onClick={() => setSuccessModal({ visible: false, title: "", message: "" })}
              className={buttonStyles.primaryButton}
              style={{ 
                width: "100%",
                height: "56px",
                fontSize: "16px",
                fontWeight: "700"
              }}
            >
              Continue to Project Setup
            </Button>
          </div>
        </Modal>

      {/* Professional Info Modal */}
      <Modal
        title={
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "12px",
            fontSize: "20px",
            fontWeight: "800",
            color: "#3b82f6"
          }}>
            <InfoCircleOutlined style={{ fontSize: "24px" }} />
            {infoModal.title}
          </div>
        }
        open={infoModal.visible}
        onCancel={() => setInfoModal({ visible: false, title: "", message: "" })}
        footer={[
          <Button
            key="ok"
            type="primary"
            onClick={() => setInfoModal({ visible: false, title: "", message: "" })}
            className={buttonStyles.primaryButton}
            style={{ 
              background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
              boxShadow: "0 8px 24px rgba(59, 130, 246, 0.25)",
              minWidth: "120px",
              height: "46px"
            }}
          >
            Got it
          </Button>
        ]}
        centered
        width={520}
      >
        <div style={{ padding: "8px 0" }}>
          <div style={{
            fontSize: "17px",
            fontWeight: "600",
            color: "#1f2937",
            lineHeight: "1.6",
            marginBottom: "12px"
          }}>
            {infoModal.message}
          </div>
          
          <div style={{
            fontSize: "14px",
            color: "#6b7280",
            lineHeight: "1.5",
            padding: "16px",
            background: "rgba(59, 130, 246, 0.05)",
            borderRadius: "16px",
            border: "1px solid rgba(59, 130, 246, 0.1)"
          }}>
            Your session has been updated to reflect the new registry selection. Please re-verify your credentials.
          </div>
        </div>
      </Modal>

      {/* Professional Warning Modal */}
      <Modal
        title={
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "12px",
            fontSize: "20px",
            fontWeight: "800",
            color: "#f59e0b"
          }}>
            <ExclamationCircleOutlined style={{ fontSize: "24px" }} />
            {warningModal.title}
          </div>
        }
        open={warningModal.visible}
        onCancel={() => setWarningModal({ visible: false, title: "", message: "" })}
        footer={[
          <Button
            key="ok"
            type="primary"
            onClick={() => setWarningModal({ visible: false, title: "", message: "" })}
            className={buttonStyles.verifyButton}
            style={{ 
              background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
              boxShadow: "0 8px 24px rgba(245, 158, 11, 0.25)",
              minWidth: "120px",
              height: "46px"
            }}
          >
            I'll fix it
          </Button>
        ]}
        centered
        width={520}
      >
        <div style={{ padding: "8px 0" }}>
          <div style={{
            fontSize: "17px",
            fontWeight: "600",
            color: "#1f2937",
            lineHeight: "1.6",
            marginBottom: "12px"
          }}>
            {warningModal.message}
          </div>
          
          <div style={{
            fontSize: "14px",
            color: "#6b7280",
            lineHeight: "1.5",
            padding: "16px",
            background: "rgba(245, 158, 11, 0.05)",
            borderRadius: "16px",
            border: "1px solid rgba(245, 158, 11, 0.1)"
          }}>
            Some required information is missing. Please complete all highlighted fields to continue.
          </div>
        </div>
      </Modal>
    </section>
  );
};

export default CreditRegistry;