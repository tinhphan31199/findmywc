"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import AuthProvider, { useAuth } from "@/components/AuthProvider";
import BrandMark from "@/components/BrandMark";
import ErrorState from "@/components/ErrorState";
import Skeleton from "@/components/Skeleton";

function AuthLoading({ label }: { label: string }) {
  return (
    <div
      className="flex min-h-screen items-center justify-center px-5"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-xs text-center">
        <div className="mb-5 flex justify-center">
          <BrandMark />
        </div>
        <p className="text-sm font-medium text-ink-soft">{label}</p>
        <div className="mt-4 space-y-2">
          <Skeleton className="mx-auto h-2 w-40" />
          <Skeleton className="mx-auto h-2 w-28" />
        </div>
      </div>
    </div>
  );
}

function AuthGate({ children }: { children: ReactNode }) {
  const { admin, isLoading, error, refresh } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !admin && !error) {
      router.replace("/login");
    }
  }, [admin, error, isLoading, router]);

  if (isLoading) {
    return <AuthLoading label="Đang xác thực phiên làm việc…" />;
  }

  if (!admin) {
    if (error) {
      return (
        <div className="flex min-h-screen items-center justify-center px-5">
          <div className="w-full max-w-md space-y-4">
            <div className="flex justify-center">
              <BrandMark />
            </div>
            <ErrorState
              title="Không thể kiểm tra phiên đăng nhập"
              message={error}
              onRetry={() => {
                void refresh();
              }}
            />
            <div className="text-center">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => router.replace("/login")}
              >
                Đến trang đăng nhập
              </button>
            </div>
          </div>
        </div>
      );
    }
    return <AuthLoading label="Đang chuyển đến trang đăng nhập…" />;
  }

  return <AppShell>{children}</AppShell>;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AuthGate>{children}</AuthGate>
    </AuthProvider>
  );
}
