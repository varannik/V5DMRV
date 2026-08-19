"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button, Drawer, Input, InputNumber, Modal, Spin, message } from "antd";
import { CloseOutlined, ExportOutlined } from "@ant-design/icons";
import {
  createIsometricDatapoint,
  deleteIsometricComponent,
  getIsometricComponent,
  getIsometricComponentBlueprint,
  updateIsometricComponent,
} from "@/app/services/api/isometricAPI";
import { parseApiRecord } from "../../utils/parseApi";
import type { RemovalComponent, RemovalComponentInput } from "../types";
import {
  humanizeBlueprintKey,
  isOpaqueIsometricId,
  mergeComponentDetail,
  readBlueprintKey,
  readDisplayName,
  readInputs,
} from "../utils/componentTree";
import { registryProjectPath } from "@/app/shell/types";
import { getRegistryAdapter } from "@/app/shell/registry/adapters";
import type { RegistryEvidenceArtifact } from "@/app/shell/registry/types";
import EvidenceSourcePicker from "@/app/shell/components/EvidenceSourcePicker";
import type { ProvenanceRecord } from "@/app/services/api/monitoringBatchAPI";
import ProvenanceChip from "../../monitoring-data/components/ProvenanceChip";
import styles from "../../v3.module.css";

interface BlueprintDetail {
  key: string;
  displayName: string;
  calculationFormula: string | null;
  description: string | null;
  inputs: Array<{
    inputKey: string;
    displayName: string;
    compatibleUnit?: string | null;
  }>;
}

interface ComponentDetailDrawerProps {
  open: boolean;
  component: RemovalComponent | null;
  projectId: string;
  /** Raw-data provenance keyed `componentId::inputKey`, from useEntryProvenance. */
  provenanceByInput?: Map<string, ProvenanceRecord>;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

function formulaTokens(formula: string | null | undefined): string[] {
  if (!formula) return [];
  return formula.split(/(\s+|=|\+|\-|\*|\/|\(|\))/).filter((t) => t.trim().length > 0);
}

function genRefId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ComponentDetailDrawer({
  open,
  component,
  projectId,
  provenanceByInput,
  onClose,
  onChanged,
}: ComponentDetailDrawerProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<RemovalComponent | null>(null);
  const [blueprint, setBlueprint] = useState<BlueprintDetail | null>(null);
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [inputModal, setInputModal] = useState<{
    inputKey: string;
    displayName: string;
    unit?: string | null;
  } | null>(null);
  const [inputMagnitude, setInputMagnitude] = useState<number | null>(null);
  const [inputUnit, setInputUnit] = useState("");
  const [projectSources, setProjectSources] = useState<RegistryEvidenceArtifact[]>([]);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);
  /** Local drafts until all blueprint inputs have datapoints — Certify overwrites inputs as a full set. */
  const [draftByKey, setDraftByKey] = useState<
    Record<string, { datapointId: string; magnitude: number; unit: string }>
  >({});

  const evidenceHref = registryProjectPath("isometric", projectId, "evidence");
  const adapter = getRegistryAdapter("isometric");

  const loadSources = useCallback(async () => {
    if (!projectId || !adapter.listEvidenceArtifacts) return;
    setLoadingSources(true);
    try {
      setProjectSources(await adapter.listEvidenceArtifacts(projectId));
    } catch {
      setProjectSources([]);
    } finally {
      setLoadingSources(false);
    }
  }, [adapter, projectId]);

