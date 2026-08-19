"use client";

import React from "react";
import { Alert, Modal, Typography } from "antd";
import { formatCredits } from "@/app/utils/creditUnits";
import styles from "../ledger.module.css";

const { Text } = Typography;

export interface ConfirmSummaryRow {
  label: string;
  value: React.ReactNode;
}

interface TransactionConfirmModalProps {
  open: boolean;
  title: string;
  totalKg: number;
  rows: ConfirmSummaryRow[];
  warning?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function TransactionConfirmModal({
  open,
  title,
  totalKg,
  rows,
  warning,
  danger,
  loading,
  onConfirm,
  onCancel,
}: TransactionConfirmModalProps) {
  return (
    <Modal
      open={open}
      title={title}
      okText="Confirm"
      okButtonProps={{ danger, loading }}
      cancelButtonProps={{ disabled: loading }}
      onOk={onConfirm}
      onCancel={onCancel}
      destroyOnClose
    >
      {warning && (
        <Alert
          type={danger ? "error" : "warning"}
          showIcon
          message={warning}
          className={styles.confirmAlert}
        />
      )}

      <dl className={styles.confirmList}>
        {rows.map((row) => (
          <div key={row.label} className={styles.confirmRow}>
            <Text type="secondary">{row.label}</Text>
            <Text strong>{row.value}</Text>
          </div>
        ))}
        <div className={`${styles.confirmRow} ${styles.confirmTotal}`}>
          <Text strong>Total</Text>
          <Text strong className={styles.confirmTotalValue}>
            {formatCredits(totalKg)}
          </Text>
        </div>
      </dl>
    </Modal>
  );
}
