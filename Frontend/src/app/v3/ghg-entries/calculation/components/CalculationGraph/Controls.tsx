"use client";

import React from "react";
import { Controls as RFControls, ControlButton, useReactFlow } from "@xyflow/react";
import { ExpandOutlined, ReloadOutlined } from "@ant-design/icons";

interface ControlsProps {
  onRefresh?: () => void;
}

export default function Controls({ onRefresh }: ControlsProps) {
  const { fitView } = useReactFlow();

  return (
    <RFControls position="bottom-right" showInteractive={false}>
      <ControlButton onClick={() => fitView({ padding: 0.2, duration: 300 })} title="Fit view">
        <ExpandOutlined />
      </ControlButton>
      {onRefresh ? (
        <ControlButton onClick={() => onRefresh()} title="Refresh graph">
          <ReloadOutlined />
        </ControlButton>
      ) : null}
    </RFControls>
  );
}
