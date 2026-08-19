"use client";

import React, { useMemo } from "react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import styles from "./charts.module.css";

// -------------------- Types --------------------

export interface DataPoint {
  time: string;
  value: number;
}

interface MonitoringChartProps {
  data: DataPoint[];
  title: string;
  subtitle?: string;
  strokeColor?: string;
  gradientFrom?: string;
  gradientTo?: string;
  unitLabel?: string;
  chartType?: "area" | "bar"; // <-- NEW PROP
}

// Tooltip

const CustomTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className={styles.customToolTip}>
        <strong>{label}</strong>
        <div style={{ color: "#242915" }}>● Value: {payload[0].value}</div>
      </div>
    );
  }
  return null;
};

// Chart Component

const MonitoringBarChart: React.FC<MonitoringChartProps> = ({
  data,
  title,
  subtitle = "",
  strokeColor = "#DF7626",
  gradientFrom = "rgba(223, 118, 38, 0.2)",
  gradientTo = "rgba(223, 118, 38, 0)",
  chartType = "area", // <-- default to AreaChart
}) => {
  // Compute stats using memoization
  const { average, peak, minimum, stdDev } = useMemo(() => {
    if (!data.length) return { average: 0, peak: 0, minimum: 0, stdDev: 0 };

    const values = data.map((d) => d.value);
    const sum = values.reduce((acc, curr) => acc + curr, 0);
    const avg = sum / values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const variance =
      values.reduce((acc, val) => acc + Math.pow(val - avg, 2), 0) /
      values.length;
    const std = Math.sqrt(variance);

    return {
      average: Number(avg.toFixed(2)),
      peak: max,
      minimum: min,
      stdDev: Number(std.toFixed(2)),
    };
  }, [data]);

  // ✅ Smart date label filtering - show start, end, and evenly spaced dates in between
  const calculateTickInterval = useMemo(() => {
    const dataLength = data.length;
    if (dataLength <= 10) return 0; // Show all if 10 or fewer
    if (dataLength <= 30) return Math.floor(dataLength / 8); // Show ~8 labels
    if (dataLength <= 100) return Math.floor(dataLength / 10); // Show ~10 labels
    return Math.floor(dataLength / 12); // Show ~12 labels for longer ranges
  }, [data.length]);

  // Custom tick formatter to always show first and last
  const customTickFormatter = (value: string, index: number) => {
    const dataLength = data.length;
    // Always show first and last
    if (index === 0 || index === dataLength - 1) return value;
    // Show based on interval
    if (index % calculateTickInterval === 0) return value;
    return '';
  };

  return (
    <div className={styles.monitoringChart}>
      {/* Title & Stats */}
      <div style={{ paddingBlock: "20px" }}>
        <div className={styles.titleContainer}>
          <h4>{title}</h4>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        </div>

        <div className={styles.statsContainer}>
          <div className={styles.statBox}>
            <strong>AVERAGE</strong>
            <p>{average}</p>
          </div>
          <div className={styles.statBox}>
            <strong>PEAK</strong>
            <p>{peak}</p>
          </div>
          <div className={styles.statBox}>
            <strong>MINIMUM</strong>
            <p>{minimum}</p>
          </div>
          <div className={styles.statBox}>
            <strong>STD DEV</strong>
            <p>{stdDev}</p>
          </div>
        </div>
      </div>

      {/* Chart */}
      <div style={{ width: "100%", overflowX: "auto", overflowY: "hidden" }}>
        <div style={{ width: "100%", height: 350 }}>
          <ResponsiveContainer>
            {chartType === "area" ? (
              <AreaChart
                data={data}
                margin={{ top: 10, right: 10, left: -10, bottom: 60 }}
              >
                <defs>
                  <linearGradient
                    id="emissionGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor={gradientFrom} />
                    <stop offset="100%" stopColor={gradientTo} />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e5e5e5"
                  vertical={false}
                />

                <XAxis
                  dataKey="time"
                  axisLine={false}
                  tickLine={false}
                  interval={calculateTickInterval}
                    angle={-45}
                  tick={{
                    fontSize: 12,
                    fontWeight: 400,
                    fill: "rgba(0, 0, 0, 0.5)",
                    dy: 40,
                    dx: -22,
                  }}
                  tickFormatter={(value, index) => {
                    // Always show first and last
                    if (index === 0 || index === data.length - 1) return value;
                    return value;
                  }}
                />

                <YAxis
                  domain={["auto", "auto"]}
                  axisLine={false}
                  tickLine={false}
                    tick={{
                    dx: -8,
                    fill: "rgb(0, 0, 0, 0.5)",
                    fontSize: 12,
                    fontWeight: 400,
                  }}
                />

                <Tooltip content={<CustomTooltip />} />

                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={strokeColor}
                  strokeWidth={2.5}
                  fill="url(#emissionGradient)"
                  dot={false}
                  activeDot={{ r: 5, fill: "#1a1a1a" }}
                />
              </AreaChart>
            ) : (
              <BarChart
                data={data}
                margin={{ top: 10, right: 10, left: -10, bottom: 20 }}
              >
                <defs>
                  <linearGradient
                    id="emissionGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#DF7626" />
                    <stop offset="0%" stopColor="#FFC9A1" />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e5e5e5"
                  vertical={false}
                />

                <XAxis
                  dataKey="time"
                  axisLine={false}
                  tickLine={false}
                  interval={calculateTickInterval}
                  tick={{
                    fontSize: 12,
                    fontWeight: 400,
                    fill: "rgba(0, 0, 0, 0.5)",
                    textAnchor: "end",
                    dy: 10,
                    dx:40,
                  }}
                  tickFormatter={(value, index) => {
                    // Always show first and last
                    if (index === 0 || index === data.length - 1) return value;
                    return value;
                  }}
                />

                <YAxis
                  domain={["auto", "auto"]}
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    dx: -8,
                    fill: "rgb(0, 0, 0, 0.5)",
                    fontSize: 12,
                    fontWeight: 400,
                  }}
                />

                <Tooltip content={<CustomTooltip />} />

                <Bar
                  dataKey="value"
                  // fill="url(#emissionGradient)"
                  fill="#DF7626"
                  radius={[10, 10, 0, 0]}
                  barSize={32}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default MonitoringBarChart;
