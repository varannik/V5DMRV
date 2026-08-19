"use client";

import React, { useEffect, useState } from "react";
import { Layout, Menu, Avatar, message, Segmented, Tooltip } from "antd";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutOutlined,
  DatabaseOutlined,
  ProjectOutlined,
  BranchesOutlined,
  LoadingOutlined,
  BarChartOutlined,
  FileSearchOutlined,
  CheckCircleOutlined,
  FileTextOutlined,
  ExperimentOutlined,
  SafetyCertificateOutlined,
  HomeOutlined,
  ClusterOutlined,
  CalendarOutlined,
  CheckSquareOutlined,
  FolderOpenOutlined,
  CreditCardOutlined,
  SwapOutlined,
  SendOutlined,
  ShoppingCartOutlined,
  HistoryOutlined,
  AppstoreOutlined,
  StopOutlined,
  AimOutlined,
  UserAddOutlined,
  ReadOutlined,
  UsergroupAddOutlined,
  LineChartOutlined,
  UserOutlined,
  FileProtectOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { useAppContext } from "@/context/AppContext";
import { useScreenSize } from "../hook/useScreenSize";
import "../styles/SideBarMenu.css";
import { MdKeyboardArrowRight } from "react-icons/md";
import { HiOutlineLogout } from "react-icons/hi";
import clsx from "clsx";
import { IoMdClose } from "react-icons/io";
import { GetProjects, GetSubProjects } from "@/app/services/api/postSubProject";
import { getTenantId } from "@/app/utils/localStorage";
import type { MenuProps } from "antd";
import { isLedgerNavTab, isLedgerTab, ledgerNavTab } from "@/app/ledger/types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "@/app/ledger/utils/registryConnection";
import { isV3Tab, V3_ACTIVE_REGISTRY } from "@/app/v3/types/v3";

const { Sider } = Layout;

// ✅ INITIALS FUNCTION
const getInitials = (name: string) => {
  if (!name) return 'U';
  const parts = name.trim().split(' ');
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0][0]?.toUpperCase() || 'U';
};

interface Project {
  project_id: string | number;
  name: string;
  description: string;
  project_type: string;
  location?: string;
  coordinates?: string;
  start_date?: string;
  end_date?: string;
  expected_carbon_reduction?: number;
  status: string;
  verification_status: string;
  metadata: unknown;
}

interface SubProject {
  subproject_id: string | number;
  project_id: string | number;
  name: string;
  description?: string;
  subproject_type?: string;
  area_hectares?: number;
  status: string;
}

type SidebarMenuProps = {
  hideNav: boolean;
  setHideNav: React.Dispatch<React.SetStateAction<boolean>>;
  handleCollapse: (collapsed: boolean) => void;
};

