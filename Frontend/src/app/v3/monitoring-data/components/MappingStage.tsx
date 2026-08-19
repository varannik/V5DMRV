"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Input, Modal, Select, Spin, Tooltip, message } from "antd";
import { SaveOutlined, ThunderboltOutlined } from "@ant-design/icons";
import type {
  AggregationRule,
  ColumnProfile,
  MappingContext,
  MappingRule,
  MonitoringBatch,
} from "@/app/services/api/monitoringBatchAPI";
import { getMappingContext, saveBatchMapping } from "@/app/services/api/monitoringBatchAPI";
import styles from "../monitoringData.module.css";

const AGGREGATION_OPTIONS: Array<{ value: AggregationRule; label: string; hint: string }> = [
  { value: "sum", label: "Sum", hint: "Add every reading in the period" },
  { value: "mean", label: "Average", hint: "Mean of readings — for intensities and rates" },
  { value: "median", label: "Median", hint: "Middle value — resists outliers" },
  { value: "min", label: "Minimum", hint: "Lowest reading in the period" },
  { value: "max", label: "Maximum", hint: "Highest reading in the period" },
  { value: "first", label: "First", hint: "Earliest reading in the period" },
  { value: "last", label: "Last", hint: "Latest reading in the period" },
  { value: "delta", label: "Delta (last − first)", hint: "For totalizer/cumulative columns" },
  {
    value: "integrate_over_time",
    label: "Integrate over time",
    hint: "Rate × elapsed time — e.g. kg/h becomes kg",
  },
  { value: "weighted_mean", label: "Weighted average", hint: "Needs a weight column" },
  { value: "count", label: "Count", hint: "Number of readings" },
];

const CONFIDENCE_LABEL: Record<string, { text: string; cls: string }> = {
  name: { text: "name match", cls: "chipName" },
  unit: { text: "unit match", cls: "chipUnit" },
  none: { text: "unmatched", cls: "chipNone" },
};

interface DraftRule extends MappingRule {
  ignored: boolean;
  confidence: "name" | "unit" | "none";
}

interface MappingStageProps {
  localProjectId: string;
  batch: MonitoringBatch;
  onSaved: (batch: MonitoringBatch) => Promise<void>;
  onBack: () => void;
}

function formatNumber(n: number | null) {
  if (n === null || n === undefined) return "—";
  const abs = Math.abs(n);
  if (abs >= 1000000) return n.toExponential(2);
  if (abs >= 1) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return n.toPrecision(3);
}

