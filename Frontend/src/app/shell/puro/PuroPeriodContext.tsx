"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button, DatePicker, Form, Input, Select, Space, message } from "antd";
import dayjs from "dayjs";
import {
  PURO_PERIOD_STORAGE_KEY,
  createPuroMonitoringPeriod,
  duplicatePuroMonitoringPeriod,
  listPuroMonitoringPeriods,
} from "@/app/services/api/puroAPI";

function readPeriodFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return new URLSearchParams(window.location.search).get("period");
  } catch {
    return null;
  }
}

export function usePuroPeriod(facilityId: string) {
  const router = useRouter();
  const pathname = usePathname();
  const [periods, setPeriods] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodId, setPeriodIdState] = useState<string | null>(null);

  const setPeriodId = useCallback(
    (id: string | null) => {
      setPeriodIdState(id);
      try {
        if (id) localStorage.setItem(PURO_PERIOD_STORAGE_KEY, id);
        else localStorage.removeItem(PURO_PERIOD_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      const params = new URLSearchParams(
        typeof window !== "undefined" ? window.location.search : "",
      );
      if (id) params.set("period", id);
      else params.delete("period");
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname);
    },
    [pathname, router],
  );

  const refresh = useCallback(async () => {
    if (!facilityId) return;
    setLoading(true);
    try {
      const res = await listPuroMonitoringPeriods({ facilityId });
      const list = res.list || [];
      setPeriods(list);
      const stored =
        readPeriodFromLocation() ||
        (typeof window !== "undefined"
          ? localStorage.getItem(PURO_PERIOD_STORAGE_KEY)
          : null);
      const match = list.find((p) => String(p.id) === stored);
      const next = match
        ? String(match.id)
        : list[0]
          ? String(list[0].id)
          : null;
      setPeriodIdState(next);
      if (next && next !== readPeriodFromLocation()) {
        const params = new URLSearchParams(window.location.search);
        params.set("period", next);
        router.replace(`${pathname}?${params.toString()}`);
      }
    } catch {
      setPeriods([]);
    } finally {
      setLoading(false);
    }
  }, [facilityId, pathname, router]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { periodId, setPeriodId, periods, loading, refresh };
}

export function PuroPeriodSwitcher({
  facilityId,
  periodId,
  periods,
  loading,
  onChange,
  onRefresh,
}: {
  facilityId: string;
  periodId: string | null;
  periods: Record<string, unknown>[];
  loading?: boolean;
  onChange: (id: string | null) => void;
  onRefresh: () => Promise<void>;
}) {
  const [creating, setCreating] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [form] = Form.useForm();
  const [messageApi, contextHolder] = message.useMessage();

  const handleCreate = async () => {
    const values = await form.validateFields();
    setCreating(true);
    try {
      const res = await createPuroMonitoringPeriod({
        facilityId,
        label: values.label,
        startDate: values.range?.[0]?.format?.("YYYY-MM-DD") || values.startDate,
        endDate: values.range?.[1]?.format?.("YYYY-MM-DD") || values.endDate,
      });
      const id = (res as { data?: { id?: string } })?.data?.id;
      messageApi.success("Monitoring period created");
      form.resetFields();
      await onRefresh();
      if (id) onChange(String(id));
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async () => {
    if (!periodId) return;
    setDuplicating(true);
    try {
      const res = await duplicatePuroMonitoringPeriod(periodId, {});
      const id = (res as { data?: { id?: string } })?.data?.id;
      messageApi.success("Period duplicated");
      await onRefresh();
      if (id) onChange(String(id));
    } catch (err) {
      messageApi.error(err instanceof Error ? err.message : "Duplicate failed");
    } finally {
      setDuplicating(false);
    }
  };

  return (
    <div style={{ marginBottom: 16 }}>
      {contextHolder}
      <Space wrap style={{ width: "100%", justifyContent: "space-between" }}>
        <Select
          style={{ minWidth: 280 }}
          loading={loading}
          placeholder="Select monitoring period"
          value={periodId || undefined}
          onChange={(v) => onChange(v)}
          options={periods.map((p) => ({
            value: String(p.id),
            label: String(p.label || p.name || p.id),
          }))}
        />
        <Space>
          <Button disabled={!periodId} loading={duplicating} onClick={() => void handleDuplicate()}>
            Duplicate period
          </Button>
        </Space>
      </Space>
      <Form
        form={form}
        layout="inline"
        style={{ marginTop: 12, flexWrap: "wrap", gap: 8 }}
        initialValues={{ range: [dayjs().startOf("year"), dayjs()] }}
      >
        <Form.Item name="label" rules={[{ required: true, message: "Label required" }]}>
          <Input placeholder="New period label" style={{ width: 180 }} />
        </Form.Item>
        <Form.Item name="range" rules={[{ required: true }]}>
          <DatePicker.RangePicker />
        </Form.Item>
        <Button type="primary" loading={creating} onClick={() => void handleCreate()}>
          Create period
        </Button>
      </Form>
    </div>
  );
}
