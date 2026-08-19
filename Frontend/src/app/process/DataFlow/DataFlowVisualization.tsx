"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Card, Tag, Progress, Tooltip, Spin, Button } from "antd";
import {
  ExperimentOutlined,
  ThunderboltOutlined,
  DatabaseOutlined,
  FileProtectOutlined,
  RiseOutlined,
  FallOutlined,
  SafetyCertificateOutlined,
  CheckCircleFilled,
  ClockCircleFilled,
  WarningFilled,
  ArrowRightOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { useAppContext } from "../../../context/AppContext";
import { getManualInput } from "@/app/services/api/uploadCSV";
import styles from "./DataFlowVisualization.module.css";

interface ReportRow {
  calculation_step: string;
  calculated_value: string;
  unit: string;
  formula_used: string;
}

const DataFlowVisualization: React.FC = () => {
  const { setCurrent } = useAppContext();
  const [loading, setLoading] = useState(true);
  const [lcaData, setLcaData] = useState<any[]>([]);
  const [reportRows, setReportRows] = useState<ReportRow[]>([]);
  const [registry, setRegistry] = useState<string>("isometric");
  const [projectName, setProjectName] = useState<string>("");

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    try {
      const reg = localStorage.getItem("selectedRegistry") || "isometric";
      setRegistry(reg.toLowerCase());
      setProjectName(localStorage.getItem("projectname") || "Project");

      // 1. Load LCA entries from all localStorage keys
      try {
        const keys = Object.keys(localStorage).filter((k) => k.startsWith("lca_entries_"));
        let entries: any[] = [];
        for (const key of keys) {
          const raw = localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) entries.push(...parsed);
          }
        }
        setLcaData(entries);
      } catch { /* ignore */ }

      // 2. Try to load persisted report data first (saved by Report Generation)
      let rows: ReportRow[] = [];
      try {
        const cached = localStorage.getItem("dataflow_reportdata");
        if (cached) {
          rows = JSON.parse(cached);
        }
      } catch { /* ignore */ }

      // 3. If no cached data, compute from measurements (same as Report Generation)
      if (!rows || rows.length === 0) {
        try {
          const liveRaw = localStorage.getItem("liveIntelligentParams");
          let measurements: any[] = [];

          if (liveRaw) {
            const parsed = JSON.parse(liveRaw);
            const subprojectId = localStorage.getItem("selectedSubprojectId") || "";
            const entry = parsed?.[subprojectId];
            if (entry?.rows) measurements = entry.rows;
          }

          if (measurements.length === 0) {
            measurements = await getManualInput();
          }

          if (measurements && measurements.length > 0) {
            rows = computeReportFromMeasurements(measurements, reg);
          }
        } catch (err) {
          console.warn("[DataFlow] Could not fetch measurements:", err);
        }
      }

      setReportRows(rows);
    } finally {
      setLoading(false);
    }
  };

  const computeReportFromMeasurements = (measurements: any[], reg: string): ReportRow[] => {
    const findValue = (paramName: string, ...aliases: string[]): number => {
      const allNames = [paramName, ...aliases].map((n) => n.toLowerCase());
      for (const m of measurements) {
        const key = (m.PARAMETER || m.parameter || m.name || "").toLowerCase();
        if (allNames.includes(key)) {
          return parseFloat(m.VALUE ?? m.value ?? 0) || 0;
        }
      }
      return 0;
    };

    const isIso = reg?.toLowerCase() === "isometric" || reg?.toLowerCase() === "iso";

    const m_fluid = findValue("m_fluid", "mass_fluid", "fluid_mass");
    const C_mean_inj = findValue("C_mean_inj", "co2_concentration") || 1.0;
    let co2_removed = findValue("co2_removed", "CO2_captured", "co2_captured", "C_injected");
    if (co2_removed === 0 && m_fluid > 0) co2_removed = m_fluid * C_mean_inj;

    const co2e_energy = findValue("CO2e_Energy", "E_capture", "energy_emissions");
    const co2e_transport = findValue("CO2e_Transportation", "E_transport");
    const co2e_embodied = findValue("CO2e_Embodied", "E_ECO");
    const co2e_leakage = findValue("CO2e_Leakage", "E_leakage");
    const co2e_misc = findValue("CO2e_Misc", "E_MA");

    // Get LCA total from lca entries
    let lcaTotal = 0;
    try {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith("lca_entries_"));
      for (const key of keys) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            lcaTotal += parsed.reduce((s: number, e: any) => s + (parseFloat(e.calculatedValue || e.value || 0)), 0);
          }
        }
      }
    } catch { /* ignore */ }

    let total_emissions = findValue("total_emissions", "E_project");
    if (total_emissions === 0 && lcaTotal > 0) total_emissions = lcaTotal;
    if (total_emissions === 0) total_emissions = co2e_energy + co2e_transport + co2e_embodied + co2e_leakage + co2e_misc;

    const e_released = findValue("E_released", "e_released");
    let net_co2_removal = findValue("net_co2_removal", "NCR");
    if (net_co2_removal === 0 && co2_removed > 0) net_co2_removal = co2_removed - (e_released + total_emissions);

    let efficiency = findValue("net_removal_efficiency");
    if (efficiency === 0 && co2_removed > 0) efficiency = (net_co2_removal / co2_removed) * 100;

    return [
      { calculation_step: "GROSS CO2 CAPTURE", calculated_value: co2_removed.toFixed(4), unit: "tCO2", formula_used: "" },
      { calculation_step: "TOTAL LIFECYCLE EMISSIONS", calculated_value: total_emissions.toFixed(4), unit: "tCO2e", formula_used: "" },
      { calculation_step: "NET CO2 REMOVAL", calculated_value: net_co2_removal.toFixed(4), unit: "tCO2", formula_used: "" },
      { calculation_step: "NET REMOVAL EFFICIENCY", calculated_value: efficiency.toFixed(2), unit: "percent", formula_used: "" },
    ];
  };

  const findRow = (keyword: string): number => {
    const row = reportRows.find((r) => r.calculation_step?.toUpperCase().includes(keyword.toUpperCase()));
    return parseFloat(row?.calculated_value || "0") || 0;
  };

  const lcaTotalEmissions = useMemo(
    () => lcaData.reduce((sum, e) => sum + (parseFloat(e.calculatedValue || e.value || 0)), 0),
    [lcaData]
  );

  const grossRemoval = useMemo(() => findRow("GROSS"), [reportRows]);
  const totalEmissions = useMemo(() => findRow("LIFECYCLE") || findRow("TOTAL") || lcaTotalEmissions, [reportRows, lcaTotalEmissions]);
  const netRemoval = useMemo(() => findRow("NET CO2"), [reportRows]);
  const efficiency = useMemo(() => findRow("EFFICIENCY"), [reportRows]);

  const bufferRate = registry === "puro" ? 10 : 5;
  const bufferPool = netRemoval * (bufferRate / 100);
  const netCredits = netRemoval - bufferPool;
  const leakageRate = totalEmissions > 0 && grossRemoval > 0 ? ((totalEmissions / grossRemoval) * 100) : 0;

  const lcaCategoryBreakdown = useMemo(() => {
    const cats: Record<string, number> = {};
    for (const e of lcaData) {
      const cat = e.category || "Other";
      cats[cat] = (cats[cat] || 0) + parseFloat(e.calculatedValue || e.value || 0);
    }
    return cats;
  }, [lcaData]);

  const hasLca = lcaData.length > 0;
  const hasCalc = reportRows.length > 0;
  const hasGross = grossRemoval > 0;

  // Data completeness scoring
  const completenessItems = [
    { label: "LCA Data", done: hasLca },
    { label: "Emissions Calculated", done: totalEmissions > 0 },
    { label: "Gross Removal", done: hasGross },
    { label: "Net Removal", done: netRemoval > 0 },
    { label: "Buffer Pool", done: bufferPool > 0 },
    { label: "Registry Selected", done: !!registry },
    { label: "Efficiency Calculated", done: efficiency > 0 },
  ];
  const completenessScore = Math.round(
    (completenessItems.filter((i) => i.done).length / completenessItems.length) * 100
  );

  const fmt = (v: number, decimals = 2) => {
    if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(decimals)}k`;
    return v.toFixed(decimals);
  };

  if (loading) {
    return (
      <div className={styles.loadingContainer}>
        <Spin size="large" />
        <p>Loading data flow...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.headerIcon}>
            <DatabaseOutlined />
          </div>
          <div>
            <h1 className={styles.headerTitle}>Data Injection Flow</h1>
            <p className={styles.headerSubtitle}>
              {registry === "puro" ? "PURO" : "Isometric"} Protocol &bull; {projectName}
            </p>
          </div>
        </div>
        <div className={styles.headerRight}>
          <p className={styles.headerKpiLabel}>Net Credits</p>
          <h2 className={styles.headerKpiValue}>{fmt(netCredits, 2)} <span>tCO₂e</span></h2>
        </div>
      </div>

      {/* Main Flow Grid */}
      <div className={styles.flowGrid}>
        {/* ═══ LEFT COLUMN: Data Sources ═══ */}
        <div className={styles.sourceColumn}>
          {/* LCA Node */}
          <div className={styles.sourceNode}>
            <div className={styles.nodeHeader}>
              <div className={styles.nodeIcon} style={{ background: "rgba(223, 118, 38, 0.15)", color: "#df7626" }}>
                <ExperimentOutlined />
              </div>
              <div>
                <h3>Life Cycle Assessment</h3>
                <p>LCA Data Collection</p>
              </div>
            </div>
            <div className={styles.nodeProgress}>
              <Progress
                percent={hasLca ? 100 : 0}
                size="small"
                strokeColor="#df7626"
                format={() => hasLca ? "Done" : "Pending"}
              />
            </div>
            {hasLca && (
              <div className={styles.nodeMeta}>
                <Tag color="orange">{lcaData.length} entries</Tag>
                <span className={styles.metaValue}>{fmt(lcaTotalEmissions)} tCO₂e</span>
              </div>
            )}
          </div>

          {/* Connector */}
          <div className={styles.connector}><div className={styles.connectorLine} /><div className={styles.connectorDot} /></div>

          {/* Project Emissions Node */}
          <div className={styles.sourceNode}>
            <div className={styles.nodeHeader}>
              <div className={styles.nodeIcon} style={{ background: "rgba(139, 92, 246, 0.15)", color: "#8b5cf6" }}>
                <ThunderboltOutlined />
              </div>
              <div>
                <h3>Project Emissions</h3>
                <p>Scope 1, 2, 3</p>
              </div>
            </div>
            <div className={styles.nodeProgress}>
              <Progress
                percent={totalEmissions > 0 ? 100 : 0}
                size="small"
                strokeColor="#8b5cf6"
                format={() => totalEmissions > 0 ? "Done" : "Pending"}
              />
            </div>
            {Object.keys(lcaCategoryBreakdown).length > 0 && (
              <div className={styles.categoryBreakdown}>
                {Object.entries(lcaCategoryBreakdown).slice(0, 4).map(([cat, val]) => (
                  <div key={cat} className={styles.categoryRow}>
                    <span className={styles.categoryLabel}>{cat}</span>
                    <span className={styles.categoryValue}>{fmt(val)} tCO₂e</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Connector */}
          <div className={styles.connector}><div className={styles.connectorLine} /><div className={styles.connectorDot} /></div>

          {/* Removal Data Node */}
          <div className={styles.sourceNode}>
            <div className={styles.nodeHeader}>
              <div className={styles.nodeIcon} style={{ background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                <DatabaseOutlined />
              </div>
              <div>
                <h3>Removal Data</h3>
                <p>Sensor &amp; Lab Data</p>
              </div>
            </div>
            <div className={styles.nodeProgress}>
              <Progress
                percent={hasGross ? 100 : hasCalc ? 78 : 0}
                size="small"
                strokeColor="#10b981"
                format={(p) => p === 100 ? "Done" : `${p}%`}
              />
            </div>
            {hasGross && (
              <div className={styles.nodeMeta}>
                <Tag color="green">Captured</Tag>
                <span className={styles.metaValue}>{fmt(grossRemoval)} tCO₂</span>
              </div>
            )}
          </div>

          {/* Connector */}
          <div className={styles.connector}><div className={styles.connectorLine} /><div className={styles.connectorDot} /></div>

          {/* GHG Statements Node */}
          <div className={styles.sourceNode}>
            <div className={styles.nodeHeader}>
              <div className={styles.nodeIcon} style={{ background: "rgba(59, 130, 246, 0.15)", color: "#3b82f6" }}>
                <FileProtectOutlined />
              </div>
              <div>
                <h3>GHG Statements</h3>
                <p>Declarations</p>
              </div>
            </div>
            <div className={styles.nodeProgress}>
              <Progress
                percent={hasCalc ? 100 : 0}
                size="small"
                strokeColor="#3b82f6"
                format={() => hasCalc ? "Done" : "Pending"}
              />
            </div>
          </div>
        </div>

        {/* ═══ Flow Lines (visual) ═══ */}
        <div className={styles.flowLines}>
          <svg width="100%" height="100%" viewBox="0 0 80 700" preserveAspectRatio="none">
            <defs>
              <linearGradient id="flowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#df7626" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#df7626" stopOpacity="0.2" />
              </linearGradient>
            </defs>
            {[100, 250, 420, 570].map((y, i) => (
              <g key={i}>
                <line x1="0" y1={y} x2="80" y2={y + (i % 2 === 0 ? 30 : -30)} stroke="url(#flowGrad)" strokeWidth="2" strokeDasharray="6 4" />
                <circle cx="0" cy={y} r="4" fill="#df7626" />
                <circle cx="80" cy={y + (i % 2 === 0 ? 30 : -30)} r="4" fill="#df7626" opacity="0.5" />
              </g>
            ))}
          </svg>
        </div>

        {/* ═══ CENTER COLUMN: Calculations ═══ */}
        <div className={styles.calcColumn}>
          {/* Gross Removal */}
          <div className={styles.calcCard}>
            <div className={styles.calcHeader}>
              <RiseOutlined style={{ color: "#10b981" }} />
              <h3>Gross Removal</h3>
              <Tooltip title="CO₂ captured/removed before deductions">
                <CheckCircleFilled style={{ color: hasGross ? "#10b981" : "#64748b", fontSize: 14 }} />
              </Tooltip>
            </div>
            <p className={styles.calcSubtitle}>Metric (Input) &bull; Sum</p>
            <div className={styles.calcMetrics}>
              <div className={styles.metricBox}>
                <span className={styles.metricPeriod}>Total</span>
                <span className={styles.metricValue}>{fmt(grossRemoval)}</span>
                <span className={styles.metricUnit}>tCO₂</span>
              </div>
            </div>
          </div>

          {/* Total Emissions */}
          <div className={styles.calcCard}>
            <div className={styles.calcHeader}>
              <FallOutlined style={{ color: "#ef4444" }} />
              <h3>Total Emissions</h3>
              <Tooltip title="Sum of all lifecycle emissions">
                <CheckCircleFilled style={{ color: totalEmissions > 0 ? "#10b981" : "#64748b", fontSize: 14 }} />
              </Tooltip>
            </div>
            <p className={styles.calcSubtitle}>Metric (Input) &bull; Sum</p>
            <div className={styles.calcMetrics}>
              <div className={styles.metricBox}>
                <span className={styles.metricPeriod}>LCA Total</span>
                <span className={styles.metricValue}>{fmt(totalEmissions)}</span>
                <span className={styles.metricUnit}>tCO₂e</span>
              </div>
            </div>
          </div>

          {/* Leakage */}
          <div className={styles.calcCard}>
            <div className={styles.calcHeader}>
              <WarningFilled style={{ color: "#f59e0b" }} />
              <h3>Leakage Deduction</h3>
              <Tooltip title="Emissions as percentage of gross removal">
                <CheckCircleFilled style={{ color: leakageRate > 0 ? "#10b981" : "#64748b", fontSize: 14 }} />
              </Tooltip>
            </div>
            <p className={styles.calcSubtitle}>Metric (Calculated) &bull; Ratio</p>
            <div className={styles.calcMetrics}>
              <div className={styles.metricBox}>
                <span className={styles.metricPeriod}>Rate</span>
                <span className={styles.metricValue}>{leakageRate.toFixed(1)}%</span>
              </div>
              <div className={styles.metricBox}>
                <span className={styles.metricPeriod}>Amount</span>
                <span className={styles.metricValue}>{fmt(totalEmissions)}</span>
                <span className={styles.metricUnit}>tCO₂e</span>
              </div>
            </div>
          </div>

          {/* Buffer Pool */}
          <div className={styles.calcCard}>
            <div className={styles.calcHeader}>
              <SafetyCertificateOutlined style={{ color: "#3b82f6" }} />
              <h3>Buffer Pool</h3>
              <Tooltip title={`${bufferRate}% withheld for permanence guarantee`}>
                <CheckCircleFilled style={{ color: bufferPool > 0 ? "#10b981" : "#64748b", fontSize: 14 }} />
              </Tooltip>
            </div>
            <p className={styles.calcSubtitle}>Metric (Calculated) &bull; {bufferRate}%</p>
            <div className={styles.calcMetrics}>
              <div className={styles.metricBox}>
                <span className={styles.metricPeriod}>Rate</span>
                <span className={styles.metricValue}>{bufferRate}%</span>
              </div>
              <div className={styles.metricBox}>
                <span className={styles.metricPeriod}>Amount</span>
                <span className={styles.metricValue}>{fmt(bufferPool)}</span>
                <span className={styles.metricUnit}>tCO₂</span>
              </div>
            </div>
          </div>
        </div>

        {/* ═══ Flow Lines Right ═══ */}
        <div className={styles.flowLines}>
          <svg width="100%" height="100%" viewBox="0 0 80 700" preserveAspectRatio="none">
            {[150, 400].map((y, i) => (
              <g key={i}>
                <path d={`M0,${y} Q40,${y + 50} 80,${y + (i === 0 ? 60 : -60)}`} stroke="#df7626" strokeWidth="2" fill="none" strokeDasharray="6 4" opacity="0.5" />
                <circle cx="80" cy={y + (i === 0 ? 60 : -60)} r="4" fill="#df7626" opacity="0.5" />
              </g>
            ))}
            {/* Correlation badges */}
            <g transform="translate(30, 180)">
              <rect x="-16" y="-10" width="32" height="20" rx="10" fill={efficiency > 90 ? "#10b981" : efficiency > 70 ? "#f59e0b" : "#ef4444"} />
              <text x="0" y="5" textAnchor="middle" fill="white" fontSize="10" fontWeight="bold">{efficiency > 0 ? (efficiency / 100).toFixed(2) : "—"}</text>
            </g>
          </svg>
        </div>

        {/* ═══ RIGHT COLUMN: Results ═══ */}
        <div className={styles.resultColumn}>
          {/* Net Credits */}
          <div className={styles.resultCard}>
            <h3>Net Credits</h3>
            <p className={styles.resultSubtitle}>Metric (KPI) &bull; Final</p>
            <div className={styles.resultKpi}>
              <span className={styles.kpiValue}>{fmt(netCredits, 2)}</span>
              <span className={styles.kpiUnit}>tCO₂e</span>
            </div>
            <div className={styles.resultFormula}>
              {fmt(grossRemoval)} − {fmt(totalEmissions)} − {fmt(bufferPool)} = {fmt(netCredits)}
            </div>
            <div className={styles.resultTag}>
              <Tag color={registry === "puro" ? "blue" : "orange"}>
                {registry === "puro" ? "PURO CORC" : "Isometric Credit"}
              </Tag>
            </div>
          </div>

          {/* Verification Score */}
          <div className={styles.resultCard}>
            <h3>Verification Score</h3>
            <p className={styles.resultSubtitle}>Metric (KPI) &bull; Completeness</p>
            <div className={styles.verificationScore}>
              <Progress
                type="circle"
                percent={completenessScore}
                size={90}
                strokeColor={completenessScore >= 80 ? "#10b981" : completenessScore >= 50 ? "#f59e0b" : "#ef4444"}
                format={(p) => <span className={styles.circlePercent}>{p}%</span>}
              />
            </div>
            <div className={styles.verificationItems}>
              {completenessItems.map((item) => (
                <div key={item.label} className={styles.verificationRow}>
                  {item.done ? (
                    <CheckCircleFilled style={{ color: "#10b981", fontSize: 12 }} />
                  ) : (
                    <ClockCircleFilled style={{ color: "#94a3b8", fontSize: 12 }} />
                  )}
                  <span className={item.done ? styles.itemDone : styles.itemPending}>{item.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Efficiency */}
          <div className={styles.resultCard}>
            <h3>Removal Efficiency</h3>
            <p className={styles.resultSubtitle}>Net / Gross &bull; Percentage</p>
            <div className={styles.resultKpi}>
              <span className={styles.kpiValue}>{efficiency.toFixed(1)}</span>
              <span className={styles.kpiUnit}>%</span>
            </div>
            <Progress
              percent={Math.min(efficiency, 100)}
              strokeColor={efficiency > 90 ? "#10b981" : efficiency > 70 ? "#f59e0b" : "#ef4444"}
              showInfo={false}
              size="small"
            />
          </div>
        </div>
      </div>

      {registry === "isometric" && (
        <div style={{ textAlign: "center", marginTop: 32 }}>
          <Button
            type="primary"
            size="large"
            icon={<RightOutlined />}
            onClick={() => setCurrent(10)}
            style={{
              borderRadius: 12,
              padding: "0 48px",
              height: 56,
              background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
              border: "none",
              fontWeight: 700,
              fontSize: 16,
              minWidth: 300,
            }}
          >
            Proceed to Dashboard & Status
          </Button>
        </div>
      )}
    </div>
  );
};

export default DataFlowVisualization;
