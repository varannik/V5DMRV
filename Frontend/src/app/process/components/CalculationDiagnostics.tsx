"use client";

import React, { useMemo } from "react";
import { Card, Typography, Alert, Spin } from "antd";
import { LoadingOutlined } from "@ant-design/icons";

// Import methodology-specific components
import PuroGSC2024Diagnostics from "./diagnostics/PuroGSC2024Diagnostics";
import PuroEarthGSC000000Diagnostics from "./diagnostics/PuroEarthGSC000000Diagnostics";
import IsometricISO000000Diagnostics from "./diagnostics/IsometricISO000000Diagnostics";
import VerraVCSDiagnostics from "./diagnostics/VerraVCSDiagnostics";

const { Text } = Typography;

interface CalculationDiagnosticsProps {
  errors: Array<{
    parameter: string;
    column: string;
    value: string | number;
    message: string;
    severity: "error" | "warning";
  }>;
  tableData: any[];
  monitoringHoursFromMetadata?: number;
}

/**
 * 🔥 INTELLIGENT METHODOLOGY ROUTER
 * Routes to the correct calculation diagnostics component based on selected methodology
 */
const CalculationDiagnostics: React.FC<CalculationDiagnosticsProps> = ({ 
  errors, 
  tableData,
  monitoringHoursFromMetadata 
}) => {
  // Get methodology from localStorage
  const selectedRegistry = typeof window !== 'undefined' ? localStorage.getItem('selectedRegistry') : null;
  const selectedMethodology = typeof window !== 'undefined' ? localStorage.getItem('selectedMethodology') : null;
  
  console.log('🔍 CalculationDiagnostics Router:', {
    selectedRegistry,
    selectedMethodology,
    tableDataCount: tableData.length
  });

  // 🔥 INTELLIGENT ROUTING: Select the correct component based on methodology
  const renderMethodologySpecificDiagnostics = useMemo(() => {
    // Loading state
    if (!tableData || tableData.length === 0) {
      return (
        <Card style={{ textAlign: 'center', padding: '40px' }}>
          <Spin indicator={<LoadingOutlined style={{ fontSize: 48 }} spin />} />
          <Text type="secondary" style={{ display: 'block', marginTop: 16 }}>
            Loading calculation diagnostics...
          </Text>
        </Card>
      );
    }

    // Route based on methodology code
    const methodologyCode = selectedMethodology?.toUpperCase() || 'GSC2024';

    console.log('🎯 Routing to methodology:', methodologyCode);

    // PURO GSC2024 (puro.yml)
    if (methodologyCode === 'GSC2024' || selectedRegistry === 'PURO' && selectedMethodology === 'GSC2024') {
      console.log('✅ Loading Puro GSC2024 Diagnostics (puro.yml)');
        return (
        <PuroGSC2024Diagnostics
          data={tableData}
        />
      );
    }

    // PURO GSC000000 (Puro-Earth 1.yml)
    if (methodologyCode === 'GSC000000' || selectedRegistry === 'PURO' && selectedMethodology === 'GSC000000') {
      console.log('✅ Loading Puro GSC000000 Diagnostics (Puro-Earth 1.yml)');
  return (
        <PuroEarthGSC000000Diagnostics
          data={tableData}
        />
      );
    }

    // ISOMETRIC ISO000000 (ISO000000.yml)
    if (methodologyCode === 'ISO000000' || selectedRegistry === 'Isometric' || selectedRegistry === 'ISOMETRIC') {
      console.log('✅ Loading Isometric ISO000000 Diagnostics (ISO000000.yml)');
      return (
        <IsometricISO000000Diagnostics
          data={tableData}
        />
      );
    }

    // VERRA VCS (Verra-VCS.yml)
    if (methodologyCode === 'VERRA-VCS' || selectedRegistry === 'Verra' || selectedRegistry === 'VERRA') {
      console.log('✅ Loading Verra VCS Diagnostics (Verra-VCS.yml)');
      return (
        <VerraVCSDiagnostics
          data={tableData}
        />
      );
    }

    // Default fallback: Use GSC2024
    console.warn('⚠️ Unknown methodology, defaulting to GSC2024:', methodologyCode);
    return (
      <Card>
        <Alert
          message="Methodology Not Configured"
          description={`The selected methodology "${methodologyCode}" does not have a specific calculation diagnostics component. Showing default GSC2024 calculations.`}
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
        />
        <PuroGSC2024Diagnostics
          data={tableData}
        />
    </Card>
  );
  }, [selectedRegistry, selectedMethodology, tableData, errors, monitoringHoursFromMetadata]);

  return renderMethodologySpecificDiagnostics;
};

export default CalculationDiagnostics;

