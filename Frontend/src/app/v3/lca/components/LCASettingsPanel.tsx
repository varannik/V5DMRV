"use client";

import React from "react";
import { Collapse, Empty, InputNumber, Spin } from "antd";
import type { TemplateInputValues } from "../utils/lcaCalculations";
import styles from "../../v3.module.css";

interface LCASettingsPanelProps {
  lcaTemplate: Record<string, unknown> | null;
  templateInputValues: TemplateInputValues;
  loading?: boolean;
  onInputChange: (key: string, value: number | null) => void;
}

export default function LCASettingsPanel({
  lcaTemplate,
  templateInputValues,
  loading,
  onInputChange,
}: LCASettingsPanelProps) {
  if (loading) {
    return (
      <div className={styles.loadingCenter}>
        <Spin />
      </div>
    );
  }

  const templates = (lcaTemplate?.templates as Record<string, unknown>[]) || [];
  if (templates.length === 0) {
    return (
      <Empty description="No LCA template loaded yet. Pull from Isometric or retry template preparation." />
    );
  }

  return (
    <div className={styles.lcaSettingsPanel}>
      {templates.map((tmpl) => (
        <div key={String(tmpl.id || tmpl.name)} className={styles.lcaTemplateBlock}>
          <h3 className={styles.lcaTemplateTitle}>{String(tmpl.name || "LCA template")}</h3>
          <Collapse
            bordered={false}
            items={((tmpl.groups as Record<string, unknown>[]) || []).map((group, gi) => ({
              key: String(gi),
              label: String(group.name || `Group ${gi + 1}`),
              children: (
                <div className={styles.lcaComponentList}>
                  {((group.components as Record<string, unknown>[]) || []).map((comp) => (
                    <div key={String(comp.id)} className={styles.lcaComponentCard}>
                      <div className={styles.lcaComponentName}>
                        {String(comp.displayName || comp.blueprintKey || "Component")}
                      </div>
                      <div className={styles.lcaInputGrid}>
                        {((comp.inputs as Record<string, unknown>[]) || []).map((inp) => {
                          const inputKey = String(inp.inputKey || inp.input_key || "");
                          const storageKey = `${comp.id}_${inputKey}`;
                          const unit = String(
                            inp.compatibleUnit || inp.unit || inp.quantityKind || "",
                          );
                          return (
                            <label key={storageKey} className={styles.lcaInputRow}>
                              <span>{String(inp.displayName || inputKey)}</span>
                              <InputNumber
                                value={templateInputValues[storageKey] ?? undefined}
                                onChange={(value) =>
                                  onInputChange(storageKey, value == null ? null : Number(value))
                                }
                                addonAfter={unit || undefined}
                                style={{ width: "100%" }}
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ),
            }))}
          />
        </div>
      ))}
    </div>
  );
}
