import React from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import styles from "./charts.module.css"; // Ensure this CSS module exists and styles are defined
import { Flex } from "antd";

// Donut chart data
const pieData = [
  { title:"Co2 Flow rate", name: "Category 1", value: 5 },
  { title:"Liquid Tracer Flow rate", name: "Category 2", value: 15 },
  { title:"Water Flow rate", name: "Category 3", value: 15 },
  { title:"Water to Co2 Ratio", name: "Category 4", value: 30 },

];

// Colors for each slice
const COLORS = [
  "#22c55e", // green
  "#84cc16", // lime
  "#06b6d4", // cyan
  "#f97316", // orange
  "#ef4444", // red
  "#eab308", // yellow
];

// Tooltip type definition
interface CustomTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

// Custom tooltip component
const CustomTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (active && payload && payload.length) {
    return (
      <div className={styles.customToolTip}>
        <strong>{payload[0].name}</strong>: {payload[0].value}%
      </div>
    );
  }
  return null;
};

// Main chart component
const CategoryChart: React.FC = () => {
  return (
    <div className={styles.CategoryChart}>
      <h4>Distribution of data quality issues by category</h4>

      <div className={styles.chartCon}>
        {/* Legend labels */}
        <div className={styles.lengendsCon}>
          {pieData.map((entry, index) => (
            <Flex
              key={index}
              vertical
              // gap={6}
              style={{ color: COLORS[index], fontWeight: 600 }}
            >
              <p>{entry.value}%</p>
              <span style={{ color: "#666", fontWeight: 400,fontSize:"12px" }}>
               {entry.title}
              </span>
            </Flex>
          ))}
        </div>

        {/* Donut Pie Chart */}
        <div className={styles.pieChart}>
          <ResponsiveContainer>
            <PieChart>
              <Pie
                data={pieData}
                innerRadius={90}
                outerRadius={130}
                paddingAngle={3}
                dataKey="value"
                stroke="none"
                cornerRadius={10}
              >
                {pieData.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={COLORS[index % COLORS.length]}
                  />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default CategoryChart;
