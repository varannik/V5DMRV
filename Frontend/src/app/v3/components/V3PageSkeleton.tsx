"use client";

import React from "react";
import { Skeleton } from "antd";
import styles from "../v3.module.css";

interface V3PageSkeletonProps {
  rows?: number;
  showHeader?: boolean;
  showTable?: boolean;
}

export default function V3PageSkeleton({
  rows = 5,
  showHeader = true,
  showTable = true,
}: V3PageSkeletonProps) {
  return (
    <div className={styles.pageSkeleton} aria-busy="true" aria-label="Loading content">
      {showHeader ? (
        <div className={styles.pageSkeletonHeader}>
          <Skeleton.Input active size="large" style={{ width: 240, height: 32 }} />
          <Skeleton.Input active size="small" style={{ width: 360, marginTop: 12 }} />
          <div className={styles.pageSkeletonActions}>
            <Skeleton.Button active />
            <Skeleton.Button active />
          </div>
        </div>
      ) : null}
      {showTable ? (
        <div className={styles.pageSkeletonTable}>
          {Array.from({ length: rows }).map((_, index) => (
            <Skeleton key={index} active paragraph={{ rows: 1 }} title={false} />
          ))}
        </div>
      ) : (
        <Skeleton active paragraph={{ rows: 4 }} />
      )}
    </div>
  );
}
