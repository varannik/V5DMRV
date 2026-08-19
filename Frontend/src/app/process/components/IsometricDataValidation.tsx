"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Card,
  Typography,
  Tag,
  Table,
  Collapse,
  Badge,
  Row,
  Col,
  Tooltip,
  Alert,
  Button,
  Tabs,
  message,
} from "antd";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  WarningOutlined,
  SyncOutlined,
  DatabaseOutlined,
  ExperimentOutlined,
  CloudServerOutlined,
  SafetyOutlined,
  DashboardOutlined,
  InfoCircleOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { useAppContext } from "@/context/AppContext";
import { pullIsometricLCATemplate, getExistingProjectEmissions } from "@/app/services/api/isometricAPI";
import PermanenceMonitoring from "../Permanence/PermanenceMonitoring";

const { Title, Text } = Typography;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ParamRow {
  PARAMETER?: string;
  parameter?: string;
  VALUE?: any;
  value?: any;
  UNIT?: string;
  unit?: string;
  SOURCE?: string;
  source?: string;
  DATA_CATEGORY?: string;
  TIMESTAMP?: string;
  calculationMethod?: string;
  METADATA?: string;
  metadata?: any;
  confidence?: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const src = (r: ParamRow) => (r.SOURCE || r.source || "").toUpperCase();
const param = (r: ParamRow) => r.PARAMETER || r.parameter || "";
const val = (r: ParamRow): number => parseFloat(r.VALUE ?? r.value ?? 0) || 0;
const unit = (r: ParamRow) => r.UNIT || r.unit || "";
const ts = (r: ParamRow) => r.TIMESTAMP || "";

const fmtNum = (n: number, d = 4) =>
  n === 0 ? "0" : n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

const fmtEmission = (tonnes: number) => {
  const abs = Math.abs(tonnes);
  if (abs === 0) {
    return { value: "0.0000", unit: "tCO2e" };
  }
  if (abs < 0.001) {
    return { value: fmtNum(tonnes * 1000, 4), unit: "kgCO2e" };
  }
  if (abs < 0.01) {
    return { value: fmtNum(tonnes, 6), unit: "tCO2e" };
  }
  return { value: fmtNum(tonnes, 4), unit: "tCO2e" };
};

const fmtDate = (iso: string) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return iso;
  }
};

const getRemovalDateMs = (removal: any): number => {
  const completed = removal?.completedOn || removal?.completed_on || removal?.end || '';
  const started = removal?.startedOn || removal?.started_on || removal?.start || '';
  const completedMs = completed ? Date.parse(String(completed)) : NaN;
  if (!Number.isNaN(completedMs)) return completedMs;
  const startedMs = started ? Date.parse(String(started)) : NaN;
  if (!Number.isNaN(startedMs)) return startedMs;
  return -1;
};

const selectLatestRemoval = (removals: any[]): any | null => {
  if (!Array.isArray(removals) || removals.length === 0) return null;
  const sorted = [...removals].sort((a: any, b: any) => {
    const dateDiff = getRemovalDateMs(b) - getRemovalDateMs(a);
    if (dateDiff !== 0) return dateDiff;
    return String(b?.id || '').localeCompare(String(a?.id || ''));
  });
  return sorted[0] || null;
};

const detectColumn = (sample: any, candidates: string[]): string | null => {
  if (!sample || typeof sample !== "object") return null;
  for (const c of candidates) {
    if (sample[c] !== undefined) return c;
  }
  return null;
};

const isIsoTemplate = (r: ParamRow) => {
  const method = (r.calculationMethod || "").toLowerCase();
  const meta = r.METADATA || r.metadata || "";
  return (
    method.includes("isometric") ||
    (typeof meta === "string" && meta.includes("isometricTemplate"))
  );
};

