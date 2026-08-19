"use client";

import React, { useMemo } from "react";
import V3DataTable from "../../components/V3DataTable";
import { formatTonnes } from "../../utils/format";
import type { IsometricRemoval } from "../../types/v3";
import type { GhgStatementRecord } from "../types";
import styles from "../../v3.module.css";

interface StatementEmissionsTabProps {
  statement: GhgStatementRecord;
  entries: IsometricRemoval[];
}

export default function StatementEmissionsTab({
  statement,
  entries,
}: StatementEmissionsTabProps) {
  const rows = useMemo(() => {
    const totalKg = entries.reduce(
      (sum, e) => sum + Number(e.co2e_net_removed_kg || 0),
      0,
    );
    const withoutDiscount = entries.reduce(
      (sum, e) => sum + Number(e.co2e_net_removed_without_discount_kg || e.co2e_net_removed_kg || 0),
      0,
    );
    return [
      {
        key: "statement-total",
        label: "Statement total (reported)",
        value: formatTonnes(statement.co2e_net_removed_kg ?? totalKg),
      },
      {
        key: "entries-sum",
        label: "Sum of linked entries",
        value: formatTonnes(totalKg),
      },
      {
        key: "without-discount",
        label: "Without discount (entries)",
        value: formatTonnes(withoutDiscount),
      },
      {
        key: "entry-count",
        label: "Linked entries",
        value: String(entries.length),
      },
    ];
  }, [entries, statement.co2e_net_removed_kg]);

  return (
    <div>
      <div className={styles.detailGrid} style={{ marginBottom: 24 }}>
        {rows.map((row) => (
          <div key={row.key} className={styles.detailRow}>
            <div className={styles.detailLabel}>{row.label}</div>
            <div className={styles.detailValue}>{row.value}</div>
          </div>
        ))}
      </div>
      <V3DataTable
        rowKey="id"
        pagination={false}
        dataSource={entries}
        columns={[
          { title: "Entry ID", dataIndex: "id", key: "id" },
          {
            title: "Net removed",
            key: "net",
            render: (_: unknown, record: IsometricRemoval) =>
              formatTonnes(record.co2e_net_removed_kg),
          },
          {
            title: "Without discount",
            key: "gross",
            render: (_: unknown, record: IsometricRemoval) =>
              formatTonnes(
                record.co2e_net_removed_without_discount_kg ?? record.co2e_net_removed_kg,
              ),
          },
        ]}
      />
    </div>
  );
}
