"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Modal, Radio, Spin } from "antd";
import { InfoCircleOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import {
  createIsometricRemoval,
  getIsometricRemovalTemplateDetail,
  getIsometricRemovalTemplates,
} from "@/app/services/api/isometricAPI";
import V3StatusBadge from "../../components/V3StatusBadge";
import styles from "../../v3.module.css";

export interface RemovalTemplateOption {
  id: string;
  name: string;
  type: string;
  description: string | null;
}

interface LoadTemplateModalProps {
  open: boolean;
  isometricProjectId: string;
  onClose: () => void;
  onCreated: (removalId: string) => void;
}

function genRefId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeTemplates(payload: unknown): RemovalTemplateOption[] {
  const root = payload as Record<string, unknown> | null;
  const data = (root?.data ?? root) as Record<string, unknown> | unknown[] | null;
  const nodes = Array.isArray(data)
    ? data
    : Array.isArray((data as Record<string, unknown>)?.nodes)
      ? ((data as Record<string, unknown>).nodes as unknown[])
      : Array.isArray((data as Record<string, unknown>)?.items)
        ? ((data as Record<string, unknown>).items as unknown[])
        : [];

  return nodes
    .map((raw) => {
      const t = raw as Record<string, unknown>;
      const protocol =
        (t.protocol as Record<string, unknown> | undefined) ||
        (t.methodology as Record<string, unknown> | undefined);
      const protocolName =
        (typeof t.protocol_name === "string" && t.protocol_name) ||
        (typeof t.methodology_name === "string" && t.methodology_name) ||
        (typeof protocol?.name === "string" && protocol.name) ||
        (typeof protocol?.display_name === "string" && protocol.display_name) ||
        null;
      const description =
        (typeof t.description === "string" && t.description) ||
        (protocolName ? `Based on the ${protocolName} protocol` : null);
      const id = String(t.id || "");
      if (!id) return null;
      return {
        id,
        name: String(t.name || t.display_name || t.title || "Untitled template"),
        type: String(t.type || t.credit_type || "REMOVAL").toUpperCase(),
        description,
      } satisfies RemovalTemplateOption;
    })
    .filter(Boolean) as RemovalTemplateOption[];
}

function extractTemplateComponents(detail: unknown, fallback: RemovalTemplateOption) {
  const root = (detail as Record<string, unknown>)?.data ?? detail;
  const tpl = (root || fallback) as Record<string, unknown>;
  const components: { id: string }[] = [];

  if (Array.isArray(tpl.groups)) {
    for (const group of tpl.groups as Record<string, unknown>[]) {
      if (Array.isArray(group.components)) {
        for (const c of group.components as Record<string, unknown>[]) {
          if (c.id) components.push({ id: String(c.id) });
        }
      }
    }
  }

  if (components.length === 0) {
    const flat =
      (tpl.removal_template_components as unknown[]) ||
      (tpl.components as unknown[]) ||
      [];
    if (Array.isArray(flat)) {
      for (const c of flat as Record<string, unknown>[]) {
        if (c.id) components.push({ id: String(c.id) });
      }
    }
  }

  return components;
}

export default function LoadTemplateModal({
  open,
  isometricProjectId,
  onClose,
  onCreated,
}: LoadTemplateModalProps) {
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<RemovalTemplateOption[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    if (!isometricProjectId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getIsometricRemovalTemplates(isometricProjectId);
      if (res?.success === false) {
        throw new Error(res.message || "Failed to load templates");
      }
      const list = normalizeTemplates(res);
      setTemplates(list);
      setSelectedId(list.length === 1 ? list[0].id : null);
    } catch (err) {
      setTemplates([]);
      setSelectedId(null);
      setError(err instanceof Error ? err.message : "Failed to load templates");
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId]);

  useEffect(() => {
    if (!open) return;
    setSelectedId(null);
    setError(null);
    void loadTemplates();
  }, [open, loadTemplates]);

  const handleCreate = async () => {
    if (!selectedId) return;
    const selected = templates.find((t) => t.id === selectedId);
    if (!selected) return;

    setCreating(true);
    setError(null);
    try {
      let detail: unknown = selected;
      try {
        const detailRes = await getIsometricRemovalTemplateDetail(
          isometricProjectId,
          selectedId,
        );
        detail = detailRes?.success !== false ? detailRes : selected;
      } catch {
        detail = selected;
      }

      const components = extractTemplateComponents(detail, selected);
      const removalTemplateComponents = components.map((c) => ({
        removal_template_component_id: c.id,
        inputs: [],
      }));

      const today = dayjs().format("YYYY-MM-DD");
      const startOn = dayjs().startOf("month").format("YYYY-MM-DD");

      const result = await createIsometricRemoval({
        project_id: isometricProjectId,
        removal_template_id: selectedId,
        supplier_reference_id: genRefId("removal"),
        started_on: startOn,
        completed_on: today,
        removal_template_components: removalTemplateComponents,
      });

      if (result?.success === false) {
        throw new Error(result.message || "Failed to create GHG entry");
      }

      const removalId = String(
        result?.data?.id || result?.id || "",
      );
      if (!removalId) {
        throw new Error("Creation returned no GHG entry id");
      }

      onCreated(removalId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create GHG entry");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      title="Load template"
      open={open}
      onCancel={onClose}
      width={560}
      destroyOnHidden
      footer={[
        <Button key="back" onClick={onClose} disabled={creating}>
          Back
        </Button>,
        <Button
          key="create"
          type="primary"
          loading={creating}
          disabled={!selectedId || loading || templates.length === 0}
          onClick={handleCreate}
        >
          Create
        </Button>,
      ]}
    >
      <p className={styles.modalIntro}>
        Templates define GHGs associated with operational processes that are reported
        every GHG Entry.
      </p>

      <div className={styles.templateSectionLabel}>Available templates:</div>

      {error ? (
        <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />
      ) : null}

      {loading ? (
        <div className={styles.loadingCenter}>
          <Spin />
        </div>
      ) : templates.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message="No templates available"
          description="This Isometric project has no removal templates yet. Create or sync templates in Certify / Quantification first."
        />
      ) : (
        <Radio.Group
          className={styles.templateRadioGroup}
          value={selectedId ?? undefined}
          onChange={(e) => setSelectedId(e.target.value)}
        >
          {templates.map((tpl) => (
            <label
              key={tpl.id}
              className={`${styles.templateOption} ${
                selectedId === tpl.id ? styles.templateOptionSelected : ""
              }`}
            >
              <Radio value={tpl.id} />
              <span className={styles.templateOptionBody}>
                <span className={styles.templateOptionTitleRow}>
                  <span className={styles.templateOptionName}>{tpl.name}</span>
                  <V3StatusBadge label={tpl.type} variant="removal" />
                </span>
                {tpl.description ? (
                  <span className={styles.templateOptionDesc}>{tpl.description}</span>
                ) : null}
              </span>
            </label>
          ))}
        </Radio.Group>
      )}

      <div className={styles.templateInfoNote}>
        <InfoCircleOutlined />
        <span>
          You can add your own templates by converting project operations in your LCA or an
          existing GHG Entry into a template.
        </span>
      </div>
    </Modal>
  );
}
