import { useEffect, useState } from "react";
import styles from "./visualization.module.css";
import { Flex, message, Button } from "antd";
import MonitoringChart from "../charts/MonitoringChart";
import {
  allpressuremetricsData,
  allFlowMetricsData,
  recordstatistics,
} from "@/app/services/api/getDashboardData";
import { useAppContext } from "@/context/AppContext";
import ProgressChart from "../charts/ProgressChart";
import Image from "next/image";

interface DashboardMetric {
  title: string;
  description: string;
  value: string | number;
  icon: React.ReactNode;
  unit?: string;
}

interface PressureMetrics {
  injectionPressure: {
    total: number;
  };
  tubingPressure: {
    total: number;
  };
  annulusPressure: {
    total: number;
  };
}

interface FlowMetrics {
  co2Flowrate: {
    data: FlowMetric[];
  };
  waterFlowrate: {
    data: FlowMetric[];
  };
  liquidTracer: {
    data: FlowMetric[];
  };
  energy: {
    data: FlowMetric[];
  };
  co2Purity: {
    data: FlowMetric[];
  };
}

interface FlowMetric {
  timestamp: string;
  value: number;
}

interface Statistics {
  totalRecords: number | null;
  processedRecords: number | null;
  anomaliesDetected: number | null;
  complianceRate: number | null;
}

interface IAppProps {
  backProceed: () => void;
}

