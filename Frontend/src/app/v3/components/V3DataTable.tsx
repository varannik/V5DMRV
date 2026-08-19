"use client";

import React from "react";
import type { TableProps } from "antd";
import { Skeleton, Table } from "antd";
import styles from "../v3.module.css";

interface V3DataTableProps<T extends object> extends TableProps<T> {
  emptyDescription?: string;
  skeletonRows?: number;
}

export default function V3DataTable<T extends object>({
  className,
  pagination = false,
  loading,
  skeletonRows = 5,
  ...props
}: V3DataTableProps<T>) {
  const loadingConfig =
    loading === true
      ? {
          indicator: (
            <div className={styles.tableSkeleton} aria-busy="true">
              {Array.from({ length: skeletonRows }).map((_, index) => (
                <Skeleton key={index} active paragraph={{ rows: 1 }} title={false} />
              ))}
            </div>
          ),
        }
      : loading;

  return (
    <div className={styles.dataTableWrap}>
      <Table<T>
        {...props}
        loading={loadingConfig}
        pagination={pagination}
        className={[styles.dataTable, className].filter(Boolean).join(" ")}
      />
    </div>
  );
}
