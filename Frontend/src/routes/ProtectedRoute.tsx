"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

interface Props {
  children: React.ReactNode;
  allowedRoles: string[] | string;
}

const ProtectedRoute: React.FC<Props> = ({ children, allowedRoles }) => {
  const { isAuthenticated, roles } = useAuth();
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !roles) {
      router.push("/login");
      return;
    }

    const allowed = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
    console.log(roles, allowed);
    const hasAccess = roles.some((role) => allowed.includes(role));

    if (!hasAccess) {
      router.push("/unauthorized");
      return;
    }

    setAuthorized(true);
  }, [isAuthenticated, roles, allowedRoles, router]);

  // Don't render anything until we know the user is authorized
  if (!authorized) return null;

  return <>{children}</>;
};

export default ProtectedRoute;
