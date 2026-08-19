"use client";

import React from "react";
import type { ColumnsType } from "antd/es/table";
import { Empty, Spin, Typography } from "antd";
import Link from "next/link";
import V3DataTable from "../../components/V3DataTable";
import type { RemovalSource } from "../types";
import styles from "../../v3.module.css";

interface SourcesTabProps {
  sources: RemovalSource[];
  loading: boolean;
  evidenceHref?: string | null;
}

export default function SourcesTab({ sources, loading, evidenceHref }: SourcesTabProps) {
  const columns: ColumnsType<RemovalSource> = [
    { title: "Source ID", dataIndex: "id", key: "id", render: (id) => <code>{id}</code> },
    { title: "Name", dataIndex: "name", key: "name" },
    { title: "Filename", dataIndex: "filename", key: "filename", render: (v) => v || "—" },
    { title: "Type", dataIndex: "contentType", key: "contentType", render: (v) => v || "—" },
    {
      title: "Uploaded",
      dataIndex: "uploadedAt",
      key: "uploadedAt",
      render: (v) => (v ? new Date(v).toLocaleDateString() : "—"),
    },
  ];

  if (loading) {
    return (
      <div className={styles.loadingCenter}>
        <Spin />
      </div>
    );
  }

  return (
    <div className={styles.entryTabPanel}>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        Evidence sources linked to this entry&apos;s datapoints. Attach sources when adding
        component inputs
        {evidenceHref ? (
          <>
            {" "}
            or sync documents in{" "}
            <Link href={evidenceHref}>Evidence</Link>
          </>
        ) : null}
        .
      </Typography.Paragraph>
      {sources.length === 0 ? (
        <Empty
          description={
            <span>
              No evidence sources linked yet. Create datapoints with linked sources from the
              Components tab
              {evidenceHref ? (
                <>
                  , or{" "}
                  <Link href={evidenceHref}>sync documents in Evidence</Link>
                </>
              ) : null}
              .
            </span>
          }
        />
      ) : (
        <V3DataTable<RemovalSource> rowKey="id" columns={columns} dataSource={sources} />
      )}
    </div>
  );
}