  const load = useCallback(async () => {
    if (!component?.id) return;
    if (!/^cmp_/i.test(component.id)) {
      messageApi.error(
        "Invalid component id — Certify requires cmp_… (not attribution rvc_…).",
      );
      setDetail(component);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getIsometricComponent(component.id);
      const raw = parseApiRecord<Record<string, unknown>>(res) || {};
      const merged = mergeComponentDetail(component, raw);
      setDetail(merged);
      setDescriptionDraft(merged.description || "");

      const bpKey = merged.blueprintKey || readBlueprintKey(raw);
      if (bpKey) {
        try {
          const bpRes = await getIsometricComponentBlueprint(bpKey);
          const bp = parseApiRecord<Record<string, unknown>>(bpRes) || {};
          const bpInputs = Array.isArray(bp.inputs) ? (bp.inputs as Record<string, unknown>[]) : [];
          setBlueprint({
            key: String(bp.key || bpKey),
            displayName: readDisplayName({
              display_name: bp.display_name,
              name: bp.name,
              component_blueprint_key: bpKey,
            }),
            calculationFormula:
              (bp.calculation_formula as string) ||
              (bp.formula as string) ||
              (bpKey ? `${bpKey} = ${bpKey}` : null),
            description: bp.description != null ? String(bp.description) : null,
            inputs: bpInputs.map((inp) => ({
              inputKey: String(inp.input_key || inp.inputKey || ""),
              displayName: String(
                inp.display_name || inp.displayName || inp.input_key || "Input",
              ),
              compatibleUnit:
                (inp.compatible_unit as string) ||
                (inp.compatibleUnit as string) ||
                null,
            })),
          });

          if (merged.inputs.length === 0 && bpInputs.length > 0) {
            setDetail({
              ...merged,
              inputs: readInputs({ inputs: bpInputs }),
              missingInputs: true,
              tags: merged.tags.includes("Missing inputs")
                ? merged.tags
                : [...merged.tags, "Missing inputs"],
            });
          }
        } catch {
          setBlueprint({
            key: bpKey,
            displayName: humanizeBlueprintKey(bpKey),
            calculationFormula: `${bpKey} = ${bpKey}`,
            description: null,
            inputs: [],
          });
        }
      } else {
        setBlueprint(null);
      }
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to load component");
      setDetail(component);
    } finally {
      setLoading(false);
    }
  }, [component, messageApi]);

  useEffect(() => {
    if (open && component) {
      void load();
      void loadSources();
      setEditingDescription(false);
      setInputModal(null);
      setSelectedSourceIds([]);
      setDraftByKey({});
    } else if (!open) {
      setDetail(null);
      setBlueprint(null);
      setDraftByKey({});
    }
  }, [open, component, load, loadSources]);

  const title =
    detail?.displayName && !isOpaqueIsometricId(detail.displayName)
      ? detail.displayName
      : blueprint?.displayName || "Component";

  const baseInputs: RemovalComponentInput[] =
    detail?.inputs?.length
      ? detail.inputs
      : (blueprint?.inputs || []).map((inp) => ({
          inputKey: inp.inputKey,
          displayName: inp.displayName,
          datapointId: null,
          currentValue: null,
        }));

  // Merge server inputs with local drafts so one-at-a-time adds show immediately
  const requiredKeys =
    blueprint?.inputs?.map((b) => b.inputKey).filter(Boolean) ||
    baseInputs.map((i) => i.inputKey).filter(Boolean);

  const inputs: RemovalComponentInput[] = (() => {
    const byKey = new Map(baseInputs.map((i) => [i.inputKey, { ...i }]));
    for (const key of requiredKeys) {
      if (!byKey.has(key)) {
        const bp = blueprint?.inputs.find((b) => b.inputKey === key);
        byKey.set(key, {
          inputKey: key,
          displayName: bp?.displayName || humanizeBlueprintKey(key),
          datapointId: null,
          currentValue: null,
        });
      }
    }
    for (const [key, draft] of Object.entries(draftByKey)) {
      const prev = byKey.get(key);
      byKey.set(key, {
        inputKey: key,
        displayName: prev?.displayName || humanizeBlueprintKey(key),
        datapointId: draft.datapointId,
        currentValue: { magnitude: draft.magnitude, unit: draft.unit },
      });
    }
    return requiredKeys.length > 0
      ? requiredKeys.map((k) => byKey.get(k)!).filter(Boolean)
      : Array.from(byKey.values());
  })();

  const filledInputs = inputs.filter((inp) => Boolean(inp.datapointId));
  const allInputsReady =
    requiredKeys.length > 0 &&
    requiredKeys.every((key) => {
      const inp = inputs.find((i) => i.inputKey === key);
      return Boolean(inp?.datapointId);
    });
  const inputsRequired = !allInputsReady;

