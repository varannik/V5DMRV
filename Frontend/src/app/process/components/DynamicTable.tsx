"use client";

import React, { useState, useEffect, useCallback, memo } from "react";
import { Table, Input } from "antd";
import type { TableProps } from "antd";

type DataRow = Record<string, any>;

interface IAppProps {
  data: DataRow[]; // schema to extract keys
  uploadSchema: DataRow[]; // table data
  editable?: boolean;
  onChange?: (newData: DataRow[]) => void; // callback when editing
}

const EditableCell = memo(
  ({
    value,
    onSave,
    placeholder,
  }: {
    value: any;
    onSave: (val: string) => void;
    placeholder?: string;
  }) => {
    return <Input defaultValue={value ?? ""} placeholder={placeholder} onBlur={(e) => onSave(e.target.value)} />;
  }
);

const DynamicTable: React.FC<IAppProps> = ({ data, uploadSchema, editable = false, onChange }) => {
  const [tableData, setTableData] = useState<DataRow[]>(uploadSchema.length > 0 ? uploadSchema : [{}]);

  useEffect(() => {
    if (uploadSchema.length > 0) {
      setTableData(uploadSchema);
    } else if (editable) {
      setTableData([{}]);
    }
  }, [uploadSchema, editable]);

  const keys = data.length > 0 ? Object.keys(data[0]) : [];

  const handleInputChange = useCallback(
    (rowIndex: number, key: string, value: any) => {
      setTableData((prev) => {
        const newData = [...prev];
        newData[rowIndex] = { ...newData[rowIndex], [key]: value };
        onChange?.(newData);
        return newData;
      });
    },
    [onChange]
  );

  const columns: TableProps<DataRow>["columns"] = keys.map((key) => ({
    title: key.toUpperCase(),
    dataIndex: key,
    key,
    render: (_: any, record: DataRow, rowIndex: number) => {
      const cellValue = record[key];

      // Editable only for 'value' column
      if (editable && key === "value") {
        return (
          <EditableCell
            value={cellValue}
            placeholder={`Enter ${key}`}
            onSave={(val) => handleInputChange(rowIndex, key, val)}
          />
        );
      }

      // Non-editable / display mode
      if (cellValue === undefined || cellValue === null || cellValue === "") return <span>N/A</span>;
      if (typeof cellValue === "boolean") return <span>{cellValue ? "true" : "false"}</span>;

      return <span>{String(cellValue)}</span>;
    },
  }));

  return (
    <Table<DataRow>
      rowKey={(_, index) => String(index)}
      dataSource={tableData}
      columns={columns}
      pagination={false}
      scroll={{ x: "max-content" }}
      style={{ marginTop: "20px", maxWidth: "100%" }}
    />
  );
};

export default DynamicTable;
