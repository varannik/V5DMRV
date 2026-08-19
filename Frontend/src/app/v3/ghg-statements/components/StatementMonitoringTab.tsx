"use client";

import React from "react";
import { Empty, Spin } from "antd";
import { CheckCircleOutlined, CloseCircleOutlined } from "@ant-design/icons";
import type { MonitoringRequirement } from "../types";
import styles from "../../v3.module.css";

interface StatementMonitoringTabProps {
  requirements: MonitoringRequirement[];
  loading?: boolean;
}

export default function StatementMonitoringTab({
  requirements,
  loading,
}: StatementMonitoringTabProps) {
  if (loading) {
    return (
      <div className={styles.loadingCenter}>
        <Spin />
      </div>
    );
  }

  if (requirements.length === 0) {
    return (
      <Empty description="No monitoring requirements returned for this project." />
    );
  }

  return (
    <ul className={styles.monitoringList}>
      {requirements.map((req) => (
        <li key={req.id} className={styles.monitoringItem}>
          <span className={styles.monitoringIcon}>
            {req.fulfilled ? (
              <CheckCircleOutlined style={{ color: "#22c55e" }} />
            ) : (
              <CloseCircleOutlined style={{ color: "#f97316" }} />
            )}
          </span>
          <div>
            <div className={styles.monitoringName}>{req.name}</div>
            {req.description ? (
              <div className={styles.monitoringDesc}>{req.description}</div>
            ) : null}
            {req.status ? (
              <div className={styles.monitoringStatus}>{req.status}</div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