  const syncInputsToCertify = async (
    componentId: string,
    nextInputs: RemovalComponentInput[],
  ) => {
    const payload = nextInputs
      .filter((inp) => inp.inputKey && inp.datapointId)
      .map((inp) => ({
        __typename: "CreateComponentScalarInput" as const,
        input_key: inp.inputKey,
        datapoint_id: inp.datapointId as string,
      }));
    if (payload.length === 0) return;
    await updateIsometricComponent(componentId, { inputs: payload });
  };

  const createDatapointForInput = async (
    inputKey: string,
    displayName: string,
    magnitude: number,
    unit: string,
    evidenceIds: string[],
  ): Promise<string> => {
    const name = `${title} — ${displayName}`;
    if (adapter.createMeasuredValue) {
      const created = await adapter.createMeasuredValue({
        projectId,
        displayName: name,
        description: `${displayName} input for ${title}`,
        magnitude,
        unit,
        evidenceIds,
        type: "REPORTED",
        quantityKind: inputKey,
        supplierReferenceId: genRefId(`dp_${inputKey}`),
      });
      return created.id;
    }
    const dpRes = await createIsometricDatapoint({
      project_id: projectId,
      quantity: { magnitude, unit },
      display_name: name,
      description: `${displayName} input for ${title}`,
      type: "REPORTED",
      source_ids: evidenceIds,
      supplier_reference_id: genRefId(`dp_${inputKey}`),
    });
    const id =
      dpRes?.data?.id || dpRes?.id || parseApiRecord<{ id?: string }>(dpRes)?.id;
    if (!id) throw new Error(`No datapoint id returned for ${inputKey}`);
    return String(id);
  };

  const buildMergedInputs = (
    nextDraft: Record<string, { datapointId: string; magnitude: number; unit: string }>,
  ): RemovalComponentInput[] =>
    requiredKeys.map((key) => {
      const draft = nextDraft[key];
      const existing = inputs.find((i) => i.inputKey === key);
      if (draft) {
        return {
          inputKey: key,
          displayName: existing?.displayName || humanizeBlueprintKey(key),
          datapointId: draft.datapointId,
          currentValue: { magnitude: draft.magnitude, unit: draft.unit },
        };
      }
      return (
        existing || {
          inputKey: key,
          displayName: humanizeBlueprintKey(key),
          datapointId: null,
          currentValue: null,
        }
      );
    });

  const maybeSyncAll = async (
    nextDraft: Record<string, { datapointId: string; magnitude: number; unit: string }>,
  ) => {
    if (!detail?.id) return;
    const merged = buildMergedInputs(nextDraft);
    const ready =
      requiredKeys.length > 0 &&
      requiredKeys.every((key) => Boolean(merged.find((i) => i.inputKey === key)?.datapointId));
    if (!ready) return false;
    await syncInputsToCertify(detail.id, merged);
    setDraftByKey({});
    await onChanged();
    await load();
    return true;
  };

  const handleSaveDescription = async () => {
    if (!detail?.id) return;
    setSaving(true);
    try {
      await updateIsometricComponent(detail.id, { description: descriptionDraft });
      messageApi.success("Description saved");
      setEditingDescription(false);
      await onChanged();
      await load();
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to save description");
    } finally {
      setSaving(false);
    }
  };

