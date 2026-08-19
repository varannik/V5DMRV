"use client";

import React from "react";
import { DatePicker } from "antd";
import { CalendarOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import styles from "../v3.module.css";

const { RangePicker } = DatePicker;

interface V3DateRangePickerProps {
  value: [Dayjs | null, Dayjs | null];
  onChange: (range: [Dayjs | null, Dayjs | null]) => void;
  minDate?: Dayjs | null;
  disabled?: boolean;
}

export default function V3DateRangePicker({
  value,
  onChange,
  minDate,
  disabled,
}: V3DateRangePickerProps) {
  return (
    <div className={styles.dateRangeSection}>
      <label className={styles.dateRangeLabel}>Choose your statement period</label>
      <RangePicker
        className={styles.dateRangePicker}
        value={value}
        onChange={(dates) => onChange([dates?.[0] ?? null, dates?.[1] ?? null])}
        format="MM/DD/YYYY"
        separator="—"
        suffixIcon={<CalendarOutlined />}
        disabled={disabled}
        disabledDate={(current) => {
          if (!current) return false;
          if (minDate && current.isBefore(minDate, "day")) return true;
          return false;
        }}
      />
    </div>
  );
}

export function defaultMonthRange(): [Dayjs, Dayjs] {
  const start = dayjs().startOf("month");
  const end = dayjs().endOf("month");
  return [start, end];
}