// Credit pricing
const CREDIT_PRICE = { min: 100, avg: 125, max: 150 };

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
const IsometricDataValidation: React.FC = () => {
  const { current, setCurrent } = useAppContext();
  const [rows, setRows] = useState<ParamRow[]>([]);
  const [messageApi, ctx] = message.useMessage();

  // MinRV-invented parameter names that do NOT come from Isometric templates.
  // These are stale legacy entries that should be excluded in Isometric mode.
  const MINRV_SCHEMA_PARAMS = new Set([
    "E_released", "CO2e_Energy", "CO2e_Transportation", "CO2e_Embodied",
    "CO2e_Misc", "CO2e_Leakage", "CO2e_Replacement", "CO2e_EOR",
    "CO2e_Reinjection", "CO2e_Counterfactual", "CO2e_Transportation_Book_Claim",
  ]);

  // ── Load rows from localStorage & listen for updates ───────────────
  const loadRows = useCallback(() => {
    try {
      const raw = localStorage.getItem("liveIntelligentParams");
      const cleaned: ParamRow[] = [];
      if (raw) {
        const parsed = JSON.parse(raw);
        const allRows: ParamRow[] = parsed.rows || [];
        for (const r of allRows) {
          const s = (r.SOURCE || r.source || "").toUpperCase();
          if (s === "LCA_CALCULATION") {
            const p = r.PARAMETER || r.parameter || "";
            if (MINRV_SCHEMA_PARAMS.has(p)) continue;
          }
          cleaned.push(r);
        }
      }

      // Fallback: inject m_fluid from cachedS3DataForCalculation if not already present
      if (!cleaned.find((r) => param(r).toLowerCase() === "m_fluid")) {
        try {
          const s3 = localStorage.getItem("cachedS3DataForCalculation");
          if (s3) {
            const parsed = JSON.parse(s3);
            let tonnes = parsed.totalMassTonnes || (parsed.totalMass ? parsed.totalMass / 1000 : 0);

            // Compute from raw S3 data rows if explicit total is missing
            if (!tonnes && parsed.data?.length > 0) {
              const rows = parsed.data;
              const mFluidCol = Object.keys(rows[0]).find((k) => k.toLowerCase() === "m_fluid" || k.toLowerCase() === "mass_flow");
              if (mFluidCol) {
                const totalKg = rows.reduce((sum: number, r: any) => sum + (parseFloat(r[mFluidCol]) || 0), 0);
                tonnes = totalKg / 1000;
              }
            }

            if (tonnes > 0) {
              cleaned.push({
                PARAMETER: "m_fluid",
                VALUE: tonnes,
                SOURCE: "MONITORING",
                UNIT: "tonnes",
                METADATA: JSON.stringify({ timeSpanHours: parsed.recordCount || 0 }),
              } as ParamRow);
            }
          }
        } catch { /* ignore */ }
      }

      setRows(cleaned);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadRows();
    const handler = () => loadRows();
    window.addEventListener("lcaDataUpdated", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("lcaDataUpdated", handler);
      window.removeEventListener("storage", handler);
    };
  }, [loadRows]);

  // ── Auto-sync: always fetch fresh LCA + PE data on mount/refresh ──────
  const [autoSyncDone, setAutoSyncDone] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const runAutoSync = useCallback(async () => {
    const isConnected = localStorage.getItem("isometricConnected") === "true";
    const isoProjectId = localStorage.getItem("isometricProjectId") || "";
    if (!isConnected || !isoProjectId) {
      return;
    }

    setIsSyncing(true);
    const timestamp = new Date().toISOString();

    // Collect all new rows, then merge once at the end (avoids race conditions)
    let lcaAndIsoRows: ParamRow[] = [];
    let peNewRows: ParamRow[] = [];

    const BLUEPRINT_FORMULAS: Record<string, (v: Record<string, number>) => number> = {
      electricity_ratio_based_emissions: (v) => v.carbon_intensity * v.energy * v.mass_feedstock,
      grid_electricity_use: (v) => v.electricity_use * v.grid_carbon_intensity,
      specific_volume_based_emissions: (v) => v.emissions_factor * v.volume_material_per_mass * v.feedstock_mass * 1000,
      transport: (v) => v.carbon_intensity * v.distance * v.mass / 1_000_000,
      fuel_usage_by_volume: (v) => v.fuel_combustion_carbon_intensity * v.volume_of_fuel,
      off_platform_sequestration: (v) => v.off_platform_sequestration,
      mass_based_ci_emissions: (v) => v.carbon_intensity * v.mass,
      distance_based_ci_emissions: (v) => v.carbon_intensity * v.distance,
    };

    // 1) Fetch LCA template + removals from Isometric
    try {
      const res = await pullIsometricLCATemplate(isoProjectId);
      if (res?.success && res.data) {
        const data = res.data;
        const removals = data.removals || [];
        const best = selectLatestRemoval(removals);
        const netKg = best ? (best.co2eNetRemovedKg || 0) : 0;
        const noDiscKg = best ? (best.co2eNetRemovedWithoutDiscountKg || 0) : 0;
        const selectedRemovalMeta = {
          selectionStrategy: 'latest_vintage',
          selectedRemovalId: best?.id || null,
          selectedVintageStart: best?.startedOn || null,
          selectedVintageEnd: best?.completedOn || null,
        };

        lcaAndIsoRows.push(
          { PARAMETER: "isometric_net_removal_kg", VALUE: netKg, UNIT: "kg", SOURCE: "ISOMETRIC_REMOVAL", DATA_CATEGORY: "Net Removal", TIMESTAMP: timestamp, confidence: 1.0, METADATA: JSON.stringify({ valueSource: "isometric_api", displayUnitHint: "kg", ...selectedRemovalMeta }) } as any,
          { PARAMETER: "isometric_net_removal_tonnes", VALUE: netKg / 1000, UNIT: "tCO2", SOURCE: "ISOMETRIC_REMOVAL", DATA_CATEGORY: "Net Removal", TIMESTAMP: timestamp, confidence: 1.0, METADATA: JSON.stringify({ valueSource: "isometric_api", displayUnitHint: "tCO2", ...selectedRemovalMeta }) } as any,
          { PARAMETER: "isometric_net_removal_no_discount_kg", VALUE: noDiscKg, UNIT: "kg", SOURCE: "ISOMETRIC_REMOVAL", DATA_CATEGORY: "Net Removal", TIMESTAMP: timestamp, confidence: 1.0, METADATA: JSON.stringify({ valueSource: "isometric_api", displayUnitHint: "kg", ...selectedRemovalMeta }) } as any,
          { PARAMETER: "isometric_net_removal_no_discount_tonnes", VALUE: noDiscKg / 1000, UNIT: "tCO2", SOURCE: "ISOMETRIC_REMOVAL", DATA_CATEGORY: "Net Removal", TIMESTAMP: timestamp, confidence: 1.0, METADATA: JSON.stringify({ valueSource: "isometric_api", displayUnitHint: "tCO2", ...selectedRemovalMeta }) } as any,
        );
        if (best?.startedOn) lcaAndIsoRows.push({ PARAMETER: "isometric_removal_vintage_start", VALUE: best.startedOn, UNIT: "", SOURCE: "ISOMETRIC_REMOVAL", DATA_CATEGORY: "Vintage", TIMESTAMP: timestamp, confidence: 1.0, METADATA: JSON.stringify({ valueSource: "isometric_api", ...selectedRemovalMeta }) } as any);
        if (best?.completedOn) lcaAndIsoRows.push({ PARAMETER: "isometric_removal_vintage_end", VALUE: best.completedOn, UNIT: "", SOURCE: "ISOMETRIC_REMOVAL", DATA_CATEGORY: "Vintage", TIMESTAMP: timestamp, confidence: 1.0, METADATA: JSON.stringify({ valueSource: "isometric_api", ...selectedRemovalMeta }) } as any);

        // LCA component emissions — one row per template component
        // Read user-entered template input values from localStorage for local estimate
        let savedInputs: Record<string, number | null> = {};
        try {
          const raw = localStorage.getItem(`lcaTemplateInputValues:${isoProjectId}`);
          if (raw) savedInputs = JSON.parse(raw);
        } catch { /* ignore */ }

        const feEstimateMap = new Map<string, number>();
        for (const tmpl of (data.templates || [])) {
          for (const group of (tmpl.groups || [])) {
            for (const comp of (group.components || [])) {
              const formula = BLUEPRINT_FORMULAS[comp?.blueprintKey];
              if (!formula) continue;
              const vals: Record<string, number> = {};
              let complete = true;
              for (const inp of (comp?.inputs || [])) {
                const key = inp.inputKey || inp.input_key;
                const mag = savedInputs[`${comp.id}_${key}`] ?? inp.currentValue?.magnitude ?? null;
                if (mag == null || isNaN(Number(mag))) { complete = false; break; }
                vals[key] = Number(mag);
              }
              if (!complete) continue;
              try {
                const result = formula(vals);
                if (Number.isFinite(result)) feEstimateMap.set(comp.id, result);
              } catch { /* ignore */ }
            }
          }
        }

        const byRtc = new Map<string, any>();
        for (const comp of (data.existingComponents || [])) {
          const rtcId = comp?.removalTemplateComponentId;
          if (!rtcId) continue;
          const existing = byRtc.get(rtcId);
          if (!existing) {
            byRtc.set(rtcId, comp);
            continue;
          }
          if ((existing?.co2eKg == null || Number.isNaN(Number(existing?.co2eKg))) && comp?.co2eKg != null) {
            byRtc.set(rtcId, comp);
          }
        }
        const allComps = Array.from(byRtc.values());
        for (const c of allComps) {
          const feEst = feEstimateMap.get(c.removalTemplateComponentId) ?? null;
          const effectiveKg = c.co2eKg ?? c.localEstimateKg ?? feEst;
          const isApi = c.co2eKg != null;
          const isEstimate = !isApi && effectiveKg != null;
          lcaAndIsoRows.push({
            PARAMETER: c.displayName || c.blueprintKey,
            VALUE: effectiveKg != null ? effectiveKg / 1000 : 0,
            UNIT: "tCO2e",
            DATA_CATEGORY: "LCA Emissions",
            SOURCE: "LCA_CALCULATION",
            confidence: isApi ? 1.0 : isEstimate ? 0.8 : 0.5,
            calculationMethod: isApi ? "Isometric Template LCA" : isEstimate ? "Local estimate from inputs" : "Pending Isometric calculation",
            TIMESTAMP: timestamp,
            METADATA: JSON.stringify({ valueSource: isApi ? "isometric_api" : isEstimate ? "local_estimate" : "pending_isometric", displayUnitHint: "tCO2e", componentId: c.id || null, co2eKg: c.co2eKg, localEstimateKg: effectiveKg }),
          } as any);
        }
      }
    } catch (err) {
      console.warn("DQR auto-sync: LCA pull failed", err);
    }

    // 2) Fetch Project Emissions from Isometric, with localStorage fallback
    try {
      const peRes = await getExistingProjectEmissions(isoProjectId);
      const comps = peRes?.data?.components || [];

      // Load saved PE data from PE page as fallback for any blueprint
      let savedPEMap = new Map<string, any>();
      try {
        const raw = localStorage.getItem(`peComponents:${isoProjectId}`);
        if (raw) {
          const saved = JSON.parse(raw);
          for (const sc of (saved.components || [])) {
            if (sc.id) savedPEMap.set(sc.id, sc);
            if (sc.blueprintKey) savedPEMap.set(sc.blueprintKey, sc);
          }
        }
      } catch { /* ignore */ }

      for (const c of comps) {
        let feEstKg: number | null = null;
        if (c.co2eKg == null && c.blueprintKey && BLUEPRINT_FORMULAS[c.blueprintKey]) {
          const formula = BLUEPRINT_FORMULAS[c.blueprintKey];
          const vals: Record<string, number> = {};
          let complete = true;
          for (const inp of (c.inputs || [])) {
            const key = (inp as any).inputKey || (inp as any).input_key;
            const mag = (inp as any).currentValue?.magnitude ?? null;
            if (mag == null || isNaN(Number(mag))) { complete = false; break; }
            vals[key] = Number(mag);
          }
          if (complete) {
            try {
              const result = formula(vals);
              if (Number.isFinite(result)) feEstKg = result;
            } catch { /* ignore */ }
          }
        }

        // Generic fallback: multiply all input magnitudes for unknown blueprints
        if (feEstKg == null && c.co2eKg == null) {
          const mags = (c.inputs || [])
            .map((inp: any) => (inp.currentValue?.magnitude))
            .filter((m: any): m is number => m != null && !isNaN(Number(m)))
            .map(Number);
          if (mags.length > 0 && mags.length === (c.inputs || []).length) {
            const product = mags.reduce((a: number, b: number) => a * b, 1);
            if (Number.isFinite(product)) feEstKg = product;
          }
        }

        // Fallback: check saved PE data from PE page for this component
        if (c.co2eKg == null && feEstKg == null && (c as any).localEstimateKg == null) {
          const saved = savedPEMap.get(c.id) || savedPEMap.get(c.blueprintKey);
          if (saved?.co2eKg != null) {
            feEstKg = saved.co2eKg;
          }
        }

        const effectiveKg = c.co2eKg ?? (c as any).localEstimateKg ?? feEstKg;
        const isApi = c.co2eKg != null;
        const isEstimate = !isApi && effectiveKg != null;
        const valueTonnes = effectiveKg != null ? effectiveKg / 1000 : 0;

        // Build input summary for components where we have no computed value
        const inputPairs = (c.inputs || []).map((inp: any) => {
          const key = inp.inputKey || inp.input_key || "?";
          const mag = inp.currentValue?.magnitude;
          return mag != null ? `${key}: ${mag}` : null;
        }).filter(Boolean);
        const inputSummary = inputPairs.length > 0 ? inputPairs.join(", ") : "";

        peNewRows.push({
          PARAMETER: (c.displayName || "").replace(/^PE:\s*/, ""),
          VALUE: valueTonnes,
          UNIT: "tCO2e",
          DATA_CATEGORY: "Project Emissions",
          SOURCE: "PROJECT_EMISSIONS",
          confidence: isApi ? 1.0 : isEstimate ? 0.8 : 0.5,
          calculationMethod: isApi ? "Isometric Project Emissions" : isEstimate ? "Local estimate from inputs" : `Configured (${inputSummary || "pending calculation"})`,
          TIMESTAMP: timestamp,
          METADATA: JSON.stringify({ valueSource: isApi ? "isometric_api" : isEstimate ? "local_estimate" : "pending_isometric", displayUnitHint: Math.abs(valueTonnes) < 0.001 && valueTonnes !== 0 ? "kgCO2e" : "tCO2e", componentId: c.id || null, blueprintKey: c.blueprintKey || null, co2eKg: c.co2eKg, localEstimateKg: effectiveKg, inputSummary }),
        } as any);
      }

      // If API returned no components but we have saved PE data, use saved data directly
      if (comps.length === 0 && savedPEMap.size > 0) {
        const seenKeys = new Set<string>();
        for (const [, sc] of savedPEMap) {
          const key = sc.id || sc.blueprintKey;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          const co2e = sc.co2eKg ?? (sc.localEstimateKg ?? null);
          const tonnes = co2e != null ? co2e / 1000 : 0;
          const inputPairs = (sc.inputs || []).map((inp: any) => {
            const k = inp.inputKey || inp.input_key || "?";
            const mag = inp.currentValue?.magnitude;
            return mag != null ? `${k}: ${mag}` : null;
          }).filter(Boolean);
          peNewRows.push({
            PARAMETER: (sc.displayName || "").replace(/^PE:\s*/, ""),
            VALUE: tonnes,
            UNIT: "tCO2e",
            DATA_CATEGORY: "Project Emissions",
            SOURCE: "PROJECT_EMISSIONS",
            confidence: co2e != null ? 0.8 : 0.5,
            calculationMethod: co2e != null ? "Saved PE data" : `Configured (${inputPairs.join(", ") || "pending calculation"})`,
            TIMESTAMP: timestamp,
            METADATA: JSON.stringify({ valueSource: "saved_pe_data", componentId: sc.id || null, blueprintKey: sc.blueprintKey || null }),
          } as any);
        }
      }
    } catch (err) {
      console.warn("DQR auto-sync: PE fetch failed", err);
    }

    // 3) Single atomic merge into localStorage (protect non-zero PE rows)
    if (lcaAndIsoRows.length > 0 || peNewRows.length > 0) {
      try {
        const cur = JSON.parse(localStorage.getItem("liveIntelligentParams") || '{"rows":[]}');
        const existingPERows = (cur.rows || []).filter(
          (r: any) => (r.SOURCE || r.source || "").toUpperCase() === "PROJECT_EMISSIONS"
        );
        const existingPESum = existingPERows.reduce((s: number, r: any) => s + (Number(r.VALUE) || 0), 0);
        const newPESum = peNewRows.reduce((s: number, r: any) => s + (Number(r.VALUE) || 0), 0);

        // Don't overwrite non-zero PE data with all-zero PE data
        const usePERows = (newPESum > 0 || existingPESum === 0 || peNewRows.length >= existingPERows.length)
          ? peNewRows
          : existingPERows;

        let kept = (cur.rows || []).filter((r: any) => {
          const s = (r.SOURCE || r.source || "").toUpperCase();
          if (lcaAndIsoRows.length > 0 && (s === "ISOMETRIC_REMOVAL" || s === "LCA_CALCULATION")) return false;
          if ((peNewRows.length > 0 || existingPERows.length > 0) && s === "PROJECT_EMISSIONS") return false;
          return true;
        });
        cur.rows = [...kept, ...lcaAndIsoRows, ...usePERows];
        cur.updatedAt = timestamp;
        localStorage.setItem("liveIntelligentParams", JSON.stringify(cur));
        window.dispatchEvent(new CustomEvent("lcaDataUpdated", { detail: { action: "dqr_auto_sync", timestamp } }));
      } catch { /* ignore */ }
    }

    setIsSyncing(false);
    setAutoSyncDone(true);
    loadRows();
  }, [loadRows]);

  useEffect(() => {
    setAutoSyncDone(false);
    runAutoSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Derived data ───────────────────────────────────────────────────
  const monitoringRows = useMemo(
    () => rows.filter((r) => ["m_fluid", "C_mean_inj", "co2_concentration", "co2_purity"].includes(param(r).toLowerCase())),
    [rows]
  );

  const lcaRows = useMemo(
    () => rows.filter((r) => {
      const s = src(r);
      return s === "LCA_CALCULATION" || s === "LCA_MANUAL";
    }),
    [rows]
  );

  const peRows = useMemo(
    () => rows.filter((r) => src(r) === "PROJECT_EMISSIONS"),
    [rows]
  );

  const isoRemovalRow = useMemo(
    () => rows.find((r) => param(r) === "isometric_net_removal_kg" && src(r) === "ISOMETRIC_REMOVAL"),
    [rows]
  );

  const mFluidRow = useMemo(
    () => rows.find((r) => param(r).toLowerCase() === "m_fluid"),
    [rows]
  );


  // Numeric values
  const mFluid = mFluidRow ? val(mFluidRow) : 0;

  const totalLCA = lcaRows.reduce((s, r) => s + val(r), 0);
  const totalPE = peRows.reduce((s, r) => s + val(r), 0);
  const totalEmissions = totalLCA + totalPE;

  const isoNetKg = isoRemovalRow ? val(isoRemovalRow) : 0;
  const isoNetTonnes = isoNetKg / 1000;

  const isoNoDiscountRow = useMemo(
    () => rows.find((r) => param(r) === "isometric_net_removal_no_discount_kg" && src(r) === "ISOMETRIC_REMOVAL"),
    [rows]
  );
  const isoNoDiscountKg = isoNoDiscountRow ? val(isoNoDiscountRow) : 0;
  const isoNoDiscountTonnes = isoNoDiscountKg / 1000;

  const ingestionDerived = useMemo(() => {
    try {
      const raw = localStorage.getItem("cachedS3DataForCalculation");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const normalized = parsed?.normalizedMonitoring || null;
      const dataRows = Array.isArray(parsed?.data) ? parsed.data : [];

      if (dataRows.length === 0 && !normalized) return null;

      const sample = dataRows[0] || {};
      const flowCol =
        normalized?.canonicalColumns?.co2_flowrate_kg_hr ||
        detectColumn(sample, ["co2_flowrate_kg_hr", "CO2 Flowrate (kg/hr)", "CO2_Flowrate", "CO2 Flowrate"]);
      const purityCol =
        normalized?.canonicalColumns?.co2_purity ||
        detectColumn(sample, ["co2_purity", "CO2_Purity_percentage", "co2_purity_percentage", "co2_purity_percent", "CO2 Purity (%)"]);
      const totalizerCol =
        normalized?.canonicalColumns?.co2_totalizer_kg ||
        detectColumn(sample, ["co2_totalizer_kg", "CO2 Totalizer(Kg)", "CO2_Totalizer", "co2_totalizer"]);
      const datetimeCol =
        normalized?.canonicalColumns?.datetime ||
        detectColumn(sample, ["Datetime", "datetime", "timestamp", "DateTime"]);

      const parseNum = (x: any) => {
        const n = parseFloat(x);
        return Number.isFinite(n) ? n : null;
      };

      let sumFlowKg = normalized?.derived?.sumFlowKg ?? null;
      let avgPurityFraction = normalized?.derived?.avgPurityFraction ?? null;
      let totalizerDeltaKg = normalized?.derived?.totalizerDeltaKg ?? null;

      const flowPoints = flowCol
        ? dataRows
            .map((r: any) => ({ t: datetimeCol ? Date.parse(String(r[datetimeCol])) : NaN, v: parseNum(r[flowCol]) }))
            .filter((p: any) => p.v != null && p.v >= 0)
        : [];
      const purityVals = purityCol
        ? dataRows
            .map((r: any) => parseNum(r[purityCol]))
            .filter((v: any) => v != null && v > 0)
            .map((v: number) => (v > 1 ? v / 100 : v))
        : [];
      const totalizerPoints = totalizerCol
        ? dataRows
            .map((r: any) => ({ t: datetimeCol ? Date.parse(String(r[datetimeCol])) : NaN, v: parseNum(r[totalizerCol]) }))
            .filter((p: any) => p.v != null && p.v >= 0)
        : [];

      if (sumFlowKg == null && flowPoints.length > 0) {
        if (datetimeCol && flowPoints.some((p: any) => Number.isFinite(p.t)) && flowPoints.length > 1) {
          const sorted = [...flowPoints].sort((a: any, b: any) => {
            const at = Number.isFinite(a.t) ? a.t : 0;
            const bt = Number.isFinite(b.t) ? b.t : 0;
            return at - bt;
          });
          let integrated = 0;
          for (let i = 0; i < sorted.length - 1; i++) {
            const a = sorted[i];
            const b = sorted[i + 1];
            const dtHoursRaw = Number.isFinite(a.t) && Number.isFinite(b.t) ? (b.t - a.t) / 3600000 : 1;
            const dtHours = dtHoursRaw > 0 && dtHoursRaw <= 6 ? dtHoursRaw : 1;
            integrated += (a.v || 0) * dtHours;
          }
          sumFlowKg = integrated;
        } else {
          sumFlowKg = flowPoints.reduce((s: number, p: any) => s + (p.v || 0), 0);
        }
      }

      if (avgPurityFraction == null && purityVals.length > 0) {
        avgPurityFraction = purityVals.reduce((s: number, v: number) => s + v, 0) / purityVals.length;
      }

      if (totalizerDeltaKg == null && totalizerPoints.length >= 2) {
        const sorted = [...totalizerPoints].sort((a: any, b: any) => {
          const at = Number.isFinite(a.t) ? a.t : 0;
          const bt = Number.isFinite(b.t) ? b.t : 0;
          return at - bt;
        });
        totalizerDeltaKg = Math.max((sorted[sorted.length - 1].v || 0) - (sorted[0].v || 0), 0);
      }

      const grossTonnes = sumFlowKg != null && avgPurityFraction != null ? (sumFlowKg * avgPurityFraction) / 1000 : null;
      const mismatchRatio =
        sumFlowKg != null && totalizerDeltaKg != null && Math.max(sumFlowKg, totalizerDeltaKg) > 0
          ? Math.abs(sumFlowKg - totalizerDeltaKg) / Math.max(sumFlowKg, totalizerDeltaKg)
          : null;
      const mismatchWarning = mismatchRatio != null && mismatchRatio > 0.15;

      return {
        grossTonnes,
        avgPurityFraction,
        sumFlowKg,
        totalizerDeltaKg,
        mismatchRatio,
        mismatchWarning,
        hasFlow: flowCol != null,
        hasPurity: purityCol != null,
        hasTotalizer: totalizerCol != null,
      };
    } catch {
      return null;
    }
  }, [rows]);

  // CO2 concentration from monitoring data (used for local estimate accuracy)
  const co2ConcRow = useMemo(
    () => rows.find((r) => ["c_mean_inj", "co2_concentration", "co2_purity", "f_co2"].includes(param(r).toLowerCase())),
    [rows]
  );
  const co2Conc = co2ConcRow ? (val(co2ConcRow) > 1 ? val(co2ConcRow) / 100 : val(co2ConcRow)) : (ingestionDerived?.avgPurityFraction || 0);

  // Gross capture from injection data (totalizer / flowrate integration)
  const co2Removed = ingestionDerived?.grossTonnes != null ? ingestionDerived.grossTonnes : (co2Conc > 0 ? mFluid * co2Conc : 0);
  const hasIsoData = !!isoRemovalRow;
  const grossUnavailable = co2Removed <= 0;
  const grossCaptureTonnes = co2Removed > 0 ? co2Removed : 0;

  // Derived net from actual injection data: Gross Captured − Total Emissions
  const derivedNet = grossCaptureTonnes > 0 ? grossCaptureTonnes - totalEmissions : 0;
  const localEstimate = derivedNet; // alias for backward compat

  // Injection data is the truth — Isometric is a reference, not a blocker
  const authoritativeNet = derivedNet > 0 ? derivedNet : (hasIsoData && isoNetTonnes > 0 ? isoNetTonnes : 0);
  const isLocalEstimate = !hasIsoData;
  const netState = derivedNet > 0
    ? "derived_positive"
    : (hasIsoData
      ? (isoNetTonnes > 0 ? "isometric_positive" : isoNetTonnes < 0 ? "isometric_negative" : "isometric_zero")
      : "missing");
  const showIsoNegativeWarning = hasIsoData && isoNetTonnes < 0;

  // Buffer pool (5% withholding per registry requirements)
  const BUFFER_RATE = 0.05;
  const bufferWithholding = authoritativeNet > 0 ? authoritativeNet * BUFFER_RATE : 0;
  const corcsIssuable = authoritativeNet > 0 ? authoritativeNet - bufferWithholding : 0;

  const removalEfficiency = grossCaptureTonnes > 0 && authoritativeNet > 0 ? (authoritativeNet / grossCaptureTonnes) * 100 : 0;
  // Discount rate: ((before - after) / before) × 100 when values differ
  const discountApplied = isoNoDiscountTonnes > 0 && isoNetTonnes > 0 && isoNoDiscountTonnes !== isoNetTonnes;
  const discountRate = discountApplied ? ((isoNoDiscountTonnes - isoNetTonnes) / isoNoDiscountTonnes) * 100 : 0;
  const peDisplay = fmtEmission(totalPE);

  // Vintage period from synced removal data
  const vintageRow = useMemo(
    () => rows.find((r) => param(r).toLowerCase() === "isometric_removal_vintage_start"),
    [rows]
  );
  const vintageEndRow = useMemo(
    () => rows.find((r) => param(r).toLowerCase() === "isometric_removal_vintage_end"),
    [rows]
  );
  const vintageStart = vintageRow ? String(vintageRow.VALUE ?? vintageRow.value ?? "") : "";
  const vintageEnd = vintageEndRow ? String(vintageEndRow.VALUE ?? vintageEndRow.value ?? "") : "";

  const monitoringHours = useMemo(() => {
    if (!mFluidRow) return 0;
    try {
      const meta = typeof mFluidRow.METADATA === "string" ? JSON.parse(mFluidRow.METADATA) : mFluidRow.METADATA || mFluidRow.metadata;
      return meta?.timeSpanHours || 0;
    } catch {
      return 0;
    }
  }, [mFluidRow]);

  const latestTimestamp = useMemo(() => {
    const stamps = rows.map((r) => ts(r)).filter(Boolean);
    if (stamps.length === 0) return "";
    return stamps.sort().reverse()[0];
  }, [rows]);

  // ── Persist diagnostics for downstream consumers ───────────────────
  useEffect(() => {
    const eligible = authoritativeNet > 0;
    const diag = {
      timestamp: new Date().toISOString(),
      methodology: "ISO000000",
      eligibility: eligible,
      isEligible: eligible,
      net_co2_removal: authoritativeNet,
      netCO2Removal: authoritativeNet,
      gross_capture: grossCaptureTonnes,
      total_emissions: totalEmissions,
      buffer_withholding: bufferWithholding,
      corcs_issuable: corcsIssuable,
      isIsometricMode: true,
      isometric_net_removal_tonnes: isoNetTonnes,
      isometric_net_removal_no_discount_tonnes: isoNoDiscountTonnes,
      status: eligible ? "eligible" : "ineligible",
    };
    localStorage.setItem("calculationResults", JSON.stringify(diag));
    localStorage.setItem("diagnostic_results", JSON.stringify(diag));

    // Write net_co2_removal into liveIntelligentParams so the submission checklist can find it
    try {
      const cur = JSON.parse(localStorage.getItem("liveIntelligentParams") || '{"rows":[]}');
      const netRow = {
        PARAMETER: "net_co2_removal", parameter: "net_co2_removal",
        VALUE: String(authoritativeNet), value: String(authoritativeNet),
        UNIT: "tCO2", unit: "tCO2",
        CATEGORY: "calculated", category: "calculated",
        SOURCE: "DQR_CALCULATION", source: "DQR_CALCULATION",
        CONFIDENCE: "1.0", confidence: "1.0",
      };
      cur.rows = (cur.rows || []).filter((r: any) => (r.PARAMETER || r.parameter) !== "net_co2_removal");
      cur.rows.push(netRow);
      cur.updatedAt = new Date().toISOString();
      localStorage.setItem("liveIntelligentParams", JSON.stringify(cur));
    } catch { /* best-effort */ }

    window.dispatchEvent(new CustomEvent("diagnosticsUpdated", { detail: diag }));
  }, [authoritativeNet, grossCaptureTonnes, totalEmissions, bufferWithholding, corcsIssuable, isoNetTonnes, isoNoDiscountTonnes]);

  // ── Validation checks ──────────────────────────────────────────────
  const checks = useMemo(() => {
    return [
      { label: "Monitoring data uploaded", pass: mFluid > 0, detail: mFluid > 0 ? `m_fluid = ${fmtNum(mFluid, 2)} tonnes` : "No monitoring data found" },
      { label: "LCA / Removal data synced", pass: lcaRows.length > 0 || hasIsoData, detail: lcaRows.length > 0 ? `${lcaRows.length} component(s) synced` : hasIsoData ? `Verified via Isometric` : "Push removal data from Carbon Accounting page" },
      { label: "Project emissions configured", pass: peRows.length > 0, detail: peRows.length > 0 ? `${peRows.length} component(s), ${peDisplay.value} ${peDisplay.unit}` : "Add emissions on Project Emissions page" },
      { label: "Gross CO2 capture derived", pass: grossCaptureTonnes > 0, detail: grossCaptureTonnes > 0 ? `${fmtNum(grossCaptureTonnes, 4)} tCO2 from injection data` : "Requires monitoring data with CO2 purity/concentration" },
      { label: "Net CO2 removal is positive", pass: authoritativeNet > 0, detail: authoritativeNet > 0 ? `${fmtNum(authoritativeNet, 4)} tCO2 = Gross (${fmtNum(grossCaptureTonnes, 2)}) − Emissions (${fmtNum(totalEmissions, 4)})` : grossCaptureTonnes > 0 ? `Gross (${fmtNum(grossCaptureTonnes, 2)}) − Emissions (${fmtNum(totalEmissions, 2)}) = ${fmtNum(derivedNet, 4)} tCO2` : "Requires gross capture to compute net" },
      ...(mFluid > 0 && authoritativeNet > 0 && authoritativeNet > mFluid ? [{
        label: "Physical sanity check",
        pass: false,
        detail: `Net removal (${fmtNum(authoritativeNet, 2)} tCO2) exceeds fluid mass (${fmtNum(mFluid, 2)} t) — verify data`,
      }] : []),
    ];
  }, [mFluid, lcaRows, peRows, totalPE, grossCaptureTonnes, totalEmissions, authoritativeNet, derivedNet, hasIsoData]);

  const allPassed = checks.every((c) => c.pass);
  const passCount = checks.filter((c) => c.pass).length;

  // ── Styles ─────────────────────────────────────────────────────────
  const cardBase: React.CSSProperties = {
    borderRadius: 20,
    border: "1px solid rgba(0,0,0,0.06)",
    boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
    height: "100%",
  };

  const sectionTitle = (text: string) => (
    <div
      style={{
        fontWeight: 800,
        fontSize: 13,
        letterSpacing: "0.06em",
        textTransform: "uppercase" as const,
        color: "#1e293b",
        marginBottom: 16,
      }}
    >
      {text}
    </div>
  );

  const statusBadge = (ok: boolean, okText: string, failText: string) => (
    <Tag
      icon={ok ? <CheckCircleOutlined /> : <WarningOutlined />}
      color={ok ? "success" : "warning"}
      style={{ fontWeight: 700, borderRadius: 8, fontSize: 11 }}
    >
      {ok ? okText : failText}
    </Tag>
  );

  // ── Section 1: Data Sources ────────────────────────────────────────
  const dataSourceCards = (
    <Row gutter={[16, 16]}>
      {/* Monitoring */}
      <Col xs={24} sm={12} lg={6}>
        <Card style={cardBase} bodyStyle={{ padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <DashboardOutlined style={{ fontSize: 20, color: "#FF7A1A" }} />
            <Text strong style={{ fontSize: 14 }}>Monitoring Data</Text>
          </div>
          {statusBadge(mFluid > 0, "Synced", "Missing")}
          <div style={{ marginTop: 12, fontSize: 13, color: "#64748b" }}>
            <div>m_fluid: <strong style={{ color: "#1e293b" }}>{mFluid > 0 ? `${fmtNum(mFluid, 2)} tonnes` : "—"}</strong></div>
            <div>Hours: <strong style={{ color: "#1e293b" }}>{monitoringHours > 0 ? fmtNum(monitoringHours, 0) : "—"}</strong></div>
          </div>
        </Card>
      </Col>

      {/* LCA / Removal Data */}
      <Col xs={24} sm={12} lg={6}>
        <Card style={cardBase} bodyStyle={{ padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <ExperimentOutlined style={{ fontSize: 20, color: "#FF7A1A" }} />
            <Text strong style={{ fontSize: 14 }}>Removal Data (LCA)</Text>
          </div>
          {statusBadge(lcaRows.length > 0 || hasIsoData, lcaRows.length > 0 ? `${lcaRows.length} Synced` : "Verified", "Not Synced")}
          <div style={{ marginTop: 12, fontSize: 13, color: "#64748b" }}>
            <div>Components: <strong style={{ color: "#1e293b" }}>{lcaRows.length > 0 ? lcaRows.length : hasIsoData ? "via Isometric" : 0}</strong></div>
            <div>Total: <strong style={{ color: "#1e293b" }}>{lcaRows.length > 0 ? `${fmtNum(totalLCA, 4)} tCO2e` : hasIsoData ? `${fmtNum(isoNetTonnes, 4)} tCO2` : "—"}</strong></div>
          </div>
        </Card>
      </Col>

      {/* Project Emissions */}
      <Col xs={24} sm={12} lg={6}>
        <Card style={cardBase} bodyStyle={{ padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <CloudServerOutlined style={{ fontSize: 20, color: "#FF7A1A" }} />
            <Text strong style={{ fontSize: 14 }}>Project Emissions</Text>
          </div>
          {statusBadge(peRows.length > 0, `${peRows.length} Configured`, "None")}
          <div style={{ marginTop: 12, fontSize: 13, color: "#64748b" }}>
            <div>Components: <strong style={{ color: "#1e293b" }}>{peRows.length}</strong></div>
            <div>Total: <strong style={{ color: "#1e293b" }}>{peRows.length > 0 ? `${peDisplay.value} ${peDisplay.unit}` : "—"}</strong></div>
          </div>
        </Card>
      </Col>

      {/* Net Removal */}
      <Col xs={24} sm={12} lg={6}>
        <Card
          style={{
            ...cardBase,
            background: authoritativeNet > 0
              ? "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)"
              : undefined,
          }}
          bodyStyle={{ padding: 20 }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <SafetyOutlined style={{ fontSize: 20, color: "#FF7A1A" }} />
            <Text strong style={{ fontSize: 14, color: authoritativeNet > 0 ? "#fff" : undefined }}>
              Net CO2 Removal
            </Text>
          </div>
          {statusBadge(
            authoritativeNet > 0,
            derivedNet > 0 ? "Derived" : "Verified",
            "Pending"
          )}
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 28, fontWeight: 900, color: authoritativeNet > 0 ? "#10b981" : "#94a3b8" }}>
              {authoritativeNet > 0 ? fmtNum(authoritativeNet, 4) : "—"}
            </div>
            <div style={{ fontSize: 12, color: authoritativeNet > 0 ? "rgba(255,255,255,0.5)" : "#94a3b8" }}>
              {derivedNet > 0
                ? "tCO2 (Gross − Emissions)"
                : hasIsoData && isoNetTonnes > 0
                  ? "tCO2 (Isometric verified)"
                  : "tCO2 (awaiting data)"}
            </div>
          </div>
        </Card>
      </Col>
    </Row>
  );

  // ── Section 2: Validation Checklist ────────────────────────────────
  const validationChecklist = (
    <Card style={{ ...cardBase, marginTop: 24 }} bodyStyle={{ padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        {sectionTitle("Validation Checklist")}
        <Tag
          color={allPassed ? "success" : "warning"}
          style={{ fontWeight: 800, borderRadius: 10, padding: "4px 14px", fontSize: 12 }}
        >
          {passCount}/{checks.length} Passed
        </Tag>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {checks.map((c, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 16px",
              borderRadius: 12,
              background: c.pass ? "rgba(16,185,129,0.04)" : "rgba(245,158,11,0.04)",
              border: `1px solid ${c.pass ? "rgba(16,185,129,0.15)" : "rgba(245,158,11,0.15)"}`,
            }}
          >
            {c.pass ? (
              <CheckCircleOutlined style={{ color: "#10b981", fontSize: 18 }} />
            ) : (
              <CloseCircleOutlined style={{ color: "#f59e0b", fontSize: 18 }} />
            )}
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>{c.label}</div>
              <div style={{ fontSize: 12, color: "#64748b" }}>{c.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );

  // ── Section 3: Calculation Summary ─────────────────────────────────
  const displayPurity = ingestionDerived?.avgPurityFraction ?? co2Conc;
  const grossFormula = ingestionDerived?.grossTonnes != null
    ? `Σ(CO2 Flowrate kg/hr) × Avg purity (${fmtNum(displayPurity, 4)}) / 1000 = ${fmtNum(grossCaptureTonnes, 4)} tCO2`
    : co2Conc > 0
      ? `m_fluid (${fmtNum(mFluid, 2)}) × CO2 purity (${fmtNum(co2Conc, 4)}) = ${fmtNum(grossCaptureTonnes, 4)} tCO2`
      : "Requires CO2 purity/concentration from monitoring data";

  const summaryData = [
    // -- Calculation Chain --
    {
      key: "header_calc",
      metric: "CALCULATION CHAIN",
      value: "",
      unit: "",
      source: "",
      formula: "",
      status: "header",
      bold: true,
    },
    {
      key: "step1_gross",
      metric: "Step 1: Gross CO2 Capture",
      value: grossUnavailable ? "N/A" : fmtNum(grossCaptureTonnes, 4),
      unit: "tCO2",
      source: ingestionDerived?.grossTonnes != null ? "Injection Data" : "Monitoring",
      formula: grossFormula,
      status: grossUnavailable ? "warning" as const : "info" as const,
      bold: true,
    },
    // -- Emissions sub-rows --
    {
      key: "step2_header",
      metric: "Step 2: Total Emissions",
      value: fmtNum(totalEmissions, 4),
      unit: "tCO2e",
      source: "LCA + PE",
      formula: `LCA (${fmtNum(totalLCA, 4)}) + PE (${fmtNum(totalPE, 4)})`,
      status: totalEmissions > 0 ? "negative" as const : "warning" as const,
      bold: true,
    },
    {
      key: "step2a_lca",
      metric: "    LCA Emissions",
      value: fmtNum(totalLCA, 4),
      unit: "tCO2e",
      source: lcaRows.length > 0 ? `${lcaRows.length} components` : "None",
      formula: lcaRows.length > 0 ? lcaRows.map((r) => `${param(r)}: ${fmtNum(val(r), 2)}`).join(" + ") : "No LCA data synced",
      status: "info" as const,
    },
    {
      key: "step2b_pe",
      metric: "    Project Emissions",
      value: peDisplay.value,
      unit: peDisplay.unit,
      source: peRows.length > 0 ? `${peRows.length} components` : "None",
      formula: peRows.length > 0 ? peRows.map((r) => {
        const f = fmtEmission(val(r));
        return `${param(r)}: ${f.value} ${f.unit}`;
      }).join(" + ") : "No PE data synced",
      status: "info" as const,
    },
    {
      key: "step3_net",
      metric: "Step 3: Net CO2 Removed",
      value: grossUnavailable ? "N/A" : fmtNum(authoritativeNet, 4),
      unit: "tCO2",
      source: derivedNet > 0 ? "Derived" : hasIsoData ? "Isometric" : "N/A",
      formula: grossUnavailable
        ? "Requires Gross CO2 Capture"
        : `Gross (${fmtNum(grossCaptureTonnes, 4)}) − Emissions (${fmtNum(totalEmissions, 4)}) = ${fmtNum(derivedNet, 4)} tCO2`,
      status: authoritativeNet > 0 ? "positive" as const : "warning" as const,
      bold: true,
    },
    ...(authoritativeNet > 0 ? [{
      key: "step4_buffer",
      metric: "Step 4: Buffer Pool Withholding (5%)",
      value: fmtNum(bufferWithholding, 4),
      unit: "CORCs",
      source: "Registry Rule",
      formula: `Net (${fmtNum(authoritativeNet, 4)}) × 5% = ${fmtNum(bufferWithholding, 4)} CORCs`,
      status: "warning" as const,
    }] : []),
    {
      key: "step5_corcs",
      metric: "Step 5: CORCs Issuable",
      value: corcsIssuable > 0 ? fmtNum(corcsIssuable, 4) : "—",
      unit: "CORCs",
      source: "Calculated",
      formula: corcsIssuable > 0
        ? `Net (${fmtNum(authoritativeNet, 4)}) − Buffer (${fmtNum(bufferWithholding, 4)}) = ${fmtNum(corcsIssuable, 4)} CORCs`
        : "Requires positive net removal",
      status: corcsIssuable > 0 ? "positive" as const : "info" as const,
      bold: true,
    },
    ...(removalEfficiency > 0 ? [{
      key: "step6_efficiency",
      metric: "Step 6: Removal Efficiency",
      value: fmtNum(removalEfficiency, 2),
      unit: "%",
      source: "Derived",
      formula: `(Net ${fmtNum(authoritativeNet, 4)} / Gross ${fmtNum(grossCaptureTonnes, 4)}) × 100 = ${fmtNum(removalEfficiency, 2)}%`,
      status: removalEfficiency > 90 ? "positive" as const : removalEfficiency > 50 ? "info" as const : "warning" as const,
    }] : []),
    // -- Monitoring Reference --
    ...(mFluid > 0 ? [{
      key: "header_mon",
      metric: "MONITORING INPUT",
      value: "",
      unit: "",
      source: "",
      formula: "",
      status: "header" as const,
      bold: true,
    },
    {
      key: "m_fluid",
      metric: "Fluid Mass (m_fluid)",
      value: fmtNum(mFluid, 4),
      unit: "tonnes",
      source: "Monitoring / Totalizer",
      formula: "CO2-containing fluid mass from injection sensor data",
      status: "info" as const,
    },
    ...(displayPurity > 0 ? [{
      key: "co2_purity",
      metric: "CO2 Purity / Concentration",
      value: fmtNum(displayPurity, 4),
      unit: "fraction",
      source: ingestionDerived?.avgPurityFraction ? "Ingestion Avg" : "Parameter",
      formula: `Average CO2 purity from monitoring data = ${fmtNum(displayPurity * 100, 2)}%`,
      status: "info" as const,
    }] : []),
    ...(vintageStart ? [{
      key: "vintage_period",
      metric: "Vintage Period",
      value: vintageEnd ? `${vintageStart} → ${vintageEnd}` : vintageStart,
      unit: "",
      source: "Isometric API",
      formula: "Removal monitoring period start/end dates",
      status: "info" as const,
    }] : [])] : []),
    // -- Credit & Market Valuation --
    {
      key: "header_market",
      metric: "CREDIT ISSUANCE & MARKET VALUATION (Illustrative only — not a binding price estimate)",
      value: "",
      unit: "",
      source: "",
      formula: "",
      status: "header",
      bold: true,
    },
    {
      key: "market_avg",
      metric: "Est. Market Value",
      value: corcsIssuable > 0 ? `$${fmtNum(corcsIssuable * CREDIT_PRICE.avg, 2)}` : "—",
      unit: "USD",
      source: "Calculated",
      formula: corcsIssuable > 0
        ? `${fmtNum(corcsIssuable, 2)} CORCs × $${CREDIT_PRICE.avg}/t (range $${CREDIT_PRICE.min}–$${CREDIT_PRICE.max})`
        : "Requires positive CORCs",
      status: corcsIssuable > 0 ? "positive" as const : "info" as const,
    },
    ...(corcsIssuable > 0 ? [{
      key: "market_range",
      metric: "Market Value Range",
      value: `$${fmtNum(corcsIssuable * CREDIT_PRICE.min, 0)} – $${fmtNum(corcsIssuable * CREDIT_PRICE.max, 0)}`,
      unit: "USD",
      source: "Calculated",
      formula: `${fmtNum(corcsIssuable, 2)} CORCs × $${CREDIT_PRICE.min}–$${CREDIT_PRICE.max}/t`,
      status: "info" as const,
    }] : []),
    // -- Isometric API Reference --
    ...(hasIsoData ? [{
      key: "header_iso_ref",
      metric: "ISOMETRIC API REFERENCE",
      value: "",
      unit: "",
      source: "",
      formula: "",
      status: "header" as const,
      bold: true,
    },
    {
      key: "iso_net_after",
      metric: "Isometric Net (after discount)",
      value: fmtNum(isoNetTonnes, 4),
      unit: "tCO2",
      source: "Isometric API",
      formula: `co2e_net_removed_kg = ${fmtNum(isoNetKg, 2)} kg`,
      status: isoNetTonnes > 0 ? "positive" as const : "info" as const,
    },
    ...(isoNoDiscountTonnes > 0 ? [{
      key: "iso_net_before",
      metric: "Isometric Net (before discount)",
      value: fmtNum(isoNoDiscountTonnes, 4),
      unit: "tCO2",
      source: "Isometric API",
      formula: `co2e_net_removed_without_discount_kg = ${fmtNum(isoNoDiscountKg, 2)} kg`,
      status: "info" as const,
    }] : []),
    ...(discountApplied ? [{
      key: "iso_discount",
      metric: "Isometric Uncertainty Discount",
      value: fmtNum(discountRate, 2),
      unit: "%",
      source: "Isometric API",
      formula: `((${fmtNum(isoNoDiscountTonnes, 2)} − ${fmtNum(isoNetTonnes, 2)}) / ${fmtNum(isoNoDiscountTonnes, 2)}) × 100`,
      status: "warning" as const,
    }] : []),
    ...(isoNetTonnes === 0 && derivedNet > 0 ? [{
      key: "iso_note",
      metric: "Note",
      value: "",
      unit: "",
      source: "",
      formula: `Isometric returns 0 for this vintage — the derived net (${fmtNum(derivedNet, 4)} tCO2) is used for eligibility. This vintage may not be fully processed on Isometric yet.`,
      status: "info" as const,
    }] : [])] : []),
  ];

  const summaryColumns = [
    {
      title: "Metric",
      dataIndex: "metric",
      key: "metric",
      width: "20%",
      render: (t: string, r: any) => {
        if (r.status === "header") {
          return <span style={{ fontWeight: 900, fontSize: 11, letterSpacing: "0.08em", color: "#94a3b8", textTransform: "uppercase" as const }}>{t}</span>;
        }
        return <span style={{ fontWeight: r.bold ? 800 : 600, fontSize: 13, color: "#1e293b" }}>{t}</span>;
      },
    },
    {
      title: "Formula / Detail",
      dataIndex: "formula",
      key: "formula",
      width: "35%",
      render: (t: string, r: any) => r.status === "header" ? null : <span style={{ fontSize: 12, color: "#64748b" }}>{t}</span>,
    },
    {
      title: "Value",
      dataIndex: "value",
      key: "value",
      width: "18%",
      align: "right" as const,
      render: (t: string, r: any) => {
        if (r.status === "header" || !t) return null;
        const color =
          r.status === "positive" ? "#10b981" : r.status === "negative" ? "#ef4444" : r.status === "warning" ? "#f59e0b" : "#64748b";
        return (
          <span
            style={{
              fontWeight: 800,
              fontSize: r.bold ? 16 : 14,
              color,
              background: `${color}10`,
              padding: "4px 12px",
              borderRadius: 8,
              display: "inline-block",
            }}
          >
            {t}
          </span>
        );
      },
    },
    {
      title: "Unit",
      dataIndex: "unit",
      key: "unit",
      width: "10%",
      render: (t: string, r: any) => r.status === "header" ? null : <span style={{ fontSize: 12, color: "#94a3b8" }}>{t}</span>,
    },
    {
      title: "Source",
      dataIndex: "source",
      key: "source",
      width: "17%",
      render: (t: string, r: any) => {
        if (r.status === "header" || !t) return null;
        return <Tag style={{ borderRadius: 8, fontWeight: 600, fontSize: 11 }}>{t}</Tag>;
      },
    },
  ];

  const concentrationKeys = ["c_mean_inj", "co2_concentration", "co2_purity", "f_co2"];
  const availableConcentrationKeys = concentrationKeys.filter((k) => {
    const fromRows = rows.some((r) => param(r).toLowerCase() === k && val(r) > 0);
    const fromIngestion = (k === "co2_purity" || k === "co2_concentration") && (ingestionDerived?.avgPurityFraction || 0) > 0;
    return fromRows || fromIngestion;
  });
  const missingConcentrationKeys = concentrationKeys.filter((k) => !availableConcentrationKeys.includes(k));
  const netSourceState = derivedNet > 0 ? "injection_derived" : (hasIsoData && isoNetTonnes > 0 ? "isometric_api" : "unavailable");

  const parameterAvailability = (
    <Card style={{ ...cardBase, marginTop: 24 }} bodyStyle={{ padding: 20 }}>
      {sectionTitle("Data Sources")}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
        <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}>
          <Text strong style={{ display: "block", marginBottom: 8 }}>Net CO2 Source</Text>
          <Tag color={netSourceState === "injection_derived" ? "green" : netSourceState === "isometric_api" ? "blue" : "default"} style={{ borderRadius: 8, fontWeight: 700 }}>
            {netSourceState}
          </Tag>
          <div style={{ marginTop: 8, fontSize: 12, color: "#64748b" }}>
            {derivedNet > 0
              ? `Gross (${fmtNum(grossCaptureTonnes, 2)} tCO2) − Emissions (${fmtNum(totalEmissions, 4)} tCO2e) = ${fmtNum(derivedNet, 4)} tCO2`
              : hasIsoData
                ? `Isometric API: ${fmtNum(isoNetTonnes, 4)} tCO2`
                : "No injection data or Isometric data available"}
          </div>
        </div>
        <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}>
          <Text strong style={{ display: "block", marginBottom: 8 }}>Gross CO2 Inputs</Text>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {availableConcentrationKeys.map((k) => (
              <Tag key={`have-${k}`} color="success" style={{ borderRadius: 8 }}>{k}</Tag>
            ))}
            {missingConcentrationKeys.map((k) => (
              <Tag key={`miss-${k}`} color="warning" style={{ borderRadius: 8 }}>{k}</Tag>
            ))}
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: "#64748b" }}>
            {grossCaptureTonnes > 0
              ? `Gross CO2 = ${fmtNum(grossCaptureTonnes, 4)} tCO2`
              : "Gross CO2 requires CO2 purity/concentration from monitoring."}
          </div>
          {ingestionDerived?.mismatchWarning && (
            <Alert
              type="warning"
              showIcon
              style={{ marginTop: 10, borderRadius: 8 }}
              message="Data Integrity Warning"
              description={`Flow integration (${fmtNum((ingestionDerived.sumFlowKg || 0) / 1000, 4)} tCO2) and totalizer delta (${fmtNum((ingestionDerived.totalizerDeltaKg || 0) / 1000, 4)} tCO2) differ by ${(((ingestionDerived.mismatchRatio || 0) * 100).toFixed(2))}%.`}
            />
          )}
        </div>
      </div>
    </Card>
  );

  const calculationSummary = (
    <Card style={{ ...cardBase, marginTop: 24 }} bodyStyle={{ padding: 24 }}>
      {sectionTitle("Calculation Summary")}
      <Table
        dataSource={summaryData}
        columns={summaryColumns}
        pagination={false}
        size="middle"
        style={{ borderRadius: 12, overflow: "hidden" }}
      />
      {isoNoDiscountTonnes > 0 && isoNetTonnes > 0 && isoNoDiscountTonnes !== isoNetTonnes && (
        <Alert
          type="info"
          showIcon
          icon={<InfoCircleOutlined />}
          style={{ marginTop: 16, borderRadius: 12 }}
          message="Uncertainty Discount Applied"
          description={`Isometric applied an uncertainty discount: ${fmtNum(isoNoDiscountTonnes, 4)} tCO2 (before) → ${fmtNum(isoNetTonnes, 4)} tCO2 (after). Discount: ${fmtNum(isoNoDiscountTonnes - isoNetTonnes, 4)} tCO2.`}
        />
      )}
    </Card>
  );

  // ── Section 4: Detailed Breakdown ──────────────────────────────────
  const detailColumns = [
    {
      title: "Parameter",
      dataIndex: "name",
      key: "name",
      render: (t: string) => <span style={{ fontWeight: 600, fontSize: 13 }}>{t}</span>,
    },
    {
      title: "Value",
      dataIndex: "value",
      key: "value",
      align: "right" as const,
      render: (t: string) => <span style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>{t}</span>,
    },
    {
      title: "Unit",
      dataIndex: "unit",
      key: "unit",
      render: (t: string) => <span style={{ fontSize: 12, color: "#94a3b8" }}>{t}</span>,
    },
  ];

  const lcaDetail = lcaRows.map((r, i) => ({
    key: `lca-${i}`,
    name: param(r),
    value: fmtNum(val(r), 4),
    unit: unit(r) || "tCO2e",
  }));

const peDetail = peRows.map((r, i) => {
  const display = fmtEmission(val(r));
  return {
    key: `pe-${i}`,
    name: param(r),
    value: display.value,
    unit: display.unit,
  };
});

  const cMeanRow2 = rows.find(
    (r) => ["c_mean_inj", "co2_concentration", "co2_purity", "f_co2"].includes(param(r).toLowerCase())
  );
  const cMeanVal = co2Conc;
  const cMeanDisplay = cMeanVal === 0 && mFluid > 0
    ? "N/A (no concentration data)"
    : `${fmtNum(cMeanVal, 4)}${!cMeanRow2 && (ingestionDerived?.avgPurityFraction || 0) > 0 ? " (ingestion-derived)" : ""}`;
  const monDetail = [
    { key: "m_fluid", name: "m_fluid (CO2-Containing Fluid Mass)", value: fmtNum(mFluid, 4), unit: "tonnes" },
    { key: "c_mean", name: "C_mean_inj (CO2 Concentration)", value: cMeanDisplay, unit: "fraction" },
    { key: "hours", name: "Monitoring Duration", value: monitoringHours > 0 ? fmtNum(monitoringHours, 0) : "—", unit: "hours" },
  ];

  // Parse all removals from synced JSON blob
  const allRemovals = useMemo(() => {
    const blob = rows.find((r) => param(r).toLowerCase() === "isometric_all_removals");
    if (!blob) return [];
    try {
      const parsed = JSON.parse(String(blob.VALUE ?? blob.value ?? "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }, [rows]);

  const removalDetail = allRemovals.map((r: any, i: number) => ({
    key: `rmv-${i}`,
    id: r.id ? `${String(r.id).slice(0, 16)}...` : `#${i + 1}`,
    netTCO2: fmtNum((r.netKg || 0) / 1000, 4),
    noDiscTCO2: fmtNum((r.noDiscKg || 0) / 1000, 4),
    start: r.start || "—",
    end: r.end || "—",
  }));

  const removalColumns = [
    { title: "Removal ID", dataIndex: "id", key: "id", width: 160, render: (t: string) => <Text style={{ fontSize: 12, fontFamily: "monospace" }}>{t}</Text> },
    { title: "Net Removed (tCO2)", dataIndex: "netTCO2", key: "netTCO2", render: (t: string) => <Text strong style={{ color: parseFloat(t.replace(/,/g, "")) > 0 ? "#16a34a" : "#dc2626" }}>{t}</Text> },
    { title: "Before Discount (tCO2)", dataIndex: "noDiscTCO2", key: "noDiscTCO2" },
    { title: "Start", dataIndex: "start", key: "start" },
    { title: "End", dataIndex: "end", key: "end" },
  ];

  const collapseItems = [
    ...(removalDetail.length > 0
      ? [
          {
            key: "removals",
            label: (
              <span style={{ fontWeight: 700, fontSize: 13 }}>
                Removal History <Tag color="green" style={{ marginLeft: 8 }}>{removalDetail.length}</Tag>
              </span>
            ),
            children: (
              <Table dataSource={removalDetail} columns={removalColumns} pagination={removalDetail.length > 10 ? { pageSize: 10, size: "small" as const } : false} size="small" />
            ),
          },
        ]
      : []),
    ...(lcaDetail.length > 0
      ? [
          {
            key: "lca",
            label: (
              <span style={{ fontWeight: 700, fontSize: 13 }}>
                LCA Components <Tag color="blue" style={{ marginLeft: 8 }}>{lcaDetail.length}</Tag>
              </span>
            ),
            children: (
              <Table dataSource={lcaDetail} columns={detailColumns} pagination={false} size="small" />
            ),
          },
        ]
      : []),
    ...(peDetail.length > 0
      ? [
          {
            key: "pe",
            label: (
              <span style={{ fontWeight: 700, fontSize: 13 }}>
                Project Emission Components <Tag color="orange" style={{ marginLeft: 8 }}>{peDetail.length}</Tag>
              </span>
            ),
            children: (
              <Table dataSource={peDetail} columns={detailColumns} pagination={false} size="small" />
            ),
          },
        ]
      : []),
    {
      key: "mon",
      label: (
        <span style={{ fontWeight: 700, fontSize: 13 }}>
          Monitoring Parameters
        </span>
      ),
      children: (
        <Table dataSource={monDetail} columns={detailColumns} pagination={false} size="small" />
      ),
    },
    {
      key: "all",
      label: (
        <span style={{ fontWeight: 700, fontSize: 13 }}>
          All Parameters <Tag style={{ marginLeft: 8 }}>{rows.length}</Tag>
        </span>
      ),
      children: (
        <Table
          dataSource={rows.map((r, i) => ({
            key: `all-${i}`,
            name: param(r),
            value: String(r.VALUE ?? r.value ?? ""),
            unit: unit(r),
            source: src(r),
          }))}
          columns={[
            ...detailColumns,
            {
              title: "Source",
              dataIndex: "source",
              key: "source",
              render: (t: string) => <Tag style={{ borderRadius: 6, fontSize: 11 }}>{t || "—"}</Tag>,
            },
          ]}
          pagination={{ pageSize: 15, size: "small" }}
          size="small"
        />
      ),
    },
  ];

  const detailedBreakdown = (
    <Card style={{ ...cardBase, marginTop: 24 }} bodyStyle={{ padding: 24 }}>
      {sectionTitle("Detailed Breakdown")}
      <Collapse
        expandIcon={({ isActive }) => <RightOutlined rotate={isActive ? 90 : 0} style={{ fontSize: 12 }} />}
        items={collapseItems}
        style={{ background: "transparent", border: "none" }}
      />
    </Card>
  );

  // ── Eligibility banner ─────────────────────────────────────────────
  const eligibilityBanner = (
    <div
      style={{
        background: allPassed
          ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
          : "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
        borderRadius: 20,
        padding: "20px 28px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginTop: 24,
        boxShadow: allPassed ? "0 8px 32px rgba(16,185,129,0.2)" : "0 8px 32px rgba(245,158,11,0.2)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {allPassed ? (
          <CheckCircleOutlined style={{ fontSize: 28, color: "#fff" }} />
        ) : (
          <WarningOutlined style={{ fontSize: 28, color: "#fff" }} />
        )}
        <div>
          <div style={{ fontWeight: 900, fontSize: 16, color: "#fff" }}>
            {allPassed ? "Project Eligible for Carbon Credit Issuance" : "Action Required — Validation Incomplete"}
          </div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)" }}>
            {allPassed
              ? `Net: ${fmtNum(authoritativeNet, 4)} tCO2 | CORCs: ${fmtNum(corcsIssuable, 4)} | Buffer: ${fmtNum(bufferWithholding, 4)} | Est. value: $${fmtNum(corcsIssuable * CREDIT_PRICE.avg, 0)} USD`
              : `${passCount}/${checks.length} checks passed — complete the remaining items above`}
          </div>
        </div>
      </div>
      {allPassed && (
        <Button
          type="primary"
          size="large"
          style={{
            background: "rgba(255,255,255,0.2)",
            border: "1px solid rgba(255,255,255,0.4)",
            borderRadius: 12,
            fontWeight: 700,
            color: "#fff",
          }}
          onClick={() => {
            localStorage.setItem("lcaNavigationTrigger", JSON.stringify({ timestamp: new Date().toISOString(), action: "proceed_from_validation" }));
            setTimeout(() => setCurrent(6), 100);
          }}
        >
          Proceed to Verification
        </Button>
      )}
    </div>
  );

  // ── Render ─────────────────────────────────────────────────────────
  return (
    <Tabs
      defaultActiveKey="dqr"
      type="card"
      size="large"
      style={{ width: "100%" }}
      items={[
        {
          key: "dqr",
          label: <span><DashboardOutlined /> Data Quality Review</span>,
          children: (
            <div style={{ padding: "0 4px" }}>
              {ctx}

              <div style={{ marginBottom: 24 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontWeight: 900,
                        fontSize: 18,
                        letterSpacing: "0.04em",
                        color: "#0f172a",
                      }}
                    >
                      DATA QUALITY REVIEW
                    </h3>
                    <Text style={{ fontSize: 14, color: "#64748b" }}>
                      Isometric Certify — verify data completeness, quality, and net removal calculation
                    </Text>
                  </div>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    {latestTimestamp && (
                      <Tooltip title="Last data update">
                        <Tag icon={<SyncOutlined />} style={{ borderRadius: 8, fontSize: 11 }}>
                          {fmtDate(latestTimestamp)}
                        </Tag>
                      </Tooltip>
                    )}
                    <Button
                      icon={<SyncOutlined spin={isSyncing} />}
                      onClick={() => { setAutoSyncDone(false); runAutoSync(); }}
                      loading={isSyncing}
                      style={{ borderRadius: 10, fontWeight: 600 }}
                    >
                      {isSyncing ? "Syncing..." : "Refresh"}
                    </Button>
                  </div>
                </div>
              </div>

              {dataSourceCards}
              {validationChecklist}
              {parameterAvailability}
              {calculationSummary}
              {detailedBreakdown}
              {eligibilityBanner}
            </div>
          ),
        },
        {
          key: "permanence",
          label: <span><SafetyOutlined /> Permanence Monitoring</span>,
          children: <PermanenceMonitoring />,
        },
      ]}
    />
  );
};

export default IsometricDataValidation;