const Visualization: React.FC<IAppProps> = ({ backProceed }) => {
  const [pressureMetrics, setPressureMetrics] = useState<any | null>(null);
  const [flowMetrics, setFlowMetrics] = useState<any | null>(null);
  const [apiData, setApiData] = useState<{
    totalRecords: number;
    data: any[];
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [messageApi, contextHolder] = message.useMessage();
  const { setCurrent, setNavigateFrom } = useAppContext();
  const [statistics, setStatistics] = useState<Statistics>({
    totalRecords: null,
    processedRecords: null,
    anomaliesDetected: null,
    complianceRate: null,
  });
  // ✅ Load DQA results from localStorage
  useEffect(() => {
    const dqaResults = localStorage.getItem('dqaResults');
    if (dqaResults) {
      try {
        const results = JSON.parse(dqaResults);
        console.log('✅ Loaded DQA results from localStorage:', results);
        setStatistics({
          totalRecords: results.totalRecords || null,
          processedRecords: results.processedRecords || null,
          anomaliesDetected: results.anomaliesDetected || 0,
          complianceRate: results.complianceRate || 0
        });
      } catch (error) {
        console.error('Error parsing DQA results:', error);
      }
    } else {
      console.warn('⚠️ No DQA results found in localStorage. Please run DQA first.');
    }
    
    // ✅ AUTO-DETECT: Check if cache is stale (project dates changed but data not re-fetched)
    const projectStartDate = localStorage.getItem("projectStartDate");
    const projectEndDate = localStorage.getItem("projectEndDate");
    const lastFetchedStartDate = localStorage.getItem("lastFetchedStartDate");
    const lastFetchedEndDate = localStorage.getItem("lastFetchedEndDate");
    
    if (projectStartDate !== lastFetchedStartDate || projectEndDate !== lastFetchedEndDate) {
      console.warn("⚠️ STALE CACHE DETECTED! Project dates don't match last fetched dates.");
      console.log({
        projectDates: `${projectStartDate} to ${projectEndDate}`,
        cachedDates: `${lastFetchedStartDate} to ${lastFetchedEndDate}`
      });
      
      messageApi.warning({
        content: "Project dates have changed. Please go back to Data Mapping and fetch fresh data.",
        duration: 8,
        style: { marginTop: '20vh' }
      });
    }
  }, []);

  // Original fetchData function for pressure metrics

  useEffect(() => {
    const recordstatisticsfetchData = async () => {
      try {
        const data = await recordstatistics();
        console.log(data, "API Responserecordstatistics");

        // ⚠️ DON'T overwrite DQA results - only update if they're null
        setStatistics(prev => ({
          totalRecords: prev.totalRecords || data.statistics.totalRecords,
          processedRecords: prev.processedRecords || data.statistics.processedRecords,
          anomaliesDetected: prev.anomaliesDetected !== null ? prev.anomaliesDetected : data.statistics.anomaliesDetected,
          complianceRate: prev.complianceRate !== null ? prev.complianceRate : data.statistics.complianceRate
        }));
      } catch (error) {
        console.error("Error fetching dashboard data:", error);
        messageApi.error("Failed to fetch dashboard data");
      } finally {
        setLoading(false);
      }
    };

    recordstatisticsfetchData();
  }, [messageApi]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const data = await allpressuremetricsData();
        console.log(data, "API Response");

        // Set the pressure metrics if available
        if (data.metrics) {
          setPressureMetrics(data.metrics);
        }

        setApiData({
          totalRecords: data.totalRecords || 0,
          data: Array.isArray(data.data) ? data.data : [],
        });
      } catch (error) {
        console.error("Error fetching dashboard data:", error);
        messageApi.error("Failed to fetch dashboard data");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [messageApi]);

  // New fetchData function for flow metrics
  useEffect(() => {
    const chartfetchData = async () => {
      try {
        const flowData = await allFlowMetricsData();
        console.log("Flow Data:", flowData);

        // Set the flow metrics if available
        if (flowData.metrics) {
          setFlowMetrics(flowData.metrics);
        }
      } catch (error) {
        console.error("Error fetching flow metrics data:", error);
        messageApi.error("Failed to fetch flow metrics data");
      } finally {
        setLoading(false);
      }
    };

    chartfetchData();
  }, [messageApi]);

  const firstRecord = apiData?.data?.[0] || null;

  const handleContinue = async () => {
    setNavigateFrom("continue");
    setCurrent(3);
  };

  const onBack = () => {
    // Go back to step 2 (Data Mapping)
    setCurrent(2);
    backProceed?.();
  };

  // Get pressure values or defaults

  // const injectionPressure = Math.round(parseFloat(pressureMetrics?.injectionPressure?.average || "0"));
  const injectionPressure = Math.round(
    parseFloat(pressureMetrics?.injectionPressure?.average || "0")
  );
  const tubingPressure = Math.round(
    parseFloat(pressureMetrics?.tubingPressure?.average || "0")
  );
  const annulusPressure = Math.round(
    parseFloat(pressureMetrics?.annulusPressure?.average || "0")
  );

  console.log(injectionPressure, "injectionPressure");

  console.log(injectionPressure, "injectionPressure");

  // Helper function to format timestamp for display
  const formatTimestamp = (timestamp: string) => {
    // ✅ Parse DD/MM/YYYY format correctly (e.g., "01/11/2025 00:00:00")
    const parts = timestamp.trim().split(/[\s/]/); // Split by space or slash
    if (parts.length >= 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1; // Month is 0-indexed
      const year = parseInt(parts[2], 10);
      const date = new Date(year, month, day);
      
      // Validate the date is correct
      if (!isNaN(date.getTime())) {
        return date.toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
      }
    }
    
    // Fallback to original parsing if format doesn't match
    const date = new Date(timestamp);
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Helper function to transform flow metric data for MonitoringChart
  const transformFlowData = (data: FlowMetric[] | undefined) => {
    if (!data) return [];

    return data.map((item) => ({
      time: formatTimestamp(item.timestamp),
      value: item.value,
    }));
  };

  return (
    <div className={styles.MonitoringPage}>
      {contextHolder}

      <div className={styles.ReadingCardCon}>
        {/* Total Records */}
        <div className={styles.ReadingCard}>
          <div className={styles.cardContent}>
            <h5>Total Records</h5>
            <strong> {statistics.totalRecords ?? "N/A"}</strong>
          </div>
          <div className={styles.imageCon}>
            <Image
              src="/DataMonitoringPage/totalRecordIcon.svg"
              alt="Total Records"
              width={80}
              height={80}
            />
            <div className={styles.imgbgOrange}></div>
          </div>
        </div>

        {/* Parameter */}
        <div className={styles.ReadingCard}>
          <div className={styles.cardContent}>
            <h5>Processed Records</h5>
            <strong>{statistics.processedRecords ?? "N/A"}</strong>
          </div>
          <div className={styles.imageCon}>
            <Image
              src="/DataMonitoringPage/processedRecordIcon.svg"
              alt="Total Records"
              width={80}
              height={80}
            />
            <div className={styles.imgbgBlue}></div>
          </div>
        </div>

        {/* Value */}
        <div className={styles.ReadingCard}>
          <div className={styles.cardContent}>
            <h5>Anomalies Detected</h5>
            <strong>{statistics.anomaliesDetected ?? "N/A"}</strong>
          </div>
          <div className={styles.imageCon}>
            <Image
              src="/DataMonitoringPage/anomaliesIcon.svg"
              alt="Total Records"
              width={80}
              height={80}
            />
            <div className={styles.imgbgGreen}></div>
          </div>
        </div>

        {/* Quality */}
        <div className={styles.ReadingCard}>
          <div className={styles.cardContent}>
            <h5>Compliance Rate</h5>
            <strong>{statistics.complianceRate ?? "N/A"}</strong>
          </div>
          <div className={styles.imageCon}>
            <Image
              src="/DataMonitoringPage/complianceIcon.svg"
              alt="Total Records"
              width={80}
              height={80}
            />
            <div className={styles.imgbgYellow}></div>
          </div>
        </div>
      </div>

      <div className={styles.progressbarChartCon}>
        <ProgressChart
          value={injectionPressure}
          color1="#28496B"
          color2="#427698"
          title="INJECTION PRESSURE"
          grColor1="#FFFFFF"
          grColor2="#D7EFFF"
          valueFontSize={14}
        />
        <ProgressChart
          value={tubingPressure}
          color1="#608A6D"
          color2="#7CAC6A"
          title="TUBING PRESSURE"
          grColor1="#FFFFFF"
          grColor2="#E9FFE1"
          valueFontSize={14}
        />
        <ProgressChart
          value={annulusPressure}
          color1="#F1945D"
          color2="#F39F60"
          title="ANNULUS PRESSURE"
          grColor1="#FFFFFF"
          grColor2="#FFECDD"
          valueFontSize={14}
        />
      </div>

      {flowMetrics && (
        <>
          <div
            style={{
              overflowX: "auto",
              width: "100%",
              minHeight: "500px",
            }}
          >
            <div
              style={{
                minWidth: "3000px",
                width: "max-content",
              }}
            >
              <MonitoringChart
                title="CO₂ Flow Rate"
                subtitle="Hourly Readings"
                data={transformFlowData(flowMetrics.co2Flowrate.data)}
                strokeColor="#DF7626"
                gradientFrom="#DF762633"
                gradientTo="#DF762600"
              />
            </div>
          </div>

          <div
            style={{
              overflowX: "auto",
              width: "100%",
              minHeight: "500px",
            }}
          >
            <div
              style={{
                minWidth: "3000px",
                width: "max-content",
              }}
            >
              <MonitoringChart
                title="Water Flow Rate"
                subtitle="Hourly Readings"
                data={transformFlowData(flowMetrics.waterFlowrate.data)}
                strokeColor="#1890FF"
                gradientFrom="#1890FF33"
                gradientTo="#1890FF00"
              />
            </div>
          </div>

          <div
            style={{
              overflowX: "auto",
              width: "100%",
              minHeight: "500px",
            }}
          >
            <div
              style={{
                minWidth: "3000px",
                width: "max-content",
              }}
            >
              {/* Liquid Tracer */}
              <MonitoringChart
                title="Liquid Tracer"
                subtitle="Hourly Readings"
                data={transformFlowData(flowMetrics.liquidTracer.data)}
                strokeColor="#52C41A"
                gradientFrom="#52C41A33"
                gradientTo="#52C41A00"
              />
            </div>
          </div>

          <div
            style={{
              overflowX: "auto",
              width: "100%",
              minHeight: "500px",
            }}
          >
            <div
              style={{
                minWidth: "5000px", // Increased width
                width: "max-content",
                height: "500px", // Fixed height
              }}
            >
              <MonitoringChart
                title="Energy Consumption"
                subtitle="Hourly Readings"
                data={transformFlowData(flowMetrics.energy.data)}
                chartType="bar"
                gradientFrom="#722ED1"
                gradientTo="#D3ADF7"
                // Explicit chart configuration
                // height={500}
                // width={5000}
                // barSize={30}
                // margin={{
                //   top: 20,
                //   right: 30,
                //   left: 20,
                //   bottom: 100 // Increased bottom margin
                // }}
                // // X-axis configuration
                // xAxisProps={{
                //   dataKey: "time",
                //   interval: 0, // Show all labels
                //   angle: -45, // Rotate labels
                //   textAnchor: "end",
                //   height: 80, // Height for rotated labels
                //   tick: {
                //     fontSize: 12,
                //     fill: '#666'
                //   }
                // }}
                // // Y-axis configuration
                // yAxisProps={{
                //   width: 80,
                //   tick: {
                //     fontSize: 12
                //   }
                // }}
                // // Tooltip configuration
                // tooltipProps={{
                //   formatter: (value) => [`${value} kWh`, 'Energy'],
                //   labelFormatter: (label) => `Time: ${label}`
                // }}
              />
            </div>
          </div>

          <div
            style={{
              overflowX: "auto",
              width: "100%",
              minHeight: "500px",
            }}
          >
            <div
              style={{
                minWidth: "3000px",
                width: "max-content",
              }}
            >
              {/* CO2 Purity */}
              <MonitoringChart
                title="CO₂ Purity"
                subtitle="Hourly Readings"
                data={transformFlowData(flowMetrics.co2Purity.data)}
                strokeColor="#722ED1"
                gradientFrom="#722ED133"
                gradientTo="#722ED100"
              />
            </div>
          </div>
        </>
      )}

      <Flex
        gap={20}
        justify="space-between"
        align="anchor-center"
        style={{ marginTop: "20px" }}
      >
        {/* <RecordChart />
        <CategoryChart /> */}
      </Flex>

      <Flex gap={16} align="center" className={styles.buttonContainer}>
        <Button
          type="primary"
          htmlType="submit"
          onClick={handleContinue}
          className={styles.proceedButton}
          icon={
            <span style={{ fontSize: '16px', marginLeft: '8px' }}>→</span>
          }
          iconPosition="end"
        >
          Proceed for Data Qualification
        </Button>

        <Button
          onClick={onBack}
          className={styles.backButton}
          icon={
            <span style={{ fontSize: '16px', marginRight: '8px' }}>←</span>
          }
        >
          Back
        </Button>
      </Flex>
    </div>
  );
};

export default Visualization;
