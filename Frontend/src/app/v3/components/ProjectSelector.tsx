"use client";

import React, { useMemo } from "react";
import { Select } from "antd";
import { ProjectOutlined } from "@ant-design/icons";
import ledgerStyles from "../../ledger/ledger.module.css";
import type { ImportedProject } from "../types/v3";

export interface ProjectSelectorProps {
  value: string | null;
  loading?: boolean;
  projects: ImportedProject[];
  onChange: (isometricProjectId: string) => void;
  onOpen?: () => void;
}

export default function ProjectSelector({
  value,
  loading = false,
  projects,
  onChange,
  onOpen,
}: ProjectSelectorProps) {
  const options = useMemo(
    () =>
      projects.map((project) => ({
        value: project.isometricProjectId,
        label: project.name,
      })),
    [projects],
  );

  return (
    <div className={ledgerStyles.registryToolbar}>
      <span className={ledgerStyles.registryToolbarLabel}>Project</span>
      <Select
        size="small"
        className={ledgerStyles.registrySelect}
        classNames={{ popup: { root: ledgerStyles.registryDropdown } }}
        placeholder="Select project"
        value={value ?? undefined}
        loading={loading}
        options={options}
        onChange={onChange}
        onOpenChange={(open) => {
          if (open) onOpen?.();
        }}
        showSearch
        optionFilterProp="label"
        suffixIcon={<span className={ledgerStyles.registryChevron} aria-hidden>▾</span>}
        labelRender={(option) => (
          <span className={ledgerStyles.registryValue}>
            <ProjectOutlined className={ledgerStyles.registryValueIcon} />
            {option.label}
          </span>
        )}
        optionRender={(option) => (
          <span className={ledgerStyles.registryOption}>
            <ProjectOutlined className={ledgerStyles.registryOptionIcon} />
            <span>{option.label}</span>
          </span>
        )}
      />
    </div>
  );
}
