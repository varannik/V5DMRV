"use client";

import { usePathname, useRouter } from "next/navigation";
import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";

interface Tokens {
  AccessToken: string;
  IdToken: string;
  RefreshToken: string;
  TokenType: string;
  ExpiresIn: number;
}

interface AuthContextProps {
  isAuthenticated: boolean;
  userId: string | null;
  tenantId: string | null;
  roles: string[];
  tokens: Tokens | null;
  login: (data: AuthResponse) => void;
  logout: () => void;
  authChecked: boolean;
}

interface AuthProviderProps {
  children: React.ReactNode;
}

interface AuthResponse {
  userId: string;
  tenantId: string;
  roles: string[];
  tokens: Tokens;
  name: string;
  email: string;
}

export enum AuthRoles {
  Analyst = "Analyst",
  ProjectManager = "ProjectManager",
  SuperAdmin = "SuperAdmin",
  TenantAdmin = "TenantAdmin",
  Viewer = "Viewer",
}

const REFRESH_TOKEN_MAX_AGE_MS = 5 * 24 * 60 * 60 * 1000;

const AuthContext = createContext<AuthContextProps | undefined>(undefined);

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [roles, setRoles] = useState<string[]>([]);
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  const router = useRouter();
  const pathname = usePathname();
  const refreshLogoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const logout = useCallback(() => {
    if (refreshLogoutTimerRef.current) {
      clearTimeout(refreshLogoutTimerRef.current);
      refreshLogoutTimerRef.current = null;
    }
    localStorage.removeItem("auth");
    localStorage.removeItem("jwttoken");
    setTokens(null);
    setRoles([]);
    setUserId(null);
    setTenantId(null);
    setIsAuthenticated(false);
    setName(null);
    setEmail(null);
    router.push("/login");
  }, [router]);

  const scheduleRefreshTokenExpiry = useCallback(
    (loginTime: number) => {
      if (refreshLogoutTimerRef.current) {
        clearTimeout(refreshLogoutTimerRef.current);
      }
      const remaining = loginTime + REFRESH_TOKEN_MAX_AGE_MS - Date.now();
      if (remaining <= 0) {
        logout();
        return;
      }
      refreshLogoutTimerRef.current = setTimeout(() => {
        console.log("Refresh token expired. Logging out...");
        logout();
      }, remaining);
    },
    [logout],
  );

  const hydrateSession = useCallback(
    (parsed: any) => {
      const loginTime = parsed.loginTime;
      const now = Date.now();

      if (!loginTime || now - loginTime > REFRESH_TOKEN_MAX_AGE_MS) {
        console.log("Refresh token expired");
        logout();
        return false;
      }

      if (!parsed.tenantId || !parsed.roles?.length) {
        logout();
        return false;
      }

      setTokens(parsed.tokens);
      setRoles(parsed.roles);
      setUserId(parsed.userId);
      setTenantId(parsed.tenantId);
      setIsAuthenticated(true);
      setName(parsed.name || null);
      setEmail(parsed.email || null);
      scheduleRefreshTokenExpiry(loginTime);
      return true;
    },
    [logout, scheduleRefreshTokenExpiry],
  );

  useEffect(() => {
    const onSessionExpired = () => {
      console.log("Session expired — refresh failed");
      logout();
    };
    window.addEventListener("auth:session-expired", onSessionExpired);
    return () => window.removeEventListener("auth:session-expired", onSessionExpired);
  }, [logout]);

  useEffect(() => {
    const authData = localStorage.getItem("auth");
    const publicRoutes = ["/login", "/register", "/"];

    if (!authData) {
      setAuthChecked(true);
      if (!publicRoutes.includes(pathname)) {
        router.push("/login");
      }
      return;
    }

    let parsed: any;
    try {
      parsed = JSON.parse(authData);
    } catch {
      logout();
      return;
    }

    const ok = hydrateSession(parsed);
    if (!ok) return;

    if (["/login", "/register"].includes(pathname)) {
      router.push("/projects");
    }

    setAuthChecked(true);
  }, [pathname, router, logout, hydrateSession]);

  const login = (data: AuthResponse) => {
    const now = Date.now();

    const authData = {
      tokens: data.tokens,
      roles: data.roles,
      userId: data.userId,
      tenantId: data.tenantId,
      loginTime: now,
      name: data.name,
      email: data.email,
    };

    localStorage.setItem("auth", JSON.stringify(authData));
    localStorage.setItem("jwttoken", JSON.stringify(authData.tokens.AccessToken));

    setTokens(data.tokens);
    setRoles(data.roles);
    setUserId(data.userId);
    setTenantId(data.tenantId);
    setIsAuthenticated(true);
    setAuthChecked(true);
    setName(data.name);
    setEmail(data.email);

    scheduleRefreshTokenExpiry(now);
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        userId,
        tenantId,
        roles,
        tokens,
        login,
        logout,
        authChecked,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextProps => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
};
