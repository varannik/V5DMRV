"use client";

import React, { useId } from "react";
import { PieChart, Pie, Cell } from "recharts";
import styles from "./charts.module.css";

type ProgressChartProps = {
  value: number;
  maxValue?: number;
  unit?: string;
  color1?: string;
  color2?: string;
  grColor1?: string;
  grColor2?: string;
  title: string;
  valueFontSize?: number;

};

const ProgressChart: React.FC<ProgressChartProps> = ({
  value,
  maxValue = 100,
  unit = "Bar",
  color1 = "#1e90ff",       // Default gradient colors
  color2 = "#00c6ff",
  grColor1,
  grColor2,
  title,
}) => {
  const gradientId = useId(); // ✅ Generate unique gradient ID

  const chartWidth = 250;
  const chartHeight = 120;
  const cx = 120;
  const cy = 100;
  const iR = 90;
  const oR = 100;

  const statusText = "Normal"; // You can make this dynamic if needed

  const filled = { name: "Filled", value };
  const remainder = { name: "Remainder", value: maxValue - value };
  const chartData = [filled, remainder];

  return (
    <div className={styles.ProgressChart} style={{ textAlign: "center" }}>
      <div
        style={{
          width: "100%",
          padding: 24,
          borderRadius: 16,
          background: `linear-gradient(to bottom, ${grColor1}, ${grColor2})`,
          textAlign: "center",
          boxShadow: "0 2px 6px rgba(0, 0, 0, 0.1)",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <h3 style={{ marginBottom: 12, fontSize: "16px", fontWeight: "500" }}>
          {title}
        </h3>

        <PieChart width={chartWidth} height={chartHeight}>
          {/* ✅ Unique gradient per chart */}
          <defs>
            <linearGradient
              id={gradientId}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="0%"
            >
              <stop offset="0%" stopColor={color1} />
              <stop offset="100%" stopColor={color2} />
            </linearGradient>
          </defs>

          <Pie
            dataKey="value"
            startAngle={180}
            endAngle={0}
            data={chartData}
            cx={cx}
            cy={cy}
            innerRadius={iR}
            outerRadius={oR}
            stroke="none"
            isAnimationActive={true}
          >
            {/* ✅ Gradient fill */}
            <Cell fill={`url(#${gradientId})`} />
            <Cell fill="#e6e6e6" />
          </Pie>
        </PieChart>

        <div
          style={{
            position: "absolute",
            bottom: "10px",
            left: "50%",
            transform: "translateX(-50%)",
          }}
        >
          <div
            style={{
              borderRadius: 16,
              padding: "5px 12px",
              backgroundColor: "#047C59",
              color: "white",
              fontSize: "12px",
            }}
          >
            {statusText}
          </div>
          <div style={{ fontSize: 36, fontWeight: 700, marginTop: 4 }}>
            {value}
          </div>
          <div style={{ fontSize: 14, color: "#444" }}>{unit}</div>
        </div>
      </div>
    </div>
  );
};

export default ProgressChart;
