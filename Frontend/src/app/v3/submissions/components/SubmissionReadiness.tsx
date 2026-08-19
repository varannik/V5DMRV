"use client";

import React from "react";
import { CheckCircleOutlined, CloseCircleOutlined } from "@ant-design/icons";
import styles from "../../v3.module.css";

interface ReadinessItem {
  key: string;
  label: string;
  complete: boolean;
  detail?: string;
}

interface SubmissionReadinessProps {
  items: ReadinessItem[];
}

export default function SubmissionReadiness({ items }: SubmissionReadinessProps) {
  return (
    <section className={styles.readinessPanel}>
      <h2 className={styles.sectionTitle}>Readiness checklist</h2>
      <ul className={styles.readinessList}>
        {items.map((item) => (
          <li key={item.key} className={styles.readinessItem}>
            {item.complete ? (
              <CheckCircleOutlined style={{ color: "#22c55e" }} />
            ) : (
              <CloseCircleOutlined style={{ color: "#f97316" }} />
            )}
            <span>{item.label}</span>
            {!item.complete && item.detail ? (
              <span className={styles.readinessDetail}>({item.detail})</span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
