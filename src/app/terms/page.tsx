import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { EditorialContainer, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { getForumContent } from "@/content";

export const metadata: Metadata = {
  title: "Terms of Attendance",
  description: "Invitation and participation terms for Capital Governance Forum UAE.",
};

export default function TermsPage() {
  const { event, sponsor } = getForumContent();

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <SiteHeader
        logoPath={sponsor.logoPath}
        logoAlt={sponsor.logoAlt}
        ctaLabel={event.primaryCtaLabel}
      />

      <main id="main-content" className="flex-1 py-16 lg:py-24">
        <EditorialContainer className="max-w-3xl">
          <Link
            href="/"
            className="editorial-link type-eyebrow text-accent transition-colors hover:text-plum"
          >
            ← Return to Forum Overview
          </Link>

          <div className="mt-8">
            <SectionEyebrow label={event.formatDisplay} />
            <h1 className="type-h2 mt-4 text-ink">Terms of Attendance</h1>
          </div>

          <div className="mt-10 space-y-6 border-t border-hairline-strong pt-8 text-base leading-[1.7] text-ink-secondary">
            <p>
              <strong className="font-medium text-ink">Event:</strong> {event.footerSummaryLine} (
              {event.timeDisplay}).
            </p>
            <p>
              Submission of an invitation request does not guarantee admission. Each request enters
              committee review and remains subject to confirmation by the event team.
            </p>
            <p>{event.copyrightText}</p>
          </div>
        </EditorialContainer>
      </main>

      <SiteFooter event={event} sponsor={sponsor} />
    </div>
  );
}
