"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import BrandMark from "@/components/BrandMark";
import {
  IconAlert,
  IconArrowRight,
  IconEye,
  IconEyeOff,
  IconLock,
  IconShield,
} from "@/components/icons";
import { adminFetch, errorMessage } from "@/lib/client";
import type { AdminProfile } from "@/lib/types";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;

    async function checkExistingSession() {
      try {
        const response = await fetch("/api/admin/auth/me", {
          credentials: "same-origin",
          cache: "no-store",
          headers: { accept: "application/json" },
        });
        if (!active) {
          return;
        }
        if (response.ok) {
          router.replace("/dashboard");
          return;
        }
        setChecking(false);
      } catch {
        if (active) {
          setChecking(false);
        }
      }
    }

    void checkExistingSession();
    return () => {
      active = false;
    };
  }, [router]);

  function validate(): boolean {
    const next: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      next.email = "Vui lòng nhập email.";
    } else if (trimmedEmail.length > 254 || !EMAIL_PATTERN.test(trimmedEmail)) {
      next.email = "Email không đúng định dạng.";
    }
    if (!password) {
      next.password = "Vui lòng nhập mật khẩu.";
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || checking) {
      return;
    }
    setFormError(null);
    if (!validate()) {
      return;
    }

    setSubmitting(true);
    try {
      await adminFetch<AdminProfile>("/api/auth/login", {
        method: "POST",
        body: { email: email.trim().toLowerCase(), password },
      });
      router.replace("/dashboard");
    } catch (cause) {
      setFormError(errorMessage(cause, "Không thể đăng nhập. Vui lòng thử lại."));
      setSubmitting(false);
    }
  }

  const blocked = submitting || checking;

  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)]">
      <section className="ops-rail relative hidden overflow-hidden px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between xl:px-16 xl:py-14">
        <svg
          className="pointer-events-none absolute -right-24 -bottom-28 h-[30rem] w-[30rem] text-teal-100 opacity-[0.1]"
          viewBox="0 0 400 400"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="200" cy="200" r="170" stroke="currentColor" strokeWidth="1" />
          <circle
            cx="200"
            cy="200"
            r="130"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="4 8"
          />
          <circle cx="200" cy="200" r="90" stroke="currentColor" strokeWidth="1" />
          <path
            d="M200 120c28 33 50 58 50 84a50 50 0 1 1-100 0c0-26 22-51 50-84Z"
            stroke="currentColor"
            strokeWidth="2"
          />
          <circle cx="200" cy="204" r="16" stroke="currentColor" strokeWidth="2" />
        </svg>

        <div className="relative z-10">
          <BrandMark onDark />
        </div>

        <div className="relative z-10 max-w-lg">
          <p className="font-mono text-[0.68rem] font-semibold tracking-[0.2em] text-amber uppercase">
            Bản điều hành vận hành
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.4rem,4vw,3.7rem)] leading-[1.06] font-semibold tracking-[-0.02em] text-white">
            Giữ từng điểm WC{" "}
            <span className="text-teal-100/90">đáng tin cậy.</span>
          </h1>
          <p className="mt-5 max-w-md text-[0.95rem] leading-relaxed text-teal-100/70">
            Kiểm duyệt địa điểm, xử lý báo cáo cộng đồng và giữ dữ liệu bản đồ luôn
            đúng nơi người dùng cần.
          </p>
          <div className="mt-8 border-l-2 border-amber/70 pl-4">
            <p className="font-display text-lg leading-relaxed text-teal-100/85 italic">
              “Mỗi điểm WC được xác minh là một lần người dùng không phải quay
              đầu.”
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-[0.72rem] text-teal-100/50">
          <span className="font-mono tracking-[0.16em] uppercase">
            WC Finder · Internal Ops
          </span>
          <span className="inline-flex items-center gap-1.5">
            <IconLock className="h-3.5 w-3.5" />
            Khu vực nội bộ
          </span>
        </div>
      </section>

      <section className="relative flex min-h-screen flex-col px-5 py-7 sm:px-10 lg:px-14 lg:py-10 xl:px-20">
        <div className="lg:hidden">
          <BrandMark />
        </div>

        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-[26.5rem]">
            <div className="panel p-6 sm:p-8">
              <div className="mb-6 flex items-center justify-between gap-3">
                <div>
                  <p className="page-kicker">Đăng nhập quản trị</p>
                  <h2 className="mt-2 font-display text-[1.75rem] leading-tight font-semibold text-ink">
                    Chào bạn trở lại
                  </h2>
                </div>
                <span
                  className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-muted text-brand-700 sm:inline-flex"
                  aria-hidden="true"
                >
                  <IconLock className="h-5 w-5" />
                </span>
              </div>
              <p className="mb-6 text-sm leading-relaxed text-muted">
                Đăng nhập bằng tài khoản quản trị để tiếp tục điều hành WC Finder.
              </p>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="label">
                    Email
                  </label>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="ten@wcfinder.vn"
                    className="input"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((current) => ({ ...current, email: undefined }));
                      }
                      if (formError) {
                        setFormError(null);
                      }
                    }}
                    disabled={submitting}
                    aria-invalid={fieldErrors.email ? true : undefined}
                    aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                    autoFocus
                  />
                  {fieldErrors.email ? (
                    <p id="login-email-error" className="field-error">
                      {fieldErrors.email}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="login-password" className="label">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Nhập mật khẩu"
                      className="input pr-11"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((current) => ({
                            ...current,
                            password: undefined,
                          }));
                        }
                        if (formError) {
                          setFormError(null);
                        }
                      }}
                      disabled={submitting}
                      aria-invalid={fieldErrors.password ? true : undefined}
                      aria-describedby={
                        fieldErrors.password ? "login-password-error" : undefined
                      }
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-[0.65rem] text-muted transition-colors hover:text-ink"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? (
                        <IconEyeOff className="h-4.5 w-4.5" />
                      ) : (
                        <IconEye className="h-4.5 w-4.5" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.password ? (
                    <p id="login-password-error" className="field-error">
                      {fieldErrors.password}
                    </p>
                  ) : null}
                </div>

                {formError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-coral/25 bg-coral-soft/50 px-3.5 py-3 text-sm leading-relaxed text-[#8f3524]"
                  >
                    <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  className="btn btn-primary btn-block min-h-11"
                  disabled={blocked}
                >
                  {blocked ? (
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                      aria-hidden="true"
                    />
                  ) : null}
                  {checking
                    ? "Đang kiểm tra phiên…"
                    : submitting
                      ? "Đang đăng nhập…"
                      : "Đăng nhập"}
                  {!blocked ? <IconArrowRight /> : null}
                </button>
              </form>

              <div className="mt-5 flex items-start gap-2 border-t border-line pt-4 text-xs leading-relaxed text-muted">
                <IconShield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                <span>
                  Phiên làm việc được bảo vệ trên máy chủ; trình duyệt không lưu
                  trữ token truy cập.
                </span>
              </div>
            </div>

            <p className="mt-5 text-center text-xs text-muted">
              Cần quyền truy cập? Liên hệ quản trị tối cao của WC Finder.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
