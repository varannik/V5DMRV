"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Empty, Popconfirm, Tooltip, message } from "antd";
import {
  DeleteOutlined,
  DownloadOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import V3PageHeader from "../components/V3PageHeader";
import V3DataTable from "../components/V3DataTable";
import V3StatusBadge from "../components/V3StatusBadge";
import V3DateRangePicker, { defaultMonthRange } from "../components/V3DateRangePicker";
import V3PaginationFooter from "../components/V3PaginationFooter";
import V3PageSkeleton from "../components/V3PageSkeleton";
import LoadTemplateModal from "./components/LoadTemplateModal";
import { useIsometricRemovals } from "../hooks/useIsometricRemovals";
import { isDraftRemoval, type IsometricRemoval } from "../types/v3";
import { deleteIsometricRemoval } from "@/app/services/api/isometricAPI";
import {
  downloadCsv,
  formatDateRange,
  formatTonnes,
  kgToTonnes,
} from "../utils/format";
import styles from "../v3.module.css";
import {
  monitoringEntryHref,
  statementDetailHref,
} from "@/app/shell/workspaceLinks";

const PAGE_SIZE = 10;

interface GhgEntriesPageProps {
  isometricProjectId: string;
  localProjectId?: string | null;
}

export default function GhgEntriesPage({
  isometricProjectId,
  localProjectId,
}: GhgEntriesPageProps) {
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null]>(() =>
    defaultMonthRange(),
  );
  const [page, setPage] = useState(1);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [loadTemplateOpen, setLoadTemplateOpen] = useState(false);

  const {
    filteredRemovals,
    draftRemovals,
    totalTonnes,
    earliestEntryDate,
    loading,
    error,
    refresh,
  } = useIsometricRemovals({ isometricProjectId, dateRange });

  const paginatedRemovals = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRemovals.slice(start, start + PAGE_SIZE);
  }, [filteredRemovals, page]);

  const groupedByPeriod = useMemo(() => {
    const groups = new Map<string, IsometricRemoval[]>();
    for (const removal of filteredRemovals) {
      const key = formatDateRange(removal.started_on, removal.completed_on);
      const list = groups.get(key) ?? [];
      list.push(removal);
      groups.set(key, list);
    }
    return Array.from(groups.entries()).map(([period, entries]) => ({
      period,
      entries,
      totalTonnes: entries.reduce(
        (sum, r) => sum + kgToTonnes(r.co2e_net_removed_kg),
        0,
      ),
    }));
  }, [filteredRemovals]);

  useEffect(() => {
    setExpandedGroups(new Set(groupedByPeriod.map((g) => g.period)));
  }, [groupedByPeriod]);

  const toggleGroup = (period: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(period)) next.delete(period);
      else next.add(period);
      return next;
    });
  };

  const handleDownload = () => {
    if (filteredRemovals.length === 0) {
      messageApi.info("No rows to export");
      return;
    }
    downloadCsv(
      `ghg-entries-${isometricProjectId}-${dayjs().format("YYYY-MM-DD")}.csv`,
      [
        "GHG entry ID",
        "Tonnes removed",
        "GHG Statement ID",
        "Sequestered date",
        "Credit type",
      ],
      filteredRemovals.map((r) => [
        r.id,
        kgToTonnes(r.co2e_net_removed_kg).toFixed(3),
        r.ghg_statement_id || "",
        formatDateRange(r.started_on, r.completed_on),
        (r.type || "REMOVAL").toUpperCase(),
      ]),
    );
    messageApi.success("CSV downloaded");
  };

  const handleCreated = async (removalId: string) => {
    setLoadTemplateOpen(false);
    messageApi.success("GHG entry created");
    await refresh();
    router.push(
      monitoringEntryHref(localProjectId, isometricProjectId, removalId, "components"),
    );
  };

  const handleDeleteEntry = async (record: IsometricRemoval) => {
    if (!isDraftRemoval(record)) {
      messageApi.warning(
        "Linked to a GHG statement. Delete the draft statement first, or contact Isometric if already submitted.",
      );
      return;
    }
    try {
      await deleteIsometricRemoval(record.id);
      messageApi.success("GHG entry deleted from Isometric");
      await refresh();
    } catch (err) {
      messageApi.error(
        err instanceof Error
          ? err.message
          : "Failed to delete — Isometric only allows draft entries",
      );
    }
  };

  const columns: ColumnsType<IsometricRemoval> = [
    {
      title: "GHG entry ID",
      dataIndex: "id",
      key: "id",
      render: (id: string) => (
        <Link
          href={monitoringEntryHref(localProjectId, isometricProjectId, id)}
          className={styles.tableLink}
        >
          {id}
        </Link>
      ),
    },
    {
      title: "Tonnes removed",
      key: "tonnes",
      align: "right",
      render: (_, record) => formatTonnes(record.co2e_net_removed_kg),
    },
    {
      title: "GHG Statement ID",
      dataIndex: "ghg_statement_id",
      key: "statement",
      render: (id: string | null | undefined) =>
        id ? (
          <Link
            href={statementDetailHref(localProjectId, isometricProjectId, id)}
            className={styles.tableLink}
          >
            {id}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      title: "Sequestered date",
      key: "dates",
      render: (_, record) => formatDateRange(record.started_on, record.completed_on),
    },
    {
      title: "Credit type",
      key: "type",
      render: (_, record) => (
        <V3StatusBadge label={(record.type || "REMOVAL").toUpperCase()} variant="removal" />
      ),
    },
    {
      title: "",
      key: "actions",
      width: 88,
      render: (_, record) => {
        const draft = isDraftRemoval(record);
        if (!draft) {
          return (
            <Tooltip title="On a GHG statement — delete draft statement first, or ask Isometric if submitted">
              <Button type="link" size="small" danger disabled icon={<DeleteOutlined />}>
                Delete
              </Button>
            </Tooltip>
          );
        }
        return (
          <Popconfirm
            title="Delete this draft GHG entry from Isometric?"
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleDeleteEntry(record)}
          >
            <Button type="link" size="small" danger icon={<DeleteOutlined />}>
              Delete
            </Button>
          </Popconfirm>
        );
      },
    },
  ];

  return (
    <div className={styles.page}>
      {contextHolder}
      <V3PageHeader
        title="GHG Entries"
        subtitle="Draft entries can be deleted from Isometric here. Once linked to a submitted GHG statement, Isometric blocks deletion."
        actions={
          <>
            <Button icon={<ReloadOutlined />} onClick={() => refresh()} loading={loading}>
              Refresh
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleDownload}>
              Download data
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setLoadTemplateOpen(true)}
              disabled={!isometricProjectId}
            >
              Add GHG entry
            </Button>
          </>
        }
      />

      <LoadTemplateModal
        open={loadTemplateOpen}
        isometricProjectId={isometricProjectId}
        onClose={() => setLoadTemplateOpen(false)}
        onCreated={handleCreated}
      />

      {error ? <div className={styles.inlineError}>{error}</div> : null}

      <V3DateRangePicker
        value={dateRange}
        onChange={(range) => {
          setDateRange(range);
          setPage(1);
        }}
        minDate={earliestEntryDate}
        disabled={loading}
      />

      <div className={styles.periodSummary}>
        <span>
          {filteredRemovals.length} GHG{" "}
          {filteredRemovals.length === 1 ? "entry" : "entries"} in this period
          {draftRemovals.length > 0 ? ` (${draftRemovals.length} draft)` : ""}
        </span>
        <span className={styles.periodTotal}>{totalTonnes.toFixed(3)} tCO₂e</span>
      </div>

      {loading ? (
        <V3PageSkeleton rows={6} showHeader={false} />
      ) : filteredRemovals.length === 0 ? (
        <Empty description="No GHG entries in this period" className={styles.emptyBlock} />
      ) : (
        <>
          <div className={styles.groupList}>
            {groupedByPeriod.map(({ period, entries, totalTonnes: groupTotal }) => {
              const expanded = expandedGroups.has(period);
              return (
                <div key={period} className={styles.groupItem}>
                  <button
                    type="button"
                    className={styles.groupHeader}
                    onClick={() => toggleGroup(period)}
                  >
                    <RightOutlined
                      className={`${styles.groupChevron} ${expanded ? styles.groupChevronOpen : ""}`}
                    />
                    <span>{period}</span>
                    <span className={styles.groupCount}>
                      {entries.length} {entries.length === 1 ? "entry" : "entries"}
                    </span>
                    <span className={styles.groupTotal}>{groupTotal.toFixed(3)} tCO₂e</span>
                  </button>
                  {expanded ? (
                    <V3DataTable<IsometricRemoval>
                      rowKey="id"
                      columns={columns}
                      dataSource={entries}
                      size="small"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className={styles.tableSection}>
            <h3 className={styles.tableSectionTitle}>All entries in period</h3>
            <V3DataTable<IsometricRemoval>
              rowKey="id"
              columns={columns}
              dataSource={paginatedRemovals}
              loading={loading}
            />
            <V3PaginationFooter
              page={page}
              pageSize={PAGE_SIZE}
              total={filteredRemovals.length}
              onPageChange={setPage}
            />
          </div>
        </>
      )}
    </div>
  );
}
