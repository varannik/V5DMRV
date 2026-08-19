"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Button, Empty, Input, Modal, Spin, Upload, message } from "antd";
import {
  DownloadOutlined,
  ExperimentOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { monitoringEntryHref } from "@/app/shell/workspaceLinks";
import {
  createIsometricComponent,
  getIsometricComponentBlueprint,
  getIsometricComponentBlueprints,
  getIsometricSources,
  updateIsometricRemovalComponents,
} from "@/app/services/api/isometricAPI";
import V3StatusBadge from "../../components/V3StatusBadge";
import { formatTonnes } from "../../utils/format";
import { parseApiNodes, parseApiRecord } from "../../utils/parseApi";
import type { RemovalComponent } from "../types";
import {
  buildComponentTree,
  filterComponents,
  isOpaqueIsometricId,
} from "../utils/componentTree";
import {
  buildComponentsInputsTemplateCsv,
  parseEntryComponentsInputsCsv,
} from "../utils/parseComponentInputsCsv";
import { importEntryComponentsFromCsv } from "../utils/importEntryComponentsFromCsv";
import ComponentDetailDrawer from "./ComponentDetailDrawer";
import ProvenanceChip from "../../monitoring-data/components/ProvenanceChip";
import { useEntryProvenance } from "../../monitoring-data/hooks/useEntryProvenance";
import styles from "../../v3.module.css";

interface ComponentsTabProps {
  removalId: string;
  projectId: string;
  localProjectId?: string | null;
  components: RemovalComponent[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export default function ComponentsTab({
  removalId,
  projectId,
  localProjectId,
  components,
  loading,
  onRefresh,
}: ComponentsTabProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    stored: true,
    emitted: true,
  });
  const [addOpen, setAddOpen] = useState(false);
  const [blueprints, setBlueprints] = useState<Record<string, unknown>[]>([]);
  const [blueprintsLoading, setBlueprintsLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selectedBlueprint, setSelectedBlueprint] = useState<Record<string, unknown> | null>(
    null,
  );
  const [activeComponent, setActiveComponent] = useState<RemovalComponent | null>(null);
  const [csvImporting, setCsvImporting] = useState(false);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const { byComponent, byComponentInput } = useEntryProvenance(
    localProjectId ?? null,
    removalId,
  );

  const rawDataHref = projectId
    ? monitoringEntryHref(localProjectId, projectId, removalId, "raw-data")
    : null;

  const filtered = useMemo(
    () => filterComponents(components, search),
    [components, search],
  );
  const tree = useMemo(() => buildComponentTree(filtered), [filtered]);

  const toggleGroup = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openAdd = async () => {
    setAddOpen(true);
    setBlueprintsLoading(true);
    try {
      const res = await getIsometricComponentBlueprints();
      setBlueprints(parseApiNodes(res));
    } catch {
      messageApi.error("Failed to load component blueprints");
    } finally {
      setBlueprintsLoading(false);
    }
  };

  const handleAdd = async () => {
    if (!selectedBlueprint) return;
    setAdding(true);
    try {
      const key = String(selectedBlueprint.key || selectedBlueprint.id || "");
      const displayName = String(
        selectedBlueprint.display_name || selectedBlueprint.name || key,
      );
      const createRes = await createIsometricComponent({
        component_blueprint_key: key,
        project_id: projectId,
        display_name: displayName,
        description: `Added from MinRV for removal ${removalId}`,
        activity_started_at: new Date().toISOString().slice(0, 10),
        activity_completed_at: new Date().toISOString().slice(0, 10),
        inputs: [],
        supplier_reference_id: `v3_${Date.now()}`,
      });
      const componentId = createRes?.data?.id || createRes?.id;
      if (componentId) {
        await updateIsometricRemovalComponents(removalId, {
          components_to_add: [
            {
              component_id: componentId,
              attribution_factor: 1,
              component_group_key: "miscellaneous",
            },
          ],
        });
        messageApi.success("Component added");
        setAddOpen(false);
        await onRefresh();
      } else {
        messageApi.error("Component creation returned no ID");
      }
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to add component");
    } finally {
      setAdding(false);
    }
  };

  const downloadTemplate = async () => {
    if (components.length === 0) {
      messageApi.warning("Add components to this GHG entry before downloading a template");
      return;
    }
    setTemplateLoading(true);
    try {
      const enriched = await Promise.all(
        components.map(async (c) => {
          if (c.inputs?.length) {
            return {
              id: c.id,
              displayName: c.displayName,
              blueprintKey: c.blueprintKey,
              inputs: c.inputs,
            };
          }
          if (!c.blueprintKey) {
            return {
              id: c.id,
              displayName: c.displayName,
              blueprintKey: c.blueprintKey,
              inputs: [],
            };
          }
          try {
            const bpRes = await getIsometricComponentBlueprint(c.blueprintKey);
            const bp = parseApiRecord<Record<string, unknown>>(bpRes) || {};
            const bpInputs = Array.isArray(bp.inputs)
              ? (bp.inputs as Record<string, unknown>[])
              : [];
            return {
              id: c.id,
              displayName: c.displayName,
              blueprintKey: c.blueprintKey,
              inputs: bpInputs.map((inp) => ({
                inputKey: String(inp.input_key || inp.inputKey || ""),
                displayName: String(
                  inp.display_name || inp.displayName || inp.input_key || "",
                ),
                currentValue: {
                  unit: String(
                    inp.compatible_unit || inp.compatibleUnit || "",
                  ),
                },
              })),
            };
          } catch {
            return {
              id: c.id,
              displayName: c.displayName,
              blueprintKey: c.blueprintKey,
              inputs: [],
            };
          }
        }),
      );

      const csv = buildComponentsInputsTemplateCsv(enriched);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ghg-entry-${removalId}-components-inputs.csv`;
      a.click();
      URL.revokeObjectURL(url);
      messageApi.success("Template downloaded — fill values and upload");
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to build template");
    } finally {
      setTemplateLoading(false);
    }
  };

  const handleCsvUpload = async (file: File) => {
    if (components.length === 0) {
      messageApi.warning("Add components to this GHG entry before uploading CSV");
      return false;
    }
    setCsvImporting(true);
    try {
      const text = await file.text();
      const rows = parseEntryComponentsInputsCsv(text);

      let evidenceIds: string[] = [];
      try {
        const sourcesRes = await getIsometricSources({ project_id: projectId });
        const sources = parseApiNodes(sourcesRes);
        evidenceIds = sources
          .map((s) => String((s as { id?: string }).id || ""))
          .filter(Boolean);
      } catch {
        evidenceIds = [];
      }

      const result = await importEntryComponentsFromCsv({
        projectId,
        components,
        rows,
        evidenceIds,
      });

      await onRefresh();

      const parts: string[] = [
        `Created ${result.inputsCreated} datapoint${result.inputsCreated === 1 ? "" : "s"}`,
        `synced ${result.componentsSynced}/${result.componentsTouched} component${result.componentsTouched === 1 ? "" : "s"}`,
      ];
      if (result.incompleteComponents.length) {
        parts.push(
          `partial: ${result.incompleteComponents
            .map((c) => `${c.name} (${c.filled}/${c.required})`)
            .join(", ")}`,
        );
      }
      if (result.skippedUnknownComponents.length) {
        parts.push(`unknown ids: ${result.skippedUnknownComponents.join(", ")}`);
      }
      if (result.unmatchedKeys.length) {
        parts.push(`unmatched keys: ${result.unmatchedKeys.slice(0, 5).join(", ")}`);
      }

      if (result.inputsCreated === 0) {
        messageApi.warning(parts.join(" · ") || "No matching rows imported");
      } else {
        messageApi.success(parts.join(" · "));
      }
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "CSV import failed");
    } finally {
      setCsvImporting(false);
    }
    return false;
  };

  if (loading) {
    return (
      <div className={styles.loadingCenter}>
        <Spin />
      </div>
    );
  }

  return (
    <div className={styles.entryTabPanel}>
      {contextHolder}
      <div className={styles.componentsToolbar}>
        <Input
          prefix={<SearchOutlined />}
          placeholder="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          className={styles.componentsSearch}
        />
        <div className={styles.componentsToolbarActions}>
          {rawDataHref ? (
            <Link href={rawDataHref}>
              <Button icon={<ExperimentOutlined />}>Fill from raw data</Button>
            </Link>
          ) : null}
          <Button
            type="text"
            size="small"
            onClick={() => setManualOpen((v) => !v)}
            className={styles.componentDrawerMuted}
          >
            {manualOpen ? "Hide manual totals" : "Enter totals manually"}
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => onRefresh()}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openAdd}>
            Add
          </Button>
        </div>
      </div>

      {manualOpen ? (
        <div className={styles.manualTotalsPanel}>
          <div className={styles.componentsToolbarActions}>
            <Button
              icon={<DownloadOutlined />}
              onClick={() => void downloadTemplate()}
              loading={templateLoading}
              disabled={components.length === 0}
            >
              CSV template
            </Button>
            <Upload
              accept=".csv,text/csv"
              showUploadList={false}
              beforeUpload={(file) => {
                void handleCsvUpload(file);
                return false;
              }}
              disabled={csvImporting || components.length === 0}
            >
              <Button
                icon={<UploadOutlined />}
                loading={csvImporting}
                disabled={components.length === 0}
              >
                Upload CSV
              </Button>
            </Upload>
          </div>
          <p className={styles.componentDrawerMuted} style={{ margin: "10px 0 0" }}>
            One CSV of pre-computed totals for every component on this entry. Columns:{" "}
            <code>component_id</code>, <code>input_key</code>, <code>value</code>, optional{" "}
            <code>unit</code>. Values entered this way carry no measurement trail, so prefer
            the Raw data tab where the underlying readings can be checked.
          </p>
        </div>
      ) : null}

      {tree.length === 0 ? (
        <Empty description="No components on this GHG entry yet" />
      ) : (
        tree.map((group) => (
          <div key={group.key} className={styles.componentGroup}>
            <button
              type="button"
              className={styles.componentGroupHeader}
              onClick={() => toggleGroup(group.key)}
            >
              <span>{expanded[group.key] ? "▾" : "▸"}</span>
              <span>
                {group.label} ({group.children.reduce((n, c) => n + c.components.length, 0)})
              </span>
              <span className={styles.componentGroupTotal}>
                {formatTonnes(group.totalKg)}
              </span>
            </button>
            {expanded[group.key]
              ? group.children.map((subgroup) => (
                  <div key={subgroup.key} className={styles.componentSubgroup}>
                    <div className={styles.componentSubgroupHeader}>
                      <span>
                        {subgroup.label} ({subgroup.components.length})
                      </span>
                      <span>{formatTonnes(subgroup.totalKg)}</span>
                    </div>
                    {subgroup.components.map((component) => {
                      const label = isOpaqueIsometricId(component.displayName)
                        ? "Component"
                        : component.displayName;
                      const visibleTags = component.tags.filter(
                        (tag) => !isOpaqueIsometricId(tag),
                      );
                      const isComplete = !component.missingInputs;
                      const prov = byComponent.get(component.id);
                      return (
                        <button
                          key={component.id}
                          type="button"
                          className={`${styles.componentRow} ${
                            isComplete ? styles.componentRowComplete : ""
                          }`}
                          onClick={() => setActiveComponent(component)}
                        >
                          <div className={styles.componentRowMain}>
                            <span className={styles.componentRowName}>{label}</span>
                            <div className={styles.componentTags}>
                              {isComplete ? (
                                <V3StatusBadge label="Complete" variant="verified" />
                              ) : null}
                              {prov?.length ? <ProvenanceChip record={prov[0]} /> : null}
                              {visibleTags.map((tag) => (
                                <V3StatusBadge
                                  key={`${component.id}-${tag}`}
                                  label={tag}
                                  variant={tag === "Missing inputs" ? "missing" : "default"}
                                />
                              ))}
                            </div>
                          </div>
                          <span className={styles.componentRowValue}>
                            {component.co2eKg != null
                              ? formatTonnes(component.co2eKg)
                              : isComplete
                                ? "—"
                                : "0 tCO₂e"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))
              : null}
          </div>
        ))
      )}

      <ComponentDetailDrawer
        open={Boolean(activeComponent)}
        component={activeComponent}
        projectId={projectId}
        provenanceByInput={byComponentInput}
        onClose={() => setActiveComponent(null)}
        onChanged={onRefresh}
      />

      <Modal
        title="Add component"
        open={addOpen}
        onCancel={() => setAddOpen(false)}
        onOk={handleAdd}
        okText="Add"
        confirmLoading={adding}
        okButtonProps={{ disabled: !selectedBlueprint }}
      >
        {blueprintsLoading ? (
          <div className={styles.loadingCenter}>
            <Spin />
          </div>
        ) : (
          <div className={styles.blueprintScroll}>
            {blueprints.map((bp) => {
              const key = String(bp.key || bp.id || "");
              const label = String(bp.display_name || bp.name || key);
              return (
                <button
                  key={key}
                  type="button"
                  className={`${styles.blueprintItem} ${
                    selectedBlueprint === bp ? styles.blueprintItemActive : ""
                  }`}
                  onClick={() => setSelectedBlueprint(bp)}
                >
                  <span className={styles.blueprintItemName}>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
