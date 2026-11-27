"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { AdminViewerSession } from "@/lib/auth/admin-page";
import {
  ADMIN_ROLE_LABELS,
  readApiErrorMessage,
} from "@/lib/registration/admin-client";

export interface AdminShellProps {
  viewer: AdminViewerSession;
  activeNav: "overview" | "registrations";
  children: ReactNode;
}

export function AdminShell({ viewer, activeNav, children }: AdminShellProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function handleLogout() {
    if (signingOut) return;
    setSigningOut(true);
    setLogoutError(null);

    try {
      const response = await fetch("/api/admin/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) {
        const message = await readApiErrorMessage(
          response,
          "Unable to complete sign out. Please try again.",
        );
        setLogoutError(message);
        setSigningOut(false);
        return;
      }

      router.replace("/admin/login");
      router.refresh();
    } catch {
      setLogoutError("Network error while signing out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="type-eyebrow text-ink-secondary">
                Capital Governance Forum
              </p>
              <p className="mt-0.5 text-sm font-medium tracking-[-0.01em] text-ink">
                Admissions Console
              </p>
            </div>

            <nav aria-label="Admin navigation" className="flex items-center gap-1 sm:gap-2">
              <Link
                href="/admin"
                aria-current={activeNav === "overview" ? "page" : undefined}
                className={`border px-3 py-1.5 text-xs font-medium tracking-[0.08em] uppercase transition-colors ${
                  activeNav === "overview"
                    ? "border-plum bg-plum text-white"
                    : "border-transparent text-ink-secondary hover:border-hairline hover:text-ink"
                }`}
              >
                Overview
              </Link>
              <Link
                href="/admin/registrations"
                aria-current={activeNav === "registrations" ? "page" : undefined}
                className={`border px-3 py-1.5 text-xs font-medium tracking-[0.08em] uppercase transition-colors ${
                  activeNav === "registrations"
                    ? "border-plum bg-plum text-white"
                    : "border-transparent text-ink-secondary hover:border-hairline hover:text-ink"
                }`}
              >
                Registrations
              </Link>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="text-right">
              <p className="text-xs font-medium text-ink">{viewer.fullName}</p>
              <p className="text-[11px] tracking-[0.06em] uppercase text-ink-secondary">
                {ADMIN_ROLE_LABELS[viewer.role]}
              </p>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="cursor-pointer border border-control-border bg-surface px-3.5 py-2 text-xs font-medium tracking-[0.08em] uppercase text-ink transition-colors hover:border-ink hover:bg-lavender disabled:cursor-not-allowed disabled:opacity-60"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>

        {logoutError && (
          <div
            role="alert"
            className="border-t border-error/30 bg-error/5 px-5 py-2 text-xs text-error sm:px-8 lg:px-12"
          >
            {logoutError}
          </div>
        )}
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1320px] px-5 py-8 sm:px-8 lg:px-12 lg:py-10"
      >
        {children}
      </main>
    </div>
  );
}
