"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  ApiError,
  UNAUTHORIZED_EVENT,
  adminFetch,
  errorMessage,
} from "@/lib/client";
import { hasPermission } from "@/lib/permissions";
import type { Permission } from "@/lib/permissions";
import type { AdminProfile } from "@/lib/types";

interface AuthContextValue {
  admin: AdminProfile | null;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<AdminProfile>;
  logout: () => Promise<void>;
  refresh: () => Promise<AdminProfile | null>;
  applyAdmin: (profile: AdminProfile) => void;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchCurrentAdmin(): Promise<AdminProfile> {
  return adminFetch<AdminProfile>("/api/admin/auth/me");
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth phải được dùng bên trong AuthProvider");
  }
  return context;
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;

    async function initialise() {
      try {
        const profile = await fetchCurrentAdmin();
        if (!active) {
          return;
        }
        setAdmin(profile);
        setError(null);
      } catch (cause) {
        if (!active) {
          return;
        }
        if (cause instanceof ApiError && cause.status === 401) {
          setAdmin(null);
          setError(null);
        } else {
          setAdmin(null);
          setError(errorMessage(cause, "Không thể kiểm tra phiên đăng nhập."));
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void initialise();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleUnauthorized() {
      setAdmin(null);
      setError(null);
      setIsLoading(false);
      queryClient.clear();
      router.replace("/login");
    }

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [queryClient, router]);

  const refresh = useCallback(async (): Promise<AdminProfile | null> => {
    setIsLoading(true);
    try {
      const profile = await fetchCurrentAdmin();
      setAdmin(profile);
      setError(null);
      return profile;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setAdmin(null);
        setError(null);
        return null;
      }
      setAdmin(null);
      setError(errorMessage(cause, "Không thể kiểm tra phiên đăng nhập."));
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<AdminProfile> => {
      const profile = await adminFetch<AdminProfile>("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      queryClient.clear();
      setAdmin(profile);
      setError(null);
      return profile;
    },
    [queryClient],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await adminFetch<void>("/api/auth/logout", { method: "POST" });
    } catch {
      // The local session is cleared below even when the upstream revoke fails.
    } finally {
      setAdmin(null);
      setError(null);
      setIsLoading(false);
      queryClient.clear();
      router.replace("/login");
    }
  }, [queryClient, router]);

  const applyAdmin = useCallback((profile: AdminProfile) => {
    setAdmin(profile);
    setError(null);
  }, []);

  const can = useCallback(
    (permission: Permission) => hasPermission(admin?.role, permission),
    [admin],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      admin,
      isLoading,
      error,
      login,
      logout,
      refresh,
      applyAdmin,
      can,
    }),
    [admin, isLoading, error, login, logout, refresh, applyAdmin, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
