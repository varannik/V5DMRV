"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Avatar, Dropdown, Select, Tooltip, message } from "antd";
import type { MenuProps } from "antd";
import { LogoutOutlined } from "@ant-design/icons";
import { HiMenuAlt1 } from "react-icons/hi";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useAppContext } from "@/context/AppContext";
import { useRegistry } from "./registry/RegistryContext";
import type { RegistryId } from "./registry/types";
import { isRegistryId } from "./registry/types";
import { getRegistryManifest } from "./registry/manifests";
import { registryProjectPath } from "./types";
import styles from "./shell.module.css";

function getInitials(name: string) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return parts[0][0]?.toUpperCase() || "U";
}

/** Top-level workspace tab from the current path (drops entry/statement detail IDs). */
function workspaceSurfaceFromPath(
  pathname: string | null,
  registryId: RegistryId,
): string {
  const match = pathname?.match(/^\/r\/[^/]+\/p\/[^/]+\/([^/?#]+)/);
  const legacy = pathname?.match(/^\/p\/[^/]+\/([^/?#]+)/);
  const surface = match?.[1] || legacy?.[1] || "overview";
  const nav = getRegistryManifest(registryId).nav;
  return nav.some((item) => item.key === surface || item.href === surface)
    ? surface
    : "overview";
}

export default function TopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const { tenantId, logout } = useAuth();
  const { hideNav, setHideNav, collapsed, setCollapsed, isSandbox } = useAppContext();
  const {
    registry,
    setRegistry,
    manifests,
    projects,
    projectsLoading,
    projectsError,
    connection,
    refreshProjects,
    setSelectedProjectId,
  } = useRegistry();
  const [authMeta, setAuthMeta] = useState({ name: "", email: "" });
  const [messageApi, contextHolder] = message.useMessage();

  const puroConnectionLabel =
    connection.kind === "integrated"
      ? "Integrated"
      : connection.kind === "loading"
        ? "Checking…"
        : connection.kind === "disabled"
          ? "Disabled"
          : connection.kind === "not_connected" || connection.kind === "error"
            ? "Not connected"
            : null;

  const pathProjectId = useMemo(() => {
    const match = pathname?.match(/^\/r\/[^/]+\/p\/([^/]+)/);
    if (match) return decodeURIComponent(match[1]);
    const legacy = pathname?.match(/^\/p\/([^/]+)/);
    return legacy ? decodeURIComponent(legacy[1]) : null;
  }, [pathname]);

  const pathRegistry = useMemo(() => {
    const match = pathname?.match(/^\/r\/([^/]+)\//);
    return match && isRegistryId(match[1]) ? match[1] : null;
  }, [pathname]);

  useEffect(() => {
    if (pathRegistry && pathRegistry !== registry && manifests.find((m) => m.id === pathRegistry)?.enabled) {
      setRegistry(pathRegistry);
    }
  }, [pathRegistry, registry, setRegistry, manifests]);

  useEffect(() => {
    if (pathProjectId) setSelectedProjectId(pathProjectId);
  }, [pathProjectId, setSelectedProjectId]);

  useEffect(() => {
    try {
      const auth = JSON.parse(localStorage.getItem("auth") || "{}");
      setAuthMeta({ name: auth.name || "", email: auth.email || "" });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (projectsError) {
      messageApi.warning(projectsError);
    }
  }, [projectsError, messageApi]);

  const orgLabel = tenantId ? `Org ${String(tenantId).slice(0, 8)}` : "Organization";

  const userMenuItems: MenuProps["items"] = [
    {
      key: "logout",
      icon: <LogoutOutlined />,
      label: "Log out",
      danger: true,
      onClick: () => logout(),
    },
  ];

  const registryOptions = manifests.map((m) => ({
    value: m.id,
    label: m.comingSoon ? `${m.label} (soon)` : m.label,
    disabled: !m.enabled,
  }));

  return (
    <header className={styles.topBar}>
      {contextHolder}
      {(hideNav || collapsed) && (
        <button
          type="button"
          className={styles.menuToggle}
          aria-label="Open navigation"
          onClick={() => {
            setHideNav(false);
            setCollapsed(false);
          }}
        >
          <HiMenuAlt1 />
        </button>
      )}

      <div className={styles.topBarLead}>
        <button
          type="button"
          className={styles.brandMark}
          onClick={() => router.push("/projects")}
        >
          MinRV
        </button>

        <span className={styles.orgLabel} title={tenantId || undefined}>
          {orgLabel}
        </span>

        <span className={styles.sep} aria-hidden>
          ›
        </span>

        <Select
          className={styles.registrySelect}
          value={registry}
          options={registryOptions}
          onChange={(id: RegistryId) => {
            setRegistry(id);
            void refreshProjects();
            router.push("/projects");
          }}
          size="middle"
          popupMatchSelectWidth={false}
          getPopupContainer={() => document.body}
          aria-label="Registry"
        />

        {registry === "puro" && puroConnectionLabel && (
          <Tooltip
            title={
              "message" in connection
                ? connection.message
                : "Checking Puro connection…"
            }
          >
            <button
              type="button"
              className={
                connection.kind === "integrated"
                  ? styles.registryStatusOk
                  : styles.registryStatusWarn
              }
              onClick={() => router.push("/settings/registries")}
              aria-label={`Puro status: ${puroConnectionLabel}`}
            >
              {puroConnectionLabel}
            </button>
          </Tooltip>
        )}

        <span className={styles.sep} aria-hidden>
          ›
        </span>

        <div className={styles.projectSelectWrap}>
          <Select
            className={styles.projectSelect}
            classNames={{ popup: { root: styles.projectSelectDropdown } }}
            placeholder={
              projectsLoading
                ? `Loading ${registry} projects…`
                : `Select ${registry} project`
            }
            value={pathProjectId || undefined}
            options={projects.map((p) => ({
              value: p.id,
              label: p.name,
            }))}
            onChange={(id) => {
              setSelectedProjectId(id);
              // Stay on the same workspace tab when switching projects;
              // registry switches (above) still send users to /projects.
              const surface = workspaceSurfaceFromPath(pathname, registry);
              router.push(registryProjectPath(registry, id, surface));
            }}
            onDropdownVisibleChange={(open) => {
              if (open) void refreshProjects();
            }}
            showSearch
            optionFilterProp="label"
            allowClear={false}
            loading={projectsLoading}
            size="middle"
            popupMatchSelectWidth={false}
            getPopupContainer={() => document.body}
            notFoundContent={
              projectsLoading
                ? "Loading…"
                : "No projects from this registry — check Settings → Registries"
            }
          />
        </div>

        {isSandbox && (
          <Tooltip title="Sandbox environment — not live credits">
            <span className={styles.sandboxFlag}>Sandbox</span>
          </Tooltip>
        )}
      </div>

      <div className={styles.topBarSpacer} />

      <Dropdown
        menu={{ items: userMenuItems }}
        trigger={["click"]}
        placement="bottomRight"
        getPopupContainer={() => document.body}
      >
        <button type="button" className={styles.userMenuTrigger} aria-label="Account menu">
          <div className={styles.userMeta}>
            <span className={styles.userName}>{authMeta.name || "User"}</span>
            <span className={styles.userEmail}>{authMeta.email}</span>
          </div>
          <Avatar size={32} style={{ background: "#f97316", fontWeight: 700 }}>
            {getInitials(authMeta.name)}
          </Avatar>
        </button>
      </Dropdown>
    </header>
  );
}
