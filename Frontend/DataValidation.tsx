// DataMapping.tsx
import {
    ApiOutlined,
    CloseOutlined,
    FileTextOutlined,
    SaveOutlined,
    UploadOutlined,
  } from "@ant-design/icons";
  import styles from "../page.module.css";
  import {
    Button,
    Card,
    Form,
    Input,
    List,
    message,
    Select,
    Typography,
    Upload,
    UploadFile,
    Table,
  } from "antd";
  import { useEffect, useState } from "react";
  import { RiUploadCloud2Fill } from "react-icons/ri";
  import CustomBtn from "@/app/components/Btn";
  import { RcFile } from "antd/es/upload";
  import {
    getCSVData,
    getManualInput,
    RunValidation,
    uploadCSV,
    uploadJson,
  } from "@/app/services/api/uploadCSV";
  import { FaFileCsv } from "react-icons/fa";
  import { EndPointType, postEndpoint } from "@/app/services/api/postEndpoint";
  import { SendJsonTo_S3 } from "@/app/services/api/send-Json-to-S3";
  import clsx from "clsx";
  import { useAppContext } from "@/context/AppContext";
  import { SampleExellDownload } from "@/app/services/api/sampleExellDownload";
  import CsvErrorReport from "./src/app/process/components/CSVErrorReport";
  import { FiDownloadCloud, FiEdit2 } from "react-icons/fi";
  import { BsCheck2Circle } from "react-icons/bs";
  
  const { Title, Text } = Typography;
  const { Option } = Select;
  const { Dragger } = Upload;
  
  type OptionKey = "file" | "api" | "manual";
  
  interface Option {
    key: OptionKey;
    label: string;
    icon: React.ReactNode;
  }
  
  type FieldType = {
    apiEndpoint?: string;
    apiKey?: string;
  };
  
  const formatFileSize = (size?: number) => {
    if (!size) return "";
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(2)} KB`;
    return `${(size / 1024 / 1024).toFixed(2)} MB`;
  };
  
  const options: Option[] = [
    { key: "file", label: "File Upload", icon: <UploadOutlined /> },
    { key: "api", label: "API Connection", icon: <ApiOutlined /> },
    { key: "manual", label: "Manual Input", icon: <FileTextOutlined /> },
  ];
  
  const manualData = [
    {
      firstName: "John",
      lastName: "Doe",
      age: 35,
      location: "New York",
      occupation: "Engineer",
    },
    {
      firstName: "Jane",
      lastName: "Smith",
      age: 28,
      location: "Los Angeles",
      occupation: "Designer",
    },
    {
      firstName: "Carlos",
      lastName: "Martinez",
      age: 42,
      location: "Miami",
      occupation: "Manager",
    },
  ];
  
  interface IAppProps {
    CSVdata: any;
    tableData?: any[];
    setTableData: (data: any[]) => void;
    isEditing: boolean;
    setIsEditing: (editing: boolean) => void;
    editedData?: any[];
    setEditedData: (data: any[]) => void;
    // errorReport removed - now using context ✅
  }
  
  interface TableRow {
    [key: string]: any;
  }
  
  // Helper function to process metadata for display
  const processMetadata = (metadata: any): string => {
    if (!metadata || Object.keys(metadata).length === 0) return "N/A";
  
    try {
      // If it's already a string, return it
      if (typeof metadata === "string") return metadata;
  
      // Format as a readable string
      const formatted = Object.entries(metadata)
        .map(([key, value]) => {
          if (Array.isArray(value)) {
            return `${key}: ${value.join(", ")}`;
          }
          return `${key}: ${value}`;
        })
        .join(" | ");
  
      return formatted;
    } catch (e) {
      return String(metadata);
    }
  };
  
  const DataValidation: React.FC<IAppProps> = ({
    tableData = [],
    setTableData,
    isEditing,
    setIsEditing,
    editedData = [],
    setEditedData,
    // errorReport removed ✅
  }) => {
    const { current, setCurrent, setNavigateFrom, errorReport, setErrorReport } =
    useAppContext();  // ✅ Added errorReport and setErrorReport
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [active, setActive] = useState<OptionKey>("file");
    const [messageApi, contextHolder] = message.useMessage();
    const [apiTableData, setApiTableData] = useState<any[]>([]);
    const [hasUploaded, setHasUploaded] = useState<boolean>(false);
    const [dataFetched, setDataFetched] = useState<boolean>(false);
    const [rows, setRows] = useState<any[]>([]);
  
    // Fetch data whenever the component mounts or when current step is 2
     const fetchCSVData = async () => {
        try {
          const res = await getCSVData();
          console.log("CSV Data:", res);
          setTableData(res || []);
          setRows(res || []);
          setErrorReport(null);
          // Set dataFetched to true if there's actual data
          if (res && res.length > 0) {
            setDataFetched(true);
            setHasUploaded(true);
          }
        } catch (error: any) {
          console.error("Error fetching CSV data:", error);
          messageApi.error({
            content: error?.message || "Failed to fetch CSV data",
          });
          setTableData([]);
        }
      };
  
    useEffect(() => {
     
      if (current === 3) {
        fetchCSVData();
      }
      if (active === "manual") {
  
        if(rows.length > 0){
          fetchCSVData(); 
        }
        else
        {
    fetchManualInput();
        }
      
  
      }
    }, [current, setTableData, active]);
  
    const fetchManualInput = async () => {
  
      try {
        const res = await getManualInput();
        setRows(res?.data);
        console.log(res.data);
      } catch (error: any) {
        console.error("Error fetching manual data:", error);
        messageApi.error({
          content: error?.message || "Failed to fetch manual data",
        });
        setRows([]);
      }
    };
  
    // Show error when switching to manual import without data
    // useEffect(() => {
    //   if (active === "manual" && (!dataFetched || tableData.length === 0)) {
    //     messageApi.error({
    //       content:
    //         "No data available for manual input. Please upload a CSV file first.",
    //       duration: 5,
    //     });
    //   }
    // }, [active, dataFetched, tableData.length]);
  
    const downloadCSV = async () => {
      try {
        let csvText = await SampleExellDownload();
      } catch (error: any) {
        console.error("Error downloading CSV:", error);
        messageApi.error(
          `Error downloading CSV: ${error?.message || "Unknown error"}`
        );
      }
    };
  
    useEffect(() => {
      if (fileList.length > 0 && fileList[0]?.originFileObj) {
        uploadCSVFile(fileList[0].originFileObj as File);
      }
    }, [fileList]);
  
    const uploadCSVFile = async (file: File) => {
        console.log("🔍 Starting CSV upload:", file.name);
      
        try {
          // Step 1: Upload CSV
          const uploadRes = await uploadCSV(file);
          console.log("✅ CSV uploaded successfully");
      
          if (uploadRes?.summary) {
            localStorage.setItem("csvSummary", JSON.stringify(uploadRes.summary));
          }
      
          // Step 2: Automatically run validation
          messageApi.loading({
            content: 'Running validation...',
            key: 'validation-loading',
            duration: 0
          });
      
          try {
            const validationRes = await RunValidation();
            console.log("✅ Validation completed:", {
              hasScope: !!validationRes.scope,
              hasCriticalParams: !!validationRes.criticalParameters,
              hasSummary: !!validationRes.summary,
              scopeKeys: validationRes.scope ? Object.keys(validationRes.scope) : [],
              criticalParamsCount: validationRes.criticalParameters?.length || 0,
            });
      
            // ✅ FIX: Store the COMPLETE validation result
            setErrorReport({
              ...validationRes,
              scope: validationRes.scope,
              criticalParameters: validationRes.criticalParameters,
              schemaValidations: validationRes.schemaValidations,
            });
            
            messageApi.success({
              content: `CSV uploaded and validated! ${validationRes.summary?.validRows || 0} valid rows.`,
              key: 'validation-loading',
              duration: 3,
            });
          } catch (validationError: any) {
            console.error("❌ Auto-validation failed:", validationError);
            messageApi.destroy('validation-loading');
            messageApi.warning({
              content: "Upload successful, but please run validation manually!",
              duration: 5,
            });
            
            // Store upload response as fallback
            setErrorReport({
              ...uploadRes,
              scope: uploadRes.scope || {},
              criticalParameters: uploadRes.criticalParameters || [],
            });
          }
      
          // Step 3: Fetch updated data
          const updatedData = await getCSVData();
          setTableData(updatedData || []);
          setHasUploaded(true);
          setDataFetched(true);
          
        } catch (err: any) {
          console.error("❌ Failed to upload CSV:", err);
          messageApi.error(err?.message || "Failed to upload CSV file");
      
          setErrorReport({
            success: false,
            message: err?.message || "Failed to upload CSV file",
            errors: err?.errors || [],
            summary: err?.summary || null,
            scope: err?.scope || {},
            criticalParameters: err?.criticalParameters || [],
          });
        }
      };
  
    const handleRemove = (uid: string) => {
      setFileList((prev) => prev.filter((file) => file.uid !== uid));
      setApiTableData([]);
      setErrorReport(null);
      setIsEditing(false);
      setHasUploaded(false);
      setDataFetched(false);
    };
  
    const handleBeforeUpload = (file: RcFile) => {
      const isCsv = file.type === "text/csv" || file.name.endsWith(".csv");
      if (!isCsv) {
        messageApi.error("You can only upload CSV files!");
        return Upload.LIST_IGNORE;
      }
  
      const uploadFile: UploadFile = {
        uid: String(Date.now()),
        name: file.name,
        status: "done",
        originFileObj: file,
        size: file.size,
        type: file.type,
      };
  
      setFileList([uploadFile]);
      return false;
    };
  
    const props = {
      multiple: false,
      showUploadList: false,
      fileList,
      beforeUpload: handleBeforeUpload,
      onRemove: (file: UploadFile) => handleRemove(file.uid),
    };
  
    const handleCellChange = (
      rowIndex: number,
      columnKey: string,
      value: any
    ) => {
      const newData = [...(editedData || tableData)];
      newData[rowIndex] = { ...newData[rowIndex], [columnKey]: value };
      setEditedData(newData);
    };
  
    const handleEdit = () => {
      setEditedData([...tableData]);
      setIsEditing(true);
      // setErrorReport(null);
    };
  
    const handleValidation = async () => {
        try {
          const res = await RunValidation();
      
          // ✅ Enhanced logging
          console.log('🔍 Validation response:', {
            hasScope: !!res.scope,
            hasCriticalParams: !!res.criticalParameters,
            hasSummary: !!res.summary,
            scopeKeys: res.scope ? Object.keys(res.scope) : [],
            criticalParamsCount: res.criticalParameters?.length || 0,
          });
      
          // ✅ Store COMPLETE validation result
          setErrorReport({
            ...res,
            scope: res.scope,
            criticalParameters: res.criticalParameters,
            schemaValidations: res.schemaValidations,
          });
      
          messageApi.success(res?.message || "Validation completed successfully");
          setIsEditing(false);
        } catch (error: any) {
          console.error("Error running validation:", error);
          messageApi.error(error?.message || "Failed to validate data");
      
          // ✅ FIX: Include all fields in error case too
          setErrorReport({
            success: false,
            message: error?.message || "Failed to validate data",
            errors: error?.errors || [],
            warnings: error?.warnings || [],
            summary: error?.summary || null,
            scope: error?.scope || {},
            criticalParameters: error?.criticalParameters || [],
          });
        }
      };
    console.log("setErrorReport", errorReport);
  
    // const handleVerification = async () => {
    //   try {
    //     // 1️⃣ Run validation
    //     const res = await RunValidation();
  
    //     // 4️⃣ Handle response
    //     message.success(res.message);
    //     console.log("Saved Data:", res.data || res);
    //   } catch (error: unknown) {
    //     console.error("Error during manual save:", error);
    //     message.error(`Data save failed: ${(error as Error)?.message}`);
    //   }
    // };
  
    const generateColumns = (data: any[], isEditing: boolean) => {
      if (!data || data.length === 0) return [];
  
      // Add serial number column at the beginning
      const columns = [
        {
          title: "S.No",
          key: "serialNumber",
          width: 80,
          render: (text: any, record: any, index: number) => index + 1,
        },
        ...Object.keys(data[0]).map((key) => ({
          title: key.replace(/_/g, " ").toUpperCase(),
          dataIndex: key,
          key: key,
          width: key === "metadata" ? 300 : 150,
          render: (text: any, record: any, index: number) => {
            // Special handling for METADATA column
            if (key === "metadata") {
              return processMetadata(text);
            }
  
            // Special handling for VALIDATION_RULES
            // if (key === "validation_rules") {
            //   return text || "N/A";
            // }
  
            // Default rendering
            if (text === null || text === undefined) return "N/A";
            if (typeof text === "object") return JSON.stringify(text);
  
            // Editable input field
            if (isEditing && key === "value") {
              return (
                <Input
                  value={(editedData[index] && editedData[index][key]) || text}
                  onChange={(e) => handleCellChange(index, key, e.target.value)}
                  style={{ width: "100%" }}
                />
              );
            }
  
            return text;
          },
        })),
      ];
  
      return columns;
    };
    const generateManualColumns = (data: any[]) => {
      if (!data || data.length === 0) return [];
  
      // Add serial number column at the beginning
      const columns = [
        {
          title: "S.No",
          key: "serialNumber",
          width: 80,
          render: (text: any, record: any, index: number) => index + 1,
        },
        ...Object.keys(data[0]).map((key) => ({
          title: key.replace(/_/g, " ").toUpperCase(),
          dataIndex: key,
          key: key,
          width: key === "metadata" ? 300 : 150,
          render: (text: any, record: any, index: number) => {
            // Special handling for METADATA column
            if (key === "metadata") {
              return processMetadata(text);
            }
  
            // Special handling for VALIDATION_RULES
            // if (key === "validation_rules") {
            //   return text || "N/A";
            // }
  
            // Default rendering
            if (text === null || text === undefined) return "N/A";
            if (typeof text === "object") return JSON.stringify(text);
  
            // Editable input field
            if (key === "value") {
              return (
                <Input
                  value={(rows[index] && rows[index][key]) || text}
                  onChange={(e) =>
                    handleManualCellChange(index, key, e.target.value)
                  }
                  style={{ width: "100%" }}
                />
              );
            }
  
            return text;
          },
        })),
      ];
  
      return columns;
    };
  
      const handleManualCellChange = (
      rowIndex: number,
      key: any,
      value: string
    ) => {
      const updated = [...rows];
      updated[rowIndex] = {
        ...updated[rowIndex],
        [key]: Number(value) || value,
      };
      setRows(updated);
    };
  
    const onFinish = (value: EndPointType) => {
      let data: any[] = [];
      postEndpoint(value)
        .then((res) => {
          data = res.data;
          return SendJsonTo_S3(res.data);
        })
        .then(() => {
          message.success("JSON successfully sent to S3");
          setApiTableData(data);
        })
        .catch((err) => {
          console.error("Error in onFinish:", err);
          message.error(err?.message || "Something went wrong");
        });
    };
  
    const handleProceed = async () => {
      // const validationRes = await validation(schema);
      // console.log("Validation result:", validationRes);
      // setCurrent(2);
    };
  
    const handleContinue = async () => {
      // ✅ ENHANCED CHECK: Verify errorReport has the required data
      if (!errorReport || !errorReport.scope || !errorReport.summary) {
        messageApi.error({
          content: "Please click 'Run Validation' button before proceeding!",
          duration: 5,
        });
        console.error('❌ ErrorReport incomplete:', {
          hasErrorReport: !!errorReport,
          hasScope: !!errorReport?.scope,
          hasSummary: !!errorReport?.summary
        });
        return;
      }
    
      console.log('🔍 DataValidation - handleContinue called');
      console.log('✅ errorReport.scope:', errorReport.scope);
      console.log('✅ errorReport.summary:', errorReport.summary);
    
      setCurrent(4);
      setNavigateFrom("continue");
    };
  
  
    // Determine if table should be shown
    const shouldShowTable = hasUploaded && dataFetched && tableData.length > 0;
  
  
    // Delete a row
    // const handleDeleteRow = (index: number) => {
    //   const updated = rows.filter((_, i) => i !== index);
    //   setRows(updated);
    // };
  
    // Add a new empty row
    // const handleAddRow = () => {
    //   setRows([
    //     ...rows,
    //     {
    //       firstName: "",
    //       lastName: "",
    //       age: "",
    //       location: "",
    //       occupation: "",
    //     },
    //   ]);
    // };
  
    const handleManualSave = async (): Promise<void> => {
      try {
        const payload = {
          measurements: rows,
        };
        const res = await uploadJson(payload);
  
        messageApi.success(res.message);
        // console.log("Saved Data:", res.data || res);
      } catch (error: unknown) {
        console.error("Error during manual save:", error);
        messageApi.error(`Data save failed: ${(error as Error)?.message}`);
      }
    };
  
    const handleSave = async (): Promise<void> => {
      try {
        const payload = {
          measurements: editedData,
        };
        const res = await uploadJson(payload);
  
        messageApi.success(res.message);
        fetchCSVData(); // Refresh data after save
        setIsEditing(false);
        // console.log("Saved Data:", res.data || res);
      } catch (error: unknown) {
        console.error("Error during manual save:", error);
        message.error(`Data save failed: ${(error as Error)?.message}`);
      }
    };
  
    // const handleManualValidation = async () => {
    //   const payload = {};
    //   try {
    //     const res = await RunManualValidation(payload);
  
    //     message.success(res.message);
    //     console.log("Saved Data:", res.data || res);
    //   } catch (error: unknown) {
    //     console.error("Error during manual save:", error);
    //     message.error(`Data save failed: ${(error as Error)?.message}`);
    //   }
    // };
  
    // const handleManualVerification = async () => {
    //   const payload = {};
    //   try {
    //     const res = await RunManualVerification(payload);
  
    //     message.success(res.message);
    //     console.log("Saved Data:", res.data || res);
    //   } catch (error: unknown) {
    //     console.error("Error during manual save:", error);
    //     message.error(`Data save failed: ${(error as Error)?.message}`);
    //   }
    // };
  
    return (
      <section className={styles.fileUploadContainer}>
        {contextHolder}
        <Card className={styles.upload_options_card}>
          {options.map((opt) => (
            <div
              key={opt.key}
              className={clsx(
                styles.option_item,
                active === opt.key ? styles.active : ""
              )}
              onClick={() => setActive(opt.key)}
            >
              <span className={styles.icon}>{opt.icon}</span>
              <span className={styles.label}>{opt.label}</span>
            </div>
          ))}
        </Card>
  
        {/* file */}
        {active === "file" && (
          <div className={styles.fileMainCon}>
            <Card className={styles.InputCard}>
              <div className={styles.DocumentUpload}>
                <div className={styles.container}>
                  <div className={styles.draggerCon}>
                    <Dragger {...props}>
                      <div style={{ marginBottom: "20px" }}>
                        <RiUploadCloud2Fill
                          style={{ fontSize: "40px", color: "#ff7a1a" }}
                        />
                      </div>
  
                      <Button type="text">
                        <span
                          style={{
                            color: "#8B9B43",
                            fontWeight: "500",
                            textDecoration: "underline",
                          }}
                        >
                          Click here
                        </span>
                        <span
                          style={{
                            color: "black",
                            textDecoration: "none",
                            fontWeight: "400",
                          }}
                        >
                          {" "}
                          or Drag & Drop to Upload Files
                        </span>
                      </Button>
                    </Dragger>
                  </div>
  
                  <List
                    itemLayout="horizontal"
                    dataSource={fileList}
                    className={styles.fileList}
                    locale={{ emptyText: null }}
                    style={{ marginBottom: "20px" }}
                    renderItem={(file) => (
                      <List.Item
                        className={styles.fileItem}
                        actions={[
                          <CloseOutlined
                            key="remove"
                            className={styles.removeIcon}
                            onClick={() => handleRemove(file.uid)}
                          />,
                        ]}
                      >
                        <List.Item.Meta
                          avatar={
                            <FaFileCsv
                              style={{ fontSize: "32px", color: "green" }}
                            />
                          }
                          title={
                            <span className={styles.fileName}>{file.name}</span>
                          }
                          description={
                            <span className={styles.fileSize}>
                              {formatFileSize(file.size)}
                            </span>
                          }
                        />
                      </List.Item>
                    )}
                  />
  
                  {/* Show error report if there are errors */}
                  {errorReport?.errors?.length > 0 && (
                    <CsvErrorReport
                      summary={errorReport?.summary}
                      errors={errorReport?.errors}
                    />
                  )}
  
                  {/* Only show table after successful upload and data fetch */}
                  {shouldShowTable && (
                    <Table
                      columns={generateColumns(tableData, isEditing)}
                      dataSource={isEditing ? editedData || tableData : tableData}
                      rowKey={(_, index) => String(index)}
                      pagination={false}
                      scroll={{ x: "max-content", y: 500 }}
                      bordered
                      size="middle"
                    />
                  )}
                </div>
              </div>
            </Card>
            <div className={styles.actionCon}>
              <CustomBtn
                label="Proceed"
                btnType="primary"
                onClick={handleContinue}
              />
  
              <CustomBtn
                label={"Edit"}
                btnType={"outlined"}
                icon={<FiEdit2 />}
                onClick={handleEdit}
              />
  
              <CustomBtn
                label={"Save"}
                btnType={"outlined"}
                icon={<SaveOutlined />}
                onClick={handleSave}
              />
  
              <CustomBtn
                label="Download"
                btnType="outlined"
                icon={<FiDownloadCloud />}
                onClick={() => downloadCSV()}
              />
  
              <CustomBtn
                label={"Run Validation"}
                btnType={"outlined"}
                icon={<BsCheck2Circle />}
                onClick={handleValidation}
              />
  
              {/* <CustomBtn
                label={"Run Verification"}
                btnType={"outlined"}
                icon={<BsCheck2Circle />}
                onClick={handleVerification}
              /> */}
            </div>
          </div>
        )}
  
        {/* API Connection */}
        {active === "api" && (
          <div className={styles.fileMainCon}>
            <Card className={styles.customCard}>
              <Title level={5} style={{ marginBottom: "4px" }}>
                API Connection
              </Title>
              <Text
                type="secondary"
                style={{ display: "block", marginBottom: "16px" }}
              >
                Connect directly to external API for data mapping.
              </Text>
  
              <Form
                name="basic"
                onFinish={onFinish}
                autoComplete="off"
                initialValues={{ apiEndpoint: "apiEndpoint", apiKey: "apiKey" }}
                layout="vertical"
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <Form.Item<FieldType>
                    name="apiEndpoint"
                    rules={[
                      { required: true, message: "Please input API Endpoint!" },
                    ]}
                  >
                    <Input placeholder="Enter API Endpoint" size="large" />
                  </Form.Item>
                  <Form.Item<FieldType>
                    name="apiKey"
                    rules={[{ required: true, message: "Please input API Key!" }]}
                  >
                    <Input placeholder="Enter API Key" size="large" />
                  </Form.Item>
                  <Button
                    type="primary"
                    htmlType="submit"
                    style={{
                      backgroundColor: "#ff7a1a",
                      width: "fit-content",
                      height: "48px",
                    }}
                    onClick={handleProceed}
                  >
                    Submit
                  </Button>
                </div>
              </Form>
  
              {apiTableData.length > 0 && (
                <div>
                  <Table
                    columns={generateColumns(apiTableData, false)}
                    dataSource={apiTableData}
                    rowKey={(_, index) => String(index)}
                    pagination={false}
                    scroll={{ x: "max-content", y: 500 }}
                    bordered
                    size="middle"
                  />
                </div>
              )}
            </Card>
          </div>
        )}
  
        {/* Manual Input */}
        {active === "manual" && (
          <div className={styles.fileMainCon}>
            <Card
              style={{
                maxWidth: 880,
                width: "100%",
                margin: "0 auto",
                borderRadius: 12,
                // padding: 16,
                backgroundColor: "#fff",
              }}
            >
              <Title level={5} style={{ marginBottom: 20 }}>
                MANUAL INPUT
              </Title>
  
              {errorReport?.errors?.length > 0 && (
                <CsvErrorReport
                  summary={errorReport?.summary}
                  errors={errorReport?.errors}
                />
              )}
  
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  paddingRight: "10px",
                  paddingBottom: "10px",
                  maxHeight: "70vh", // limit total height
                  // overflowY: "auto", // enable vertical scroll
                  overflowX: "hidden", // prevent horizontal scroll on parent
                }}
              >
                <Table
                  columns={generateManualColumns(rows)}
                  dataSource={rows}
                  rowKey={(_, index) => String(index)}
                  pagination={false}
                  bordered
                  size="middle"
                  scroll={{
                    x: "max-content", // enable horizontal scroll inside table
                    y: "50vh", // table body height scroll
                  }}
                  style={{
                    width: "100%",
                    overflow: "auto", // allow inner scroll
                    background: "white",
                    borderRadius: 8,
                  }}
                />
                </div>
            </Card>
            {/* Footer Buttons */}
            <div
              style={{
                marginTop: 24,
                display: "flex",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <CustomBtn
                label="Proceed"
                btnType="primary"
                onClick={handleContinue}
              />
  
              <CustomBtn
                label={"Save"}
                btnType={"outlined"}
                icon={<SaveOutlined />}
                onClick={handleManualSave}
              />
  
              <CustomBtn
                label="Run Validation"
                btnType="outlined"
                icon={<BsCheck2Circle />}
                onClick={handleValidation}
              />
              {/* <CustomBtn
                label="Run Verification"
                btnType="outlined"
                icon={<BsCheck2Circle />}
                onClick={handleManualVerification}
              /> */}
            </div>
          </div>
        )}
      </section>
    );
  };
  
  export default DataValidation;