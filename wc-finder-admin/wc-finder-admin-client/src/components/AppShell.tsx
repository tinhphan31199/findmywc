"use client";

import { useCallback, useEffect, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";
import AccountDialog from "./AccountDialog";
import BrandMark from "./BrandMark";
import {
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconClose,
  IconBag,
  IconDashboard,
  IconFlag,
  IconLogout,
  IconMap,
  IconMapPin,
  IconMenu,
  IconParking,
  IconScroll,
  IconShield,
  IconStar,
  IconSwap,
  IconUsers,
  type IconProps,
} from "./icons";
import { roleLabel } from "@/lib/format";
import type { Permission } from "@/lib/permissions";

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<IconProps>;
  permissions: readonly Permission[];
}

interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Điều hành",
    items: [
      {
        href: "/dashboard",
        label: "Tổng quan",
        icon: IconDashboard,
        permissions: ["dashboard.read"],
      },
      {
        href: "/toilets",
        label: "WC Finder",
        icon: IconMapPin,
        permissions: ["toilets.read"],
      },
      {
        href: "/parkings",
        label: "Bãi đỗ xe",
        icon: IconParking,
        permissions: ["parkings.read"],
      },
      {
        href: "/affiliate",
        label: "Góc tiện ích",
        icon: IconBag,
        permissions: ["affiliate.read"],
      },
      {
        href: "/reports",
        label: "Báo cáo",
        icon: IconFlag,
        permissions: ["reports.read"],
      },
      {
        href: "/reviews",
        label: "Đánh giá",
        icon: IconStar,
        permissions: ["reviews.read"],
      },
      {
        href: "/users",
        label: "Người dùng",
        icon: IconUsers,
        permissions: ["users.read"],
      },
      {
        href: "/sessions",
        label: "Phiên đăng nhập",
        icon: IconClock,
        permissions: ["sessions.manage"],
      },
    ],
  },
  {
    label: "Dữ liệu nền",
    items: [
      {
        href: "/provinces",
        label: "Tỉnh / phường xã",
        icon: IconMap,
        permissions: ["provinces.read"],
      },
      {
        href: "/import-export",
        label: "Dữ liệu & tìm kiếm",
        icon: IconSwap,
        permissions: ["import.run", "export.run"],
      },
    ],
  },
  {
    label: "Quản trị",
    items: [
      {
        href: "/admins",
        label: "Quản trị viên",
        icon: IconShield,
        permissions: ["admins.manage"],
      },
      {
        href: "/audit",
        label: "Nhật ký",
        icon: IconScroll,
        permissions: ["audit.read"],
      },
    ],
  },
];

function isActiveRoute(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function resolvePageLabel(pathname: string): string {
  if (pathname === "/toilets/new") {
    return "Thêm WC mới";
  }
  if (/^\/toilets\/[^/]+$/.test(pathname)) {
    return "Chi tiết WC";
  }
  if (/^\/users\/[^/]+$/.test(pathname)) {
    return "Hồ sơ người dùng";
  }
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (isActiveRoute(pathname, item.href)) {
        return item.label;
      }
    }
  }
  return "Bảng điều hành";
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/dashboard";
  const { admin, logout, can } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const closeAccount = useCallback(() => setAccountOpen(false), []);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  if (!admin) {
    return null;
  }

  async function handleLogout() {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  const visibleGroups = NAV_GROUPS.map((group) => ({
    label: group.label,
    items: group.items.filter((item) =>
      item.permissions.some((permission) => can(permission)),
    ),
  })).filter((group) => group.items.length > 0);

  const adminInitial = (
    admin.name.trim().charAt(0) ||
    admin.email.trim().charAt(0) ||
    "A"
  ).toUpperCase();
  const currentPageLabel = resolvePageLabel(pathname);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only z-[100] rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Bỏ qua điều hướng
      </a>

      <div className="min-h-screen lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
        {mobileOpen ? (
          <button
            type="button"
            tabIndex={-1}
            className="fixed inset-0 z-40 bg-brand-950/55 backdrop-blur-[2px] lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng điều hướng"
          />
        ) : null}

        <aside
          id="admin-sidebar"
          aria-label="Điều hướng quản trị"
          className={`ops-rail fixed inset-y-0 left-0 z-50 flex w-[17rem] max-w-[85vw] flex-col text-teal-100 transition-transform duration-200 ease-out lg:inset-y-auto lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:max-w-none lg:translate-x-0 ${
            mobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4">
            <BrandMark onDark compact />
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-teal-100 transition-colors hover:bg-white/10 lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-label="Đóng điều hướng"
            >
              <IconClose className="h-4 w-4" />
            </button>
          </div>

          <div className="mx-5 mb-3 flex items-center gap-2 border-y border-white/10 py-2 font-mono text-[0.6rem] tracking-[0.18em] text-teal-100/45 uppercase">
            <span>OPS / 01</span>
            <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
            <span>Nội bộ</span>
          </div>

          <nav
            className="flex-1 overflow-y-auto px-3 pb-4"
            aria-label="Menu chính"
          >
            {visibleGroups.map((group) => (
              <div key={group.label} className="mb-4 last:mb-0">
                <p className="px-3 pb-1.5 font-mono text-[0.6rem] font-semibold tracking-[0.2em] text-teal-100/40 uppercase">
                  {group.label}
                </p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = isActiveRoute(pathname, item.href);
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[0.84rem] font-medium transition-colors ${
                            active
                              ? "bg-white/[0.11] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                              : "text-teal-100/70 hover:bg-white/[0.06] hover:text-white"
                          }`}
                        >
                          <span
                            className={`absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-amber transition-opacity ${
                              active ? "opacity-100" : "opacity-0"
                            }`}
                            aria-hidden="true"
                          />
                          <Icon
                            className={`h-[1.05rem] w-[1.05rem] shrink-0 ${
                              active ? "text-amber" : "text-teal-100/55"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="mt-auto border-t border-white/10 p-4">
            <div className="rounded-xl border border-white/10 bg-black/15 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[0.6rem] font-semibold tracking-[0.18em] text-teal-100/45 uppercase">
                  Ops rail
                </span>
                <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-medium text-teal-100/75">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                    aria-hidden="true"
                  />
                  Đã xác thực
                </span>
              </div>
              <div className="mt-2.5 flex items-center gap-2.5 border-t border-white/10 pt-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 font-display text-xs font-semibold text-white"
                  aria-hidden="true"
                >
                  {adminInitial}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {admin.name}
                  </p>
                  <p className="truncate font-mono text-[0.58rem] tracking-[0.12em] text-teal-100/50 uppercase">
                    {roleLabel(admin.role)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <div className="flex min-h-screen min-w-0 flex-col">
          <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur-md">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  className="icon-btn shrink-0 lg:hidden"
                  onClick={() => setMobileOpen(true)}
                  aria-label="Mở điều hướng"
                  aria-controls="admin-sidebar"
                  aria-expanded={mobileOpen}
                >
                  <IconMenu />
                </button>
                <div className="flex min-w-0 items-center gap-2">
                  <span className="hidden font-mono text-[0.64rem] font-semibold tracking-[0.16em] text-muted uppercase sm:inline">
                    Flushy Ops
                  </span>
                  <IconChevronRight className="hidden h-3 w-3 shrink-0 text-line-strong sm:block" />
                  <span className="truncate font-display text-base font-semibold text-ink sm:text-[0.98rem]">
                    {currentPageLabel}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-xl border border-transparent px-1.5 py-1.5 text-left transition-colors hover:border-line hover:bg-surface sm:px-2"
                  onClick={() => setAccountOpen(true)}
                  aria-haspopup="dialog"
                  aria-expanded={accountOpen}
                  aria-label={`Tài khoản của ${admin.name}`}
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800"
                    aria-hidden="true"
                  >
                    {adminInitial}
                  </span>
                  <span className="hidden min-w-0 sm:block">
                    <span className="block max-w-[11rem] truncate text-xs font-semibold text-ink">
                      {admin.name}
                    </span>
                    <span className="block text-[0.66rem] font-medium text-muted">
                      {roleLabel(admin.role)}
                    </span>
                  </span>
                  <IconChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted sm:block" />
                </button>

                <button
                  type="button"
                  className="btn btn-ghost btn-sm shrink-0"
                  onClick={() => void handleLogout()}
                  disabled={loggingOut}
                  aria-label="Đăng xuất khỏi hệ thống"
                >
                  {loggingOut ? (
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                      aria-hidden="true"
                    />
                  ) : (
                    <IconLogout />
                  )}
                  <span className="hidden md:inline">Đăng xuất</span>
                </button>
              </div>
            </div>
          </header>

          <main
            id="main-content"
            className="mx-auto w-full max-w-[94rem] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
          >
            {children}
          </main>
        </div>
      </div>

      <AccountDialog open={accountOpen} onClose={closeAccount} />
    </>
  );
}
