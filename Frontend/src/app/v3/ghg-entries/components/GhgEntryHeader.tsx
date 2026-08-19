"use client";

import React, { useState } from "react";
import { Button, Modal, Tooltip, message } from "antd";
import { DeleteOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import V3StatusBadge from "../../components/V3StatusBadge";
import { formatDateRange, formatTonnes } from "../../utils/format";
import { isDraftRemoval, type IsometricRemoval } from "../../types/v3";
import { deleteIsometricRemoval } from "@/app/services/api/isometricAPI";
import styles from "../../v3.module.css";

interface GhgEntryHeaderProps {
  removal: IsometricRemoval | null;
  backHref?: string;
  onDeleted?: () => void;
}

export default function GhgEntryHeader({
  removal,
  backHref,
  onDeleted,
}: GhgEntryHeaderProps) {
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const [deleting, setDeleting] = useState(false);

  if (!removal) return null;

  const draft = isDraftRemoval(removal);

  const handleDelete = () => {
    if (!draft) {
      messageApi.warning(
        "This entry is on a GHG statement. Delete the draft statement first (Statements tab), or contact Isometric if it was already submitted.",
      );
      return;
    }
    Modal.confirm({
      title: "Delete this GHG entry?",
      content:
        "This permanently deletes the entry from Isometric Certify. Draft entries only — this cannot be undone.",
      okText: "Delete",
      okButtonProps: { danger: true },
      onOk: async () => {
        setDeleting(true);
        try {
          await deleteIsometricRemoval(removal.id);
          messageApi.success("GHG entry deleted from Isometric");
          onDeleted?.();
          if (backHref) router.push(backHref);
        } catch (err) {
          messageApi.error(
            err instanceof Error
              ? err.message
              : "Failed to delete — Isometric only allows draft entries",
          );
          throw err;
        } finally {
          setDeleting(false);
        }
      },
    });
  };

  return (
    <div className={styles.entryHeader}>
      {contextHolder}
      <div className={styles.entryHeaderMain}>
        <h1 className={styles.pageTitle}>GHG entry</h1>
        <div className={styles.entryHeaderMeta}>
          <V3StatusBadge label={(removal.type || "REMOVAL").toUpperCase()} variant="removal" />
          {!draft ? (
            <V3StatusBadge label="On statement" variant="submitted" />
          ) : (
            <V3StatusBadge label="Draft" variant="draft" />
          )}
          <span>{formatTonnes(removal.co2e_net_removed_kg)}</span>
          <span className={styles.entryHeaderDot}>•</span>
          <span>{formatDateRange(removal.started_on, removal.completed_on)}</span>
          <span className={styles.entryHeaderDot}>•</span>
          <code className={styles.entryId}>{removal.id}</code>
        </div>
      </div>
      <Tooltip
        title={
          draft
            ? "Delete draft entry from Isometric"
            : "Linked to a GHG statement — delete the draft statement first, or ask Isometric if already submitted"
        }
      >
        <Button
          danger
          icon={<DeleteOutlined />}
          loading={deleting}
          onClick={handleDelete}
          disabled={!draft}
        >
          Delete
        </Button>
      </Tooltip>
    </div>
  );
}