export default function SidebarMenu({
  hideNav,
  setHideNav,
  handleCollapse,
}: SidebarMenuProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { width } = useScreenSize();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [authData, setAuthData] = useState({ name: "", email: "" });

  const {
    current,
    setCurrent,
    workspaceMode,
    setWorkspaceMode,
    ledgerTab,
    setLedgerTab,
    setLedgerRegistry,
    v3Tab,
    setV3Tab,
  } = useAppContext();

  const pathname = usePathname();

  // State for projects and subprojects
  const [projects, setProjects] = useState<Project[]>([]);
  const [subprojects, setSubprojects] = useState<Record<string, SubProject[]>>({});
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingSubprojects, setLoadingSubprojects] = useState<Record<string, boolean>>({});

  // Track which menu items are open - STARTS EMPTY (CLOSED)
  const [openKeys, setOpenKeys] = useState<string[]>([]);

  // State for selected items
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedSubproject, setSelectedSubproject] = useState<SubProject | null>(null);
  const [selectedMenuKey, setSelectedMenuKey] = useState<string>("1");
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    setMounted(true);
    const auth = localStorage.getItem("auth") || "{}";
    setAuthData(JSON.parse(auth));

    if (!localStorage.getItem("currentStep")) {
      localStorage.setItem("currentStep", "0");
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    if (pathname?.startsWith("/ledger")) {
      setWorkspaceMode("ledger");
      const params = new URLSearchParams(window.location.search);
      const tabFromUrl = params.get("tab");
      if (isLedgerTab(tabFromUrl)) {
        const navTab = ledgerNavTab(tabFromUrl);
        setLedgerTab(navTab);
        setSelectedMenuKey(navTab);
      } else {
        setSelectedMenuKey(ledgerTab || "overview");
      }
      setLedgerRegistry(LEDGER_ACTIVE_REGISTRY);
    } else if (pathname?.startsWith("/v3")) {
      setWorkspaceMode("v3");
      if (pathname.includes("/ghg-entries/")) {
        setV3Tab("ghg-entries");
        setSelectedMenuKey("ghg-entries");
      } else if (pathname.includes("/ghg-statements/")) {
        setV3Tab("ghg-statements");
        setSelectedMenuKey("ghg-statements");
      } else {
        const params = new URLSearchParams(window.location.search);
        const tabFromUrl = params.get("tab");
        if (isV3Tab(tabFromUrl)) {
          setV3Tab(tabFromUrl);
          setSelectedMenuKey(tabFromUrl);
        } else {
          setSelectedMenuKey(v3Tab || "project-emissions");
        }
      }
    } else if (pathname?.startsWith("/process")) {
      setWorkspaceMode("dmrv");
    }
  }, [pathname, mounted, ledgerTab, setLedgerTab, setLedgerRegistry, setV3Tab, setWorkspaceMode, v3Tab]);

  const buildV3Url = (tab: string) => {
    const params = new URLSearchParams();
    params.set("tab", tab);
    params.set("registry", V3_ACTIVE_REGISTRY);
    const project = localStorage.getItem("isometricProjectId");
    if (project) params.set("project", project);
    return `/v3?${params.toString()}`;
  };

  const handleWorkspaceModeChange = (mode: "dmrv" | "ledger" | "v3") => {
    setWorkspaceMode(mode);
    if (mode === "ledger") {
      const tab = ledgerTab || "overview";
      setSelectedMenuKey(tab);
      router.push(`/ledger?tab=${tab}&registry=${LEDGER_ACTIVE_REGISTRY}`);
    } else if (mode === "v3") {
      const tab = v3Tab || "project-emissions";
      setSelectedMenuKey(tab);
      router.push(buildV3Url(tab));
    } else {
      router.push("/process");
    }
  };

  const cycleWorkspaceMode = () => {
    if (workspaceMode === "dmrv") handleWorkspaceModeChange("v3");
    else if (workspaceMode === "v3") handleWorkspaceModeChange("ledger");
    else handleWorkspaceModeChange("dmrv");
  };

  const tenantId = mounted ? getTenantId() : "";

  // 🎯 Fetch projects WITHOUT auto-opening menu - keeps menu CLOSED on page load
  const fetchProjects = async () => {
    if (!mounted) return;

    if (!tenantId || tenantId === "null") {
      setProjects([]);
      return;
    }

    try {
      setLoadingProjects(true);
      // Get registry filter from localStorage
      const selectedRegistry = localStorage.getItem("selectedRegistry") || localStorage.getItem("verifiedRegistry");
      const res = await GetProjects(String(tenantId), selectedRegistry || undefined);
      const projectList: Project[] = res.projects || [];
      setProjects(projectList);

      const selectedProjectId = localStorage.getItem("selectedProjectId");
      const selectedSubprojectId = localStorage.getItem("selectedSubprojectId");

      if (selectedProjectId && projectList.length > 0) {
        const project = projectList.find(
          (p: Project) => String(p.project_id) === String(selectedProjectId)
        );

        if (project) {
          setSelectedProject(project);
          setSelectedMenuKey(`project-${project.project_id}`);
          await fetchSubprojects(String(project.project_id));

          if (selectedSubprojectId) {
            const subprojectRes = await GetSubProjects(
              tenantId,
              String(project.project_id)
            );
            const subprojectList: SubProject[] = subprojectRes.subprojects || [];
            const subproject = subprojectList.find(
              (s: SubProject) =>
                String(s.subproject_id) === String(selectedSubprojectId)
            );
            if (subproject) {
              setSelectedSubproject(subproject);
              setSelectedMenuKey(`subproject-${subproject.subproject_id}`);
            }
          }
        }
      }
    } catch (error) {
      console.error("Error fetching projects:", error);
    } finally {
      setLoadingProjects(false);
    }
  };

  // Fetch subprojects for a specific project
  const fetchSubprojects = async (projectId: string) => {
    if (!mounted) return;

    if (!tenantId || tenantId === "null") {
      return;
    }

    try {
      setLoadingSubprojects((prev) => ({ ...prev, [projectId]: true }));
      const res = await GetSubProjects(String(tenantId), projectId);
      const subprojectList: SubProject[] = res.subprojects || [];
      setSubprojects((prev) => ({ ...prev, [projectId]: subprojectList }));
    } catch (error) {
      console.error("Error fetching subprojects:", error);
      setSubprojects((prev) => ({ ...prev, [projectId]: [] }));
    } finally {
      setLoadingSubprojects((prev) => ({ ...prev, [projectId]: false }));
    }
  };

  // Handle project selection
  const handleSelectProject = async (project: Project) => {
    if (!mounted) return;

    setSelectedProject(project);
    setSelectedSubproject(null);
    setSelectedMenuKey(`project-${project.project_id}`);

    localStorage.setItem("projectname", project.name);
    localStorage.setItem("projectId", String(project.project_id));
    localStorage.setItem("selectedProjectId", String(project.project_id));
    localStorage.setItem("projectStartDate", String(project.start_date || ""));
    localStorage.setItem("projectEndDate", String(project.end_date || ""));
    localStorage.removeItem("selectedSubprojectId");
    localStorage.removeItem("subprojectname");
    localStorage.removeItem("subProjectId");
    localStorage.setItem("currentStep", "0");

    const projectId = String(project.project_id);
    const projectKey = `project-${projectId}`;

    if (!openKeys.includes(projectKey)) {
      setOpenKeys((prev) => [...prev, projectKey]);
    }

    if (!subprojects[projectId]) {
      await fetchSubprojects(projectId);
    }
  };

  // Handle subproject selection
  const handleSelectSubproject = (subproject: SubProject) => {
    if (!mounted) return;

    setSelectedSubproject(subproject);
    setSelectedMenuKey(`subproject-${subproject.subproject_id}`);

    localStorage.setItem("subprojectname", subproject.name);
    localStorage.setItem("subProjectId", String(subproject.subproject_id));
    localStorage.setItem("selectedSubprojectId", String(subproject.subproject_id));
    localStorage.setItem("currentStep", "0");
  };

  // Initial fetch on mount
  useEffect(() => {
    if (mounted) {
      fetchProjects();
    }
  }, [mounted]);

  // 🎯 Listen for project/subproject updates from ProjectForm
  useEffect(() => {
    const handleProjectUpdate = () => {
      fetchProjects();
    };

    window.addEventListener("projectUpdated", handleProjectUpdate);
    window.addEventListener("subprojectUpdated", handleProjectUpdate);

    return () => {
      window.removeEventListener("projectUpdated", handleProjectUpdate);
      window.removeEventListener("subprojectUpdated", handleProjectUpdate);
    };
  }, [mounted, tenantId]);

  // Menu navigation
  const handleMenuClick = ({ key }: { key: string }) => {
    if (workspaceMode === "ledger") {
      if (isLedgerNavTab(key)) {
        setSelectedMenuKey(key);
        setLedgerTab(key);
        router.push(`/ledger?tab=${key}&registry=${LEDGER_ACTIVE_REGISTRY}`);
      }
      return;
    }

    if (workspaceMode === "v3") {
      if (isV3Tab(key)) {
        setSelectedMenuKey(key);
        setV3Tab(key);
        router.push(buildV3Url(key));
      }
      return;
    }

    if (key.startsWith("project-")) {
      const projectId = key.replace("project-", "");
      const project = projects.find((p) => String(p.project_id) === projectId);
      if (project) {
        handleSelectProject(project);
      }
      return;
    }

    if (key.startsWith("subproject-")) {
      const subprojectId = key.replace("subproject-", "");
      for (const [projectId, projectSubprojects] of Object.entries(subprojects)) {
        const subproject = projectSubprojects.find(
          (s) => String(s.subproject_id) === subprojectId
        );
        if (subproject) {
          handleSelectSubproject(subproject);
          return;
        }
      }
      return;
    }

    setSelectedMenuKey(key);

    const isIso = typeof window !== 'undefined' && localStorage.getItem('selectedRegistry')?.toLowerCase() === 'isometric';

    const keyToStepMap: Record<string, number> = isIso ? {
      "1": 0,
      "3": 0,
      "4.5": 2,
      "9": 3,
      "4": 4,
      "5": 5,
      "docmgmt": 6,
      "verification": 7,
      "8": 8,
    } : {
      "1": 0,
      "3": 1,
      "4": 2,
      "4.5": 3,
      "9": 4,
      "5": 5,
      "6": 6,
      "7": 7,
      "docmgmt": 8,
      "8": 9,
    };

    switch (key) {
      case "1":
        router.push("/process");
        setCurrent(0);
        break;

      default:
        if (keyToStepMap[key] !== undefined) {
          const nextStep = keyToStepMap[key];
          if (nextStep <= current + 1) {
            setCurrent(nextStep);
            router.push("/process");
          } else {
            messageApi.error({
              content: "Please complete the previous process before moving to the next step.",
            });
          }
        }
        break;
    }
  };

  // 🎯 Handle menu open/close
  const handleOpenChange = (keys: string[]) => {
    setOpenKeys(keys);

    const newlyOpenedKey = keys.find((key) => !openKeys.includes(key));
    if (newlyOpenedKey && newlyOpenedKey.startsWith("project-")) {
      const projectId = newlyOpenedKey.replace("project-", "");
      if (!subprojects[projectId] && !loadingSubprojects[projectId]) {
        fetchSubprojects(projectId);
      }
    }
  };

  useEffect(() => {
    if (width < 1200) {
      setCollapsed(false);
    }
  }, [width]);

  useEffect(() => {
    handleCollapse(collapsed);
  }, [collapsed, handleCollapse]);

  // 🎯 Generate NESTED menu items: Projects with Subprojects
  const generateProjectMenuItems = (): MenuProps["items"] => {
    if (loadingProjects) {
      return [
        {
          key: "loading-projects",
          icon: <LoadingOutlined />,
          label: "Loading projects...",
          disabled: true,
        },
      ];
    }

    if (projects.length === 0) {
      return [
        {
          key: "no-projects",
          label: "No projects found",
          disabled: true,
        },
      ];
    }

    return projects.map((project) => {
      const projectId = String(project.project_id);
      const projectSubprojects = subprojects[projectId] || [];
      const isLoading = loadingSubprojects[projectId] || false;

      let subprojectMenuItems: MenuProps["items"] = [];

      if (isLoading) {
        subprojectMenuItems = [
          {
            key: `loading-subprojects-${projectId}`,
            icon: <LoadingOutlined style={{ fontSize: "12px" }} />,
            label: "Loading...",
            disabled: true,
          },
        ];
      } else if (projectSubprojects.length === 0) {
        subprojectMenuItems = [
          {
            key: `no-subprojects-${projectId}`,
            label: "No subprojects",
            disabled: true,
            style: { fontSize: "12px", color: "#999" },
          },
        ];
      } else {
        subprojectMenuItems = projectSubprojects.map((subproject) => ({
          key: `subproject-${subproject.subproject_id}`,
          icon: <BranchesOutlined style={{ fontSize: "14px" }} />,
          label: subproject.name,
        }));
      }

      return {
        key: `project-${project.project_id}`,
        icon: <ProjectOutlined style={{ fontSize: "16px" }} />,
        label: project.name,
        children: subprojectMenuItems,
      };
    });
  };

  const isIsoSidebar = typeof window !== 'undefined' && localStorage.getItem('selectedRegistry')?.toLowerCase() === 'isometric';

  const isoMenuItems: MenuProps["items"] = [
    { key: "1", icon: <ClusterOutlined />, label: "Process" },
    { key: "3", icon: <SafetyCertificateOutlined />, label: "Registry Selection" },
    { key: "project-management", icon: <ProjectOutlined />, label: "Project Setup", children: generateProjectMenuItems() },
    { key: "4.5", icon: <ExperimentOutlined />, label: "Carbon Accounting" },
    { key: "9", icon: <CheckCircleOutlined />, label: "Project Emissions" },
    { key: "4", icon: <DatabaseOutlined />, label: "Data Ingestion" },
    { key: "5", icon: <FileSearchOutlined />, label: "Data Quality Review" },
    { key: "docmgmt", icon: <FileProtectOutlined />, label: "Document Management" },
    { key: "verification", icon: <CheckSquareOutlined />, label: "Verification" },
    { key: "8", icon: <BranchesOutlined />, label: "Registry Hub" },
  ];

  const defaultMenuItems: MenuProps["items"] = [
    { key: "1", icon: <ClusterOutlined />, label: "Process" },
    { key: "3", icon: <SafetyCertificateOutlined />, label: "Registry Selection" },
    { key: "project-management", icon: <ProjectOutlined />, label: "Project Management", children: generateProjectMenuItems() },
    { key: "4", icon: <DatabaseOutlined />, label: "Data Mapping" },
    { key: "4.5", icon: <ExperimentOutlined />, label: "LCA Calculation" },
    { key: "9", icon: <CheckCircleOutlined />, label: "Project Emissions" },
    { key: "5", icon: <FileSearchOutlined />, label: "Data Validation" },
    { key: "6", icon: <LineChartOutlined />, label: "Data Monitoring" },
    { key: "7", icon: <FileTextOutlined />, label: "Report Generation" },
    { key: "docmgmt", icon: <FileProtectOutlined />, label: "Document Management" },
    { key: "8", icon: <BranchesOutlined />, label: "Data Flow" },
  ];

  const ledgerMenuItems: MenuProps["items"] = [
    { key: "overview", icon: <AppstoreOutlined />, label: "Credit Overview" },
    { key: "batches", icon: <DatabaseOutlined />, label: "Credit Batches" },
    { key: "deliver", icon: <SendOutlined />, label: "Deliver Credits" },
    { key: "transfer", icon: <SwapOutlined />, label: "Transfer Credits" },
    { key: "retire", icon: <StopOutlined />, label: "Retire Credits" },
    { key: "activity", icon: <HistoryOutlined />, label: "Activity" },
    { key: "buy", icon: <ShoppingCartOutlined />, label: "Buy Credits" },
  ];

  const v3MenuItems: MenuProps["items"] = [
    { key: "project-emissions", icon: <ThunderboltOutlined />, label: "Project Emissions" },
    { key: "ghg-entries", icon: <DatabaseOutlined />, label: "GHG Entry Data" },
    { key: "ghg-statements", icon: <FileTextOutlined />, label: "GHG Statements" },
    { key: "lca", icon: <ExperimentOutlined />, label: "LCA" },
    { key: "submissions", icon: <SendOutlined />, label: "Submissions" },
  ];

  const dmrvItems: MenuProps["items"] = isIsoSidebar ? isoMenuItems : defaultMenuItems;
  const items: MenuProps["items"] =
    workspaceMode === "ledger"
      ? ledgerMenuItems
      : workspaceMode === "v3"
        ? v3MenuItems
        : dmrvItems;

  if (!mounted) {
    return null;
  }

  return (
    <div className={clsx("siderContainer", hideNav ? "hideNav" : "showNav")}>
      {contextHolder}
      <Sider
        collapsible
        collapsed={collapsed}
        collapsedWidth="64"
        width="260"
        trigger={null}
        className={clsx("custom-sider", collapsed ? "collapsed" : "")}
      >
        {/* Logo */}
          <div className="sidebar-logo">
            <div className="logo-main">Minrv</div>
            {!collapsed && (
              <div className="logo-tagline">CRAFTED • ENGINEERED • DESIGNED by Digitalisation Team 4401</div>
            )}
          </div>

        <div className="sidebar-mode-switch">
          {collapsed ? (
            <Tooltip
              title={
                workspaceMode === "dmrv"
                  ? "Switch to Certify (V3)"
                  : workspaceMode === "v3"
                    ? "Switch to Ledger"
                    : "Switch to DMRV"
              }
              placement="right"
            >
              <button
                type="button"
                className="sidebar-mode-icon-btn"
                onClick={cycleWorkspaceMode}
                aria-label="Toggle workspace"
              >
                <SwapOutlined />
              </button>
            </Tooltip>
          ) : (
            <Segmented
              className="sidebar-mode-segmented"
              value={workspaceMode}
              onChange={(value) =>
                handleWorkspaceModeChange(value as "dmrv" | "ledger" | "v3")
              }
              options={[
                { label: "DMRV", value: "dmrv" },
                { label: "Certify", value: "v3" },
                { label: "Ledger", value: "ledger" },
              ]}
              block
            />
          )}
        </div>

        {/* 🎯 Menu with nested structure */}
        <Menu
          mode="inline"
          selectedKeys={[selectedMenuKey]}
          openKeys={openKeys}
          onOpenChange={handleOpenChange}
          items={items}
          onClick={handleMenuClick}
          className="custom-menu"
          inlineIndent={24}
        />

        {/* Profile Section - ✅ REFINED & NEAT */}
        <div className="sidebar-profile">
          <div className="profile-info">
            <div className="avatar-wrapper">
              <Avatar
                size={collapsed ? 36 : 40}
                className="profile-avatar"
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.05)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                }}
              >
                {getInitials(authData.name)}
              </Avatar>
              <div className="status-dot" />
            </div>
            {!collapsed && (
              <div className="profile-details">
                <span className="profile-name">{authData.name || "User"}</span>
                <span className="profile-role">
                  {workspaceMode === "ledger"
                    ? "Ledger Management"
                    : workspaceMode === "v3"
                      ? "Certify (V3)"
                      : "DMRV Platform"}
                </span>
              </div>
            )}
          </div>

          {!collapsed && (
            <HiOutlineLogout
              className="logout-button"
              onClick={() => {
                localStorage.clear();
                router.push("/login");
              }}
            />
          )}
        </div>

        {/* Custom Collapse Button */}
        <div
          className="custom-collapse-btn"
          onClick={() => setCollapsed(!collapsed)}
        >
          <MdKeyboardArrowRight
            style={{
              transform: collapsed ? "rotate(0deg)" : "rotate(180deg)",
              transition: "transform 0.3s ease",
              fontSize: "18px",
              color: "#334155",
            }}
          />
        </div>

        {/* Mobile Close Button */}
        <div className={clsx("closeBtn")} onClick={() => setHideNav(true)}>
          <IoMdClose style={{ fontSize: "20px" }} />
        </div>
      </Sider>
    </div>
  );
}