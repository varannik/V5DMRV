"use client";

import React, { useEffect } from "react";
import "@ant-design/v5-patch-for-react-19";
import "antd/dist/reset.css";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { App as AntdApp, ConfigProvider } from "antd";
import { usePathname } from "next/navigation";
import { useScreenSize } from "./hook/useScreenSize";
import { AppContextProvider, useAppContext } from "../context/AppContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import ProtectedRoute from "@/routes/ProtectedRoute";
import LoadingComponent from "./loading";
import FloatingChatButton from "./components/FloatingChatButton";
import dynamic from "next/dynamic";
import { NetworkBackground } from "./components/NetworkBackground";
import ChunkLoadRecovery from "./components/ChunkLoadRecovery";

const AppShell = dynamic(() => import("./shell/AppShell"), {
  ssr: false,
});

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AppContextProvider>
        <ConfigProvider
          theme={{
            token: {
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              colorPrimary: "#f97316",
            },
          }}
        >
          <AntdRegistry>
            <AntdApp>
              <ChunkLoadRecovery />
              <LayoutWrapper>{children}</LayoutWrapper>
            </AntdApp>
          </AntdRegistry>
        </ConfigProvider>
      </AppContextProvider>
    </AuthProvider>
  );
}

function LayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { width } = useScreenSize();
  const { setHideNav } = useAppContext();
  const { roles, authChecked } = useAuth();

  const authRoutes: string[] = ["/login", "/register", "/"];
  const isAuthPage: boolean = authRoutes.includes(pathname);
  const landingRoutes: string[] = ["/landingpage", "/subscription"];
  const isLandingPage: boolean = landingRoutes.includes(pathname);
  const isPublicPortfolio: boolean = pathname?.startsWith("/portfolio/") ?? false;

  useEffect(() => {
    // Only auto-hide on small screens. Do not force-open on desktop — that
    // fights an intentional close and left users unable to restore the nav.
    if (width < 1200) {
      setHideNav(true);
    }
  }, [width, setHideNav]);

  if (!authChecked) {
    return <LoadingComponent />;
  }

  return isLandingPage ? (
    <div style={{ height: "100vh", overflow: "hidden", position: "relative" }}>
      {children}
    </div>
  ) : isAuthPage ? (
    <div>{children}</div>
  ) : isPublicPortfolio ? (
    <div style={{ minHeight: "100vh", background: "#0f172a" }}>{children}</div>
  ) : (
    <ProtectedRoute allowedRoles={roles}>
      <NetworkBackground />
      <div className="bg-blobs">
        <div className="blob blob-1"></div>
        <div className="blob blob-2"></div>
        <div className="blob blob-3"></div>
      </div>
      <div className="vignette"></div>
      <AppShell>{children}</AppShell>
      <FloatingChatButton />
    </ProtectedRoute>
  );
}
