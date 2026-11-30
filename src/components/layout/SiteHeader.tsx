"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EditorialContainer } from "@/components/ui/EditorialLayout";

const ANCHOR_NAV = [
  { href: "/#forum", label: "The Forum" },
  { href: "/#agenda", label: "Agenda" },
  { href: "/#speakers", label: "Speakers" },
  { href: "/#about", label: "About IFS Copperleaf" },
  { href: "/decision-brief", label: "Decision Brief" },
] as const;

export function SiteHeader({
  logoPath,
  logoAlt,
  ctaLabel,
}: {
  logoPath: string;
  logoAlt: string;
  ctaLabel: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const firstMobileLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    firstMobileLinkRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        toggleBtnRef.current?.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/15 backdrop-blur-2xl supports-[backdrop-filter]:bg-canvas/20">
      <EditorialContainer className="flex h-18 items-center justify-between gap-6">
        <Link
          href="/"
          aria-label="Capital Governance Forum UAE — IFS Copperleaf"
          className="flex shrink-0 items-center gap-3 py-1"
        >
          <Image
            src={logoPath}
            alt={logoAlt}
            width={150}
            height={48}
            priority
            className="h-8 w-auto object-contain sm:h-9"
          />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-8 lg:flex">
          {ANCHOR_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="editorial-link py-1 text-sm text-ink-secondary transition-colors hover:text-ink"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href="/#register"
            className="hidden min-h-[40px] items-center justify-center border border-control-border bg-transparent px-4 py-2 text-xs font-medium tracking-[0.09em] uppercase text-ink transition-colors hover:border-plum hover:bg-plum hover:text-white sm:inline-flex"
          >
            {ctaLabel} →
          </Link>

          <button
            ref={toggleBtnRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation-drawer"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center border border-control-border bg-surface px-3.5 text-xs font-medium tracking-[0.1em] uppercase text-ink lg:hidden"
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>
      </EditorialContainer>

      {menuOpen && (
        <div
          id="mobile-navigation-drawer"
          role="region"
          aria-label="Mobile Navigation"
          className="border-t border-hairline bg-canvas lg:hidden"
        >
          <EditorialContainer className="py-6">
            <nav aria-label="Mobile Primary" className="flex flex-col divide-y divide-hairline">
              {ANCHOR_NAV.map((item, idx) => (
                <Link
                  key={item.href}
                  ref={idx === 0 ? firstMobileLinkRef : undefined}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[48px] items-center justify-between py-3 text-base text-ink transition-colors hover:text-accent"
                >
                  <span>{item.label}</span>
                  <span aria-hidden="true" className="text-xs text-ink-secondary">
                    →
                  </span>
                </Link>
              ))}
            </nav>

            <div className="mt-5 border-t border-hairline-strong pt-5">
              <Link
                href="/#register"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[48px] w-full items-center justify-center bg-accent px-6 py-3 text-xs font-medium tracking-[0.1em] uppercase text-white transition-colors hover:bg-plum"
              >
                {ctaLabel} →
              </Link>
            </div>
          </EditorialContainer>
        </div>
      )}
    </header>
  );
}
