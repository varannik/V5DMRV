"use client";

import React from "react";
import { Button } from "antd";
import styles from "../v3.module.css";

interface V3PaginationFooterProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

export default function V3PaginationFooter({
  page,
  pageSize,
  total,
  onPageChange,
}: V3PaginationFooterProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div className={styles.paginationFooter}>
      <span className={styles.paginationSummary}>
        Showing {start === end ? start : `${start}–${end}`} of {total}
      </span>
      <div className={styles.paginationControls}>
        <Button
          type="text"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          ← Previous
        </Button>
        <Button
          type="text"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next →
        </Button>
      </div>
    </div>
  );
}