export default function MappingStage({
  localProjectId,
  batch,
  onSaved,
  onBack,
}: MappingStageProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const [context, setContext] = useState<MappingContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftRule>>({});
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState("");

  const numericColumns = useMemo(
    () => batch.columnProfile.filter((c) => c.type === "numeric"),
    [batch.columnProfile],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getMappingContext(localProjectId, batch.id)
      .then((res) => {
        if (cancelled) return;
        const ctx = res?.data || null;
        setContext(ctx);

        // Saved rules win; otherwise start from the server's suggestions.
        const next: Record<string, DraftRule> = {};
        const saved = new Map((batch.mappingRules || []).map((r) => [r.source_column, r]));
        for (const col of batch.columnProfile.filter((c) => c.type === "numeric")) {
          const savedRule = saved.get(col.name);
          const suggestion = ctx?.suggestions.find((s) => s.source_column === col.name);
          if (savedRule) {
            next[col.name] = {
              ...savedRule,
              ignored: false,
              confidence: suggestion?.confidence || "name",
            };
          } else if (suggestion) {
            next[col.name] = {
              source_column: suggestion.source_column,
              parameter: suggestion.parameter,
              source_unit: suggestion.source_unit,
              component_id: suggestion.component_id,
              input_key: suggestion.input_key,
              target_unit: suggestion.target_unit,
              aggregation: suggestion.aggregation,
              time_basis: null,
              weight_column: null,
              ignored: suggestion.confidence === "none",
              confidence: suggestion.confidence,
            };
          } else {
            next[col.name] = {
              source_column: col.name,
              parameter: col.name,
              source_unit: col.inferredUnit,
              component_id: "",
              input_key: "",
              target_unit: col.inferredUnit,
              aggregation: "sum",
              time_basis: null,
              weight_column: null,
              ignored: true,
              confidence: "none",
            };
          }
        }
        setDrafts(next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load mapping");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [localProjectId, batch.id, batch.columnProfile, batch.mappingRules]);

  const inputOptions = useMemo(() => {
    if (!context) return [];
    return context.components.map((c) => ({
      label: c.componentName,
      options: c.inputs.map((i) => ({
        label: `${i.displayName}${i.unit ? ` (${i.unit})` : ""}${i.hasDatapoint ? " · filled" : ""}`,
        value: `${c.componentId}::${i.inputKey}`,
      })),
    }));
  }, [context]);

  const activeRules = useMemo(
    () => Object.values(drafts).filter((d) => !d.ignored && d.component_id && d.input_key),
    [drafts],
  );

  const readiness = useMemo(() => {
    if (!context) return [];
    return context.components.map((c) => {
      const derived = activeRules.filter((r) => r.component_id === c.componentId).length;
      const filled = c.inputs.filter(
        (i) =>
          i.hasDatapoint ||
          activeRules.some((r) => r.component_id === c.componentId && r.input_key === i.inputKey),
      ).length;
      return {
        componentId: c.componentId,
        componentName: c.componentName,
        filled,
        required: c.inputs.length,
        derived,
      };
    });
  }, [context, activeRules]);

  const update = (column: string, patch: Partial<DraftRule>) => {
    setDrafts((prev) => ({ ...prev, [column]: { ...prev[column], ...patch } }));
  };

  const handleTargetChange = (col: ColumnProfile, value: string | undefined) => {
    if (!value) {
      update(col.name, { component_id: "", input_key: "", ignored: true });
      return;
    }
    const [componentId, inputKey] = value.split("::");
    const target = context?.components
      .find((c) => c.componentId === componentId)
      ?.inputs.find((i) => i.inputKey === inputKey);
    update(col.name, {
      component_id: componentId,
      input_key: inputKey,
      parameter: inputKey,
      target_unit: target?.unit || col.inferredUnit || null,
      ignored: false,
    });
  };

  const persist = async (saveProfileName?: string) => {
    if (activeRules.length === 0) {
      messageApi.warning("Map at least one column to a component input");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const rules: MappingRule[] = activeRules.map((d) => ({
        source_column: d.source_column,
        parameter: d.parameter,
        source_unit: d.source_unit,
        component_id: d.component_id,
        input_key: d.input_key,
        target_unit: d.target_unit,
        aggregation: d.aggregation,
        time_basis: d.time_basis,
        weight_column: d.weight_column,
      }));
      const res = await saveBatchMapping(localProjectId, batch.id, { rules, saveProfileName });
      const data = res?.data;
      if (!data?.batch) throw new Error("Mapping did not save");
      messageApi.success(
        `Normalized ${data.readingsWritten.toLocaleString()} readings from ${rules.length} column${
          rules.length === 1 ? "" : "s"
        }`,
      );
      setProfileOpen(false);
      await onSaved(data.batch);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mapping failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.panel}>
        <Spin />
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      {contextHolder}
      <div className={styles.panelHeader}>
        <div>
          <h3 className={styles.panelTitle}>Map columns to component inputs</h3>
          <p className={styles.panelHint}>
            Each mapped column becomes one component input. Leave a column unmapped if it is
            context rather than a measurement, and keep inputs unmapped when you enter them by
            hand on the Components tab.
          </p>
        </div>
        {context?.profiles.length ? (
          <Select
            placeholder="Load a saved mapping"
            style={{ minWidth: 200 }}
            options={context.profiles.map((p) => ({ label: p.name, value: p.id }))}
            onChange={(id) => {
              const profile = context.profiles.find((p) => p.id === id);
              if (!profile) return;
              setDrafts((prev) => {
                const next = { ...prev };
                for (const rule of profile.rules) {
                  if (!next[rule.source_column]) continue;
                  next[rule.source_column] = {
                    ...next[rule.source_column],
                    ...rule,
                    ignored: false,
                  };
                }
                return next;
              });
              messageApi.success(`Applied "${profile.name}"`);
            }}
          />
        ) : null}
      </div>

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
      ) : null}

      {!context?.components.length ? (
        <Alert
          type="warning"
          showIcon
          message="This GHG entry has no components yet"
          description="Add components on the Components tab first — mapping needs their input keys as targets."
        />
      ) : (
        <>
          <div className={styles.mapTableScroll}>
            <table className={styles.mapTable}>
              <thead>
                <tr>
                  <th style={{ minWidth: 200 }}>Column in file</th>
                  <th style={{ minWidth: 110 }}>Match</th>
                  <th style={{ minWidth: 240 }}>Fills input</th>
                  <th style={{ minWidth: 170 }}>How to aggregate</th>
                  <th style={{ minWidth: 90 }}>From</th>
                  <th style={{ minWidth: 90 }}>To</th>
                </tr>
              </thead>
              <tbody>
                {numericColumns.map((col) => {
                  const draft = drafts[col.name];
                  if (!draft) return null;
                  const conf = CONFIDENCE_LABEL[draft.confidence] || CONFIDENCE_LABEL.none;
                  const value =
                    draft.component_id && draft.input_key
                      ? `${draft.component_id}::${draft.input_key}`
                      : undefined;
                  return (
                    <tr key={col.name} className={draft.ignored ? styles.mapRowIgnored : ""}>
                      <td>
                        <div className={styles.mapColName}>{col.name}</div>
                        <div className={styles.mapColSamples}>
                          {col.samples.slice(0, 3).join(" · ") || "no values"}
                        </div>
                        <div className={styles.mapColStats}>
                          min {formatNumber(col.min)} · avg {formatNumber(col.mean)} · max{" "}
                          {formatNumber(col.max)}
                          {col.nullCount ? ` · ${col.nullCount} blank` : ""}
                        </div>
                      </td>
                      <td>
                        <span className={`${styles.chip} ${styles[conf.cls]}`}>{conf.text}</span>
                      </td>
                      <td>
                        <Select
                          allowClear
                          showSearch
                          optionFilterProp="label"
                          placeholder="Not mapped"
                          style={{ width: "100%" }}
                          value={value}
                          options={inputOptions}
                          onChange={(v) => handleTargetChange(col, v)}
                          size="small"
                        />
                      </td>
                      <td>
                        <Select
                          style={{ width: "100%" }}
                          value={draft.aggregation}
                          disabled={draft.ignored}
                          size="small"
                          onChange={(v) => update(col.name, { aggregation: v })}
                          options={AGGREGATION_OPTIONS.map((o) => ({
                            value: o.value,
                            label: <Tooltip title={o.hint}>{o.label}</Tooltip>,
                          }))}
                        />
                        {draft.aggregation === "weighted_mean" ? (
                          <Select
                            style={{ width: "100%", marginTop: 6 }}
                            placeholder="Weight column"
                            size="small"
                            value={draft.weight_column || undefined}
                            onChange={(v) => update(col.name, { weight_column: v })}
                            options={numericColumns
                              .filter((c) => c.name !== col.name)
                              .map((c) => ({ label: c.name, value: c.name }))}
                          />
                        ) : null}
                      </td>
                      <td>
                        <Input
                          size="small"
                          placeholder="unit"
                          value={draft.source_unit || ""}
                          disabled={draft.ignored}
                          onChange={(e) => update(col.name, { source_unit: e.target.value })}
                        />
                      </td>
                      <td>
                        <Input
                          size="small"
                          placeholder="unit"
                          value={draft.target_unit || ""}
                          disabled={draft.ignored}
                          onChange={(e) => update(col.name, { target_unit: e.target.value })}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className={styles.readinessFooter}>
            <span className={styles.sectionLabel} style={{ margin: 0 }}>
              Inputs covered
            </span>
            {readiness.map((r) => {
              const complete = r.filled >= r.required && r.required > 0;
              return (
                <span
                  key={r.componentId}
                  className={`${styles.readinessChip} ${
                    complete
                      ? styles.readinessChipComplete
                      : r.filled > 0
                        ? styles.readinessChipPartial
                        : ""
                  }`}
                >
                  {r.componentName} {r.filled}/{r.required}
                </span>
              );
            })}
          </div>

          {readiness.some((r) => r.filled < r.required) ? (
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 12 }}
              message="Some inputs are still empty"
              description="Isometric needs every input on a component before it can be synced. Map the rest here, or enter constants such as emission factors on the Components tab before applying."
            />
          ) : null}
        </>
      )}

      <div className={styles.stageActions}>
        <Button onClick={onBack}>Back</Button>
        <Button
          icon={<SaveOutlined />}
          onClick={() => setProfileOpen(true)}
          disabled={activeRules.length === 0}
        >
          Save as reusable mapping
        </Button>
        <span className={styles.stageActionsSpacer} />
        <Button
          type="primary"
          icon={<ThunderboltOutlined />}
          loading={saving}
          disabled={activeRules.length === 0}
          onClick={() => void persist()}
        >
          Normalize and validate
        </Button>
      </div>

      <Modal
        title="Save this mapping for reuse"
        open={profileOpen}
        onCancel={() => setProfileOpen(false)}
        onOk={() => void persist(profileName || "Mapping")}
        okText="Save and continue"
        confirmLoading={saving}
      >
        <p className={styles.panelHint} style={{ marginBottom: 10 }}>
          Next time you upload a file with the same columns for this project, load this mapping
          instead of matching each column again.
        </p>
        <Input
          placeholder="e.g. Injection skid hourly export"
          value={profileName}
          onChange={(e) => setProfileName(e.target.value)}
          maxLength={120}
        />
      </Modal>
    </div>
  );
}
