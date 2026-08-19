"use client";

import React, { useMemo } from "react";
import { Select, Tag } from "antd";
import { GlobalOutlined } from "@ant-design/icons";
import {
  REGISTRY_LABELS,
  type LedgerRegistry,
} from "../types/normalizedCredit";
import styles from "../ledger.module.css";

interface RegistrySelectorProps {
  value: LedgerRegistry;
  loading?: boolean;
  onChange: (registry: LedgerRegistry) => void;
}

export default function RegistrySelector({
  loading = false,
  onChange,
}: RegistrySelectorProps) {
  const options = useMemo(
    () => [
      {
        value: "isometric" as const,
        label: REGISTRY_LABELS.isometric,
      },
      {
        value: "puro" as const,
        label: REGISTRY_LABELS.puro,
        disabled: true,
      },
    ],
    [],
  );

  return (
    <div className={styles.registryToolbar}>
      <span className={styles.registryToolbarLabel}>Registry</span>
      <Select
        size="small"
        className={styles.registrySelect}
        classNames={{ popup: { root: styles.registryDropdown } }}
        value="isometric"
        loading={loading}
        options={options}
        onChange={onChange}
        suffixIcon={<span className={styles.registryChevron} aria-hidden>▾</span>}
        optionRender={(option) => {
          if (option.value === "isometric") {
            return (
              <span className={styles.registryOption}>
                <GlobalOutlined className={styles.registryOptionIcon} />
                <span>{option.label}</span>
              </span>
            );
          }
          return (
            <span className={styles.registryOptionDisabled}>
              <span>{option.label}</span>
              <Tag bordered={false} className={styles.registrySoonTag}>
                Coming soon
              </Tag>
            </span>
          );
        }}
        labelRender={() => (
          <span className={styles.registryValue}>
            <GlobalOutlined className={styles.registryValueIcon} />
            {REGISTRY_LABELS.isometric}
          </span>
        )}
      />
    </div>
  );
}
