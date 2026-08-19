import { Flex } from "antd";
import React, { useEffect, useState } from "react";
import styles from "./charts.module.css";
import {
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";

interface DataPoint {
  month: string;
  emission: number;
  deviation: number;
}

interface CSVSummary {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errorCount: number;
  warningCount: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  label,
}) => {
  if (active && payload && payload.length) {
    return (
      <div className={styles.customToolTip}>
        <strong>{label}</strong>
        <div style={{ color: "#22c55e" }}>
          ● Valid Rows: {payload[0]?.value}
        </div>
        <div style={{ color: "#ef4444" }}>
          ● Invalid Rows: {payload[1]?.value}
        </div>
      </div>
    );
  }
  return null;
};

const RecordChart: React.FC = () => {
  const [data, setData] = useState<DataPoint[]>([]);
  useEffect(() => {
    // Get CSV summary from localStorage
    const summaryStr = localStorage.getItem("csvSummary");
    if (summaryStr) {
      const summary: CSVSummary = JSON.parse(summaryStr);

      // Get current month name
      const monthNames = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ];
      const currentMonth = monthNames[new Date().getMonth()];

      // Create data for current month
      const chartData: DataPoint[] = [
        {
          month: currentMonth,
          emission: summary.validRows,
          deviation: summary.invalidRows,
        },
      ];

      setData(chartData);
    }
  }, []);

  return (
    <div className={styles.RecordChart}>
      <Flex
        gap={5}
        justify="space-between"
        align="center"
        className={styles.heading}
      >
        <h4>Valid & Invalid Records </h4>
        <div className={styles.headingContent}>
          <Flex gap={8} align="center" className={styles.co2}>
            <div className={styles.circle}>
              <div className={styles.innerCircle}></div>
            </div>
            <strong>Valid Rows</strong>
          </Flex>
          <Flex gap={8} align="center" className={styles.deviations}>
            <div className={styles.circle}>
              <div className={styles.innerCircle}></div>
            </div>
            <strong>Invalid Rows</strong>
          </Flex>
        </div>
      </Flex>

      <div style={{ width: "100%", height: 350 }}>
        <ResponsiveContainer>
          <BarChart
            data={data}
            margin={{ top: 10, right: 10, left: 10, bottom: 10 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#e5e5e5"
              vertical={false}
            />
            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{
                dy: 10,
                fill: "rgba(0,0,0,0.5)",
                fontSize: 12,
                fontWeight: "400",
              }}
            />
            <YAxis
              domain={[
                0,
                Math.max(
                  ...data.map((d) => Math.max(d.emission, d.deviation))
                ) + 5,
              ]}
              tickFormatter={(value) => `${value}`}
              axisLine={false}
              tickLine={false}
              tick={{
                dx: -8,
                fill: "rgba(0,0,0,0.5)",
                fontSize: 12,
                fontWeight: "400",
              }}
            />
            <Tooltip content={<CustomTooltip />} />
            <Bar
              dataKey="emission"
              fill="#39E75F"
              barSize={10}
              radius={[6, 6, 0, 0]}
            />
            <Bar
              dataKey="deviation"
              fill="#FA5258"
              barSize={10}
              radius={[6, 6, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default RecordChart;
