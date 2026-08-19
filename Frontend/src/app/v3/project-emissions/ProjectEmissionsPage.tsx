"use client";

import React, { useMemo, useState } from "react";
import {
  Button,
  Empty,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Spin,
  message,
} from "antd";
import {
  DeleteOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import type { EmissionBlueprint } from "@/app/services/api/isometricAPI";
import V3PageHeader from "../components/V3PageHeader";
import V3PageSkeleton from "../components/V3PageSkeleton";
import { useProjectEmissions } from "../hooks/useProjectEmissions";
import { formatTonnes } from "../utils/format";
import styles from "../v3.module.css";

interface ProjectEmissionsPageProps {
  isometricProjectId: string;
}

export default function ProjectEmissionsPage({
  isometricProjectId,
}: ProjectEmissionsPageProps) {
  const [messageApi, contextHolder] = message.useMessage();
  const {
    components,
    blueprints,
    totalTonnes,
    loading,
    blueprintsLoading,
    adding,
    deletingId,
    error,
    refresh,
    addComponent,
    deleteComponent,
  } = useProjectEmissions(isometricProjectId);

  const [addOpen, setAddOpen] = useState(false);
  const [blueprintSearch, setBlueprintSearch] = useState("");
  const [selectedBlueprint, setSelectedBlueprint] = useState<EmissionBlueprint | null>(null);
  const [inputValues, setInputValues] = useState<Record<string, number | null>>({});

  const filteredBlueprints = useMemo(() => {
    if (!blueprintSearch.trim()) return blueprints;
    const q = blueprintSearch.toLowerCase();
    return blueprints.filter(
      (b) =>
        b.displayName.toLowerCase().includes(q) ||
        b.key.toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [blueprints, blueprintSearch]);

  const existingKeys = useMemo(
    () => new Set(components.map((c) => c.blueprintKey)),
    [components],
  );

  const openAddModal = () => {
    setAddOpen(true);
    setBlueprintSearch("");
    setSelectedBlueprint(null);
    setInputValues({});
  };

  const selectBlueprint = (bp: EmissionBlueprint) => {
    setSelectedBlueprint(bp);
    const init: Record<string, number | null> = {};
    bp.inputs.forEach((inp) => {
      init[inp.inputKey] = null;
    });
    setInputValues(init);
  };

  const handleAdd = async () => {
    if (!selectedBlueprint) return;
    const missing = selectedBlueprint.inputs.filter(
      (inp) => inputValues[inp.inputKey] == null,
    );
    if (missing.length > 0) {
      messageApi.warning(`Fill all inputs: ${missing.map((m) => m.displayName).join(", ")}`);
      return;
    }
    const values = Object.fromEntries(
      Object.entries(inputValues).map(([k, v]) => [k, v as number]),
    );
    const result = await addComponent(selectedBlueprint, values);
    if (result.success) {
      messageApi.success("Emission component added");
      setAddOpen(false);
      setSelectedBlueprint(null);
    } else {
      messageApi.error(result.error || "Failed to add component");
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await deleteComponent(id);
    if (ok) messageApi.success("Component removed");
    else messageApi.error("Failed to delete component");
  };

  return (
    <div className={styles.page}>
      {contextHolder}
      <V3PageHeader
        title="Project emissions"
        meta={
          <span className={styles.totalBadge}>
            Total: {totalTonnes.toFixed(3)} tCO₂e
          </span>
        }
        actions={
          <>
            <Button icon={<ReloadOutlined />} onClick={() => refresh()} loading={loading}>
              Sync
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openAddModal}>
              Add
            </Button>
          </>
        }
      />

      {error ? <div className={styles.inlineError}>{error}</div> : null}

      <section className={styles.mainPanel}>
          {loading ? (
            <V3PageSkeleton rows={4} showHeader={false} />
          ) : components.length === 0 ? (
            <Empty
              description="No emission components yet. Click Add to create one."
              className={styles.emptyBlock}
            />
          ) : (
            <div className={styles.emissionCards}>
              {components.map((comp) => (
                <div key={comp.id} className={styles.emissionCard}>
                  <div className={styles.emissionCardHeader}>
                    <span className={styles.emissionCardName}>{comp.displayName}</span>
                    <span className={styles.emissionCardValue}>
                      {comp.co2eKg != null
                        ? formatTonnes(comp.co2eKg)
                        : "Pending calculation"}
                    </span>
                  </div>
                  <div className={styles.emissionCardFooter}>
                    <span className={styles.emissionCardKey}>{comp.blueprintKey}</span>
                    <Popconfirm
                      title="Delete this emission component?"
                      description="This removes it from Isometric."
                      onConfirm={() => handleDelete(comp.id)}
                      okText="Delete"
                      okButtonProps={{ danger: true }}
                    >
                      <Button
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        loading={deletingId === comp.id}
                      />
                    </Popconfirm>
                  </div>
                </div>
              ))}
            </div>
          )}
      </section>

      <Modal
        title="Add emission component"
        open={addOpen}
        onCancel={() => setAddOpen(false)}
        width={860}
        footer={null}
        destroyOnClose
      >
        <div className={styles.addModalLayout}>
          <div className={styles.blueprintList}>
            <Input
              prefix={<SearchOutlined />}
              placeholder="Search blueprints..."
              value={blueprintSearch}
              onChange={(e) => setBlueprintSearch(e.target.value)}
              allowClear
            />
            <div className={styles.blueprintScroll}>
              {blueprintsLoading ? (
                <div className={styles.loadingCenter}>
                  <Spin />
                </div>
              ) : (
                filteredBlueprints.map((bp) => (
                  <button
                    key={bp.key}
                    type="button"
                    className={`${styles.blueprintItem} ${
                      selectedBlueprint?.key === bp.key ? styles.blueprintItemActive : ""
                    }`}
                    onClick={() => selectBlueprint(bp)}
                  >
                    <span className={styles.blueprintItemName}>{bp.displayName}</span>
                    {existingKeys.has(bp.key) ? (
                      <span className={styles.blueprintItemTag}>Added</span>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </div>
          <div className={styles.blueprintForm}>
            {!selectedBlueprint ? (
              <p className={styles.mutedText}>Select a blueprint from the list.</p>
            ) : (
              <>
                <h4 className={styles.formTitle}>{selectedBlueprint.displayName}</h4>
                {selectedBlueprint.inputs.map((inp) => (
                  <div key={inp.inputKey} className={styles.inputRow}>
                    <label>{inp.displayName}</label>
                    <InputNumber
                      value={inputValues[inp.inputKey]}
                      onChange={(val) =>
                        setInputValues((prev) => ({ ...prev, [inp.inputKey]: val }))
                      }
                      placeholder="Value"
                      style={{ width: "100%" }}
                    />
                    <span className={styles.inputUnit}>{inp.compatibleUnit || "—"}</span>
                  </div>
                ))}
                <Button
                  type="primary"
                  block
                  loading={adding}
                  onClick={handleAdd}
                  style={{ marginTop: 16 }}
                >
                  Add to project
                </Button>
              </>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