  const handleAddInput = async () => {
    if (!detail?.id || !inputModal || inputMagnitude == null) return;
    if (projectSources.length > 0 && selectedSourceIds.length === 0) {
      messageApi.warning("Select at least one evidence source for this datapoint");
      return;
    }
    setSaving(true);
    try {
      const unit = inputUnit || inputModal.unit || "kg";
      const datapointId = await createDatapointForInput(
        inputModal.inputKey,
        inputModal.displayName,
        inputMagnitude,
        unit,
        selectedSourceIds,
      );

      const nextDraft = {
        ...draftByKey,
        [inputModal.inputKey]: {
          datapointId,
          magnitude: inputMagnitude,
          unit,
        },
      };
      setDraftByKey(nextDraft);

      const synced = await maybeSyncAll(nextDraft);
      if (synced) {
        messageApi.success("All inputs synced to component");
      } else {
        const filled = Object.keys(nextDraft).length;
        const remaining = requiredKeys.length - filled;
        messageApi.success(
          `Input saved (${filled}/${requiredKeys.length}). Add ${remaining} more to sync the component.`,
        );
      }

      setInputModal(null);
      setInputMagnitude(null);
      setSelectedSourceIds([]);
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Failed to add input");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!detail?.id) return;
    Modal.confirm({
      title: "Delete component?",
      content: "This removes the component from Isometric Certify.",
      okText: "Delete",
      okButtonProps: { danger: true },
      onOk: async () => {
        await deleteIsometricComponent(detail.id);
        messageApi.success("Component deleted");
        onClose();
        await onChanged();
      },
    });
  };

  return (
    <>
      {contextHolder}
      <Drawer
        open={open}
        onClose={onClose}
        width={520}
        closable={false}
        destroyOnClose
        className={styles.componentDrawer}
        styles={{ body: { padding: 0 }, header: { display: "none" } }}
      >
        <div className={styles.componentDrawerInner}>
          <header className={styles.componentDrawerHeader}>
            <div className={styles.componentDrawerTitleRow}>
              <span className={styles.componentDrawerTitlePill}>{title}</span>
              {inputsRequired ? (
                <span className={styles.componentDrawerBadge}>Inputs required</span>
              ) : null}
            </div>
            <button
              type="button"
              className={styles.componentDrawerClose}
              aria-label="Close"
              onClick={onClose}
            >
              <CloseOutlined />
            </button>
          </header>

          {loading ? (
            <div className={styles.loadingCenter}>
              <Spin />
            </div>
          ) : (
            <div className={styles.componentDrawerBody}>
              <section className={styles.componentDrawerSection}>
                <h3 className={styles.componentDrawerSectionLabel}>
                  Inputs
                  {requiredKeys.length > 0 ? (
                    <span className={styles.componentDrawerMuted} style={{ marginLeft: 8 }}>
                      {filledInputs.length}/{requiredKeys.length} filled
                    </span>
                  ) : null}
                </h3>
                {inputsRequired && filledInputs.length > 0 ? (
                  <p className={styles.componentDrawerMuted}>
                    Certify syncs inputs as a full set. Add the remaining values, then the
                    component will update automatically. Or upload raw readings on the Raw
                    data tab to fill every component from measured data at once.
                  </p>
                ) : null}
                {inputs.length === 0 ? (
                  <p className={styles.componentDrawerMuted}>No inputs defined for this blueprint.</p>
                ) : (
                  inputs.map((inp) => {
                    const hasValue = Boolean(inp.currentValue || inp.datapointId);
                    const prov =
                      provenanceByInput?.get(`${detail?.id || ""}::${inp.inputKey}`) ||
                      (inp.datapointId
                        ? Array.from(provenanceByInput?.values() || []).find(
                            (r) => r.datapointId === inp.datapointId,
                          )
                        : undefined);
                    return (
                      <div key={inp.inputKey || inp.displayName} className={styles.componentDrawerRow}>
                        <span className={styles.componentDrawerRowLabel}>
                          {inp.displayName || humanizeBlueprintKey(inp.inputKey)}
                          {prov ? (
                            <span style={{ marginLeft: 6 }}>
                              <ProvenanceChip record={prov} compact />
                            </span>
                          ) : null}
                        </span>
                        {hasValue && inp.currentValue ? (
                          <span className={styles.componentDrawerRowValue}>
                            {inp.currentValue.magnitude} {inp.currentValue.unit}
                          </span>
                        ) : hasValue && inp.datapointId ? (
                          <span className={styles.componentDrawerRowValue}>Linked</span>
                        ) : (
                          <button
                            type="button"
                            className={styles.componentDrawerAddLink}
                            onClick={() => {
                              const bpInp = blueprint?.inputs.find(
                                (b) => b.inputKey === inp.inputKey,
                              );
                              setInputModal({
                                inputKey: inp.inputKey,
                                displayName: inp.displayName || inp.inputKey,
                                unit: bpInp?.compatibleUnit,
                              });
                              setInputUnit(bpInp?.compatibleUnit || "");
                              setInputMagnitude(null);
                              setSelectedSourceIds([]);
                              void loadSources();
                            }}
                          >
                            + Add
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </section>

              <section className={styles.componentDrawerSection}>
                <h3 className={styles.componentDrawerSectionLabel}>Description</h3>
                {editingDescription ? (
                  <div className={styles.componentDrawerDescEdit}>
                    <Input.TextArea
                      rows={3}
                      value={descriptionDraft}
                      onChange={(e) => setDescriptionDraft(e.target.value)}
                      placeholder="Add a description"
                    />
                    <div className={styles.componentDrawerDescActions}>
                      <Button size="small" onClick={() => setEditingDescription(false)}>
                        Cancel
                      </Button>
                      <Button
                        size="small"
                        type="primary"
                        loading={saving}
                        onClick={() => void handleSaveDescription()}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : detail?.description ? (
                  <button
                    type="button"
                    className={styles.componentDrawerDescText}
                    onClick={() => setEditingDescription(true)}
                  >
                    {detail.description}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.componentDrawerAddLink}
                    onClick={() => {
                      setDescriptionDraft("");
                      setEditingDescription(true);
                    }}
                  >
                    + Add
                  </button>
                )}
              </section>

              <section className={styles.componentDrawerSection}>
                <h3 className={styles.componentDrawerSectionLabel}>Blueprint details</h3>
                <div className={styles.componentDrawerMeta}>
                  <div className={styles.componentDrawerMetaRow}>
                    <span className={styles.componentDrawerMetaKey}>Blueprint</span>
                    <span className={styles.componentDrawerMetaVal}>
                      {blueprint?.displayName || "—"}
                      {blueprint?.key ? (
                        <ExportOutlined className={styles.componentDrawerExtIcon} />
                      ) : null}
                    </span>
                  </div>
                  <div className={styles.componentDrawerMetaRow}>
                    <span className={styles.componentDrawerMetaKey}>Key</span>
                    <code className={styles.componentDrawerCode}>
                      {blueprint?.key || detail?.blueprintKey || "—"}
                    </code>
                  </div>
                  <div className={styles.componentDrawerMetaRow}>
                    <span className={styles.componentDrawerMetaKey}>Calculation</span>
                    <div className={styles.componentDrawerFormula}>
                      {formulaTokens(
                        blueprint?.calculationFormula ||
                          (blueprint?.key ? `${blueprint.key} = ${blueprint.key}` : null),
                      ).map((tok, i) =>
                        tok === "=" || tok === "+" || tok === "-" || tok === "*" || tok === "/" ? (
                          <span key={`${tok}-${i}`} className={styles.componentDrawerFormulaOp}>
                            {tok}
                          </span>
                        ) : (
                          <code key={`${tok}-${i}`} className={styles.componentDrawerFormulaToken}>
                            {tok}
                          </code>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          <footer className={styles.componentDrawerFooter}>
            <Button danger onClick={handleDelete} disabled={!detail?.id || loading}>
              Delete
            </Button>
            <Button type="primary" onClick={onClose} className={styles.componentDrawerDone}>
              Done
            </Button>
          </footer>
        </div>
      </Drawer>

      <Modal
        title={`Add input — ${inputModal?.displayName || ""}`}
        open={Boolean(inputModal)}
        onCancel={() => setInputModal(null)}
        onOk={() => void handleAddInput()}
        okText="Add"
        confirmLoading={saving}
        okButtonProps={{
          disabled:
            inputMagnitude == null ||
            (projectSources.length > 0 && selectedSourceIds.length === 0),
        }}
      >
        <div className={styles.componentDrawerInputForm}>
          <label>Magnitude</label>
          <InputNumber
            style={{ width: "100%" }}
            value={inputMagnitude ?? undefined}
            onChange={(v) => setInputMagnitude(typeof v === "number" ? v : null)}
          />
          <label>Unit</label>
          <Input
            value={inputUnit}
            onChange={(e) => setInputUnit(e.target.value)}
            placeholder={inputModal?.unit || "kg"}
          />
          <label>Evidence sources</label>
          <EvidenceSourcePicker
            artifacts={projectSources}
            value={selectedSourceIds}
            onChange={setSelectedSourceIds}
            loading={loadingSources}
            evidenceHref={evidenceHref}
            emptyHint="No synced sources yet."
          />
        </div>
      </Modal>
    </>
  );
}
