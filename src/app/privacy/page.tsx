import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { EditorialContainer, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { getForumContent } from "@/content";

export const metadata: Metadata = {
  title: "Privacy & Data Notice",
  description: "Data processing and privacy notice for Capital Governance Forum UAE.",
};

export default function PrivacyPage() {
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
            <SectionEyebrow label={`Policy Version ${event.privacyPolicyVersion}`} />
            <h1 className="type-h2 mt-4 text-ink">Privacy &amp; Personal Data Notice</h1>
          </div>

          <div className="mt-10 space-y-6 border-t border-hairline-strong pt-8 text-base leading-[1.7] text-ink-secondary">
            <p>
              <strong className="font-medium text-ink">Event Attribution:</strong>{" "}
              {event.hostedByLabel} {sponsor.name} · {event.initiativeByLabel}{" "}
              {event.initiativeOrgName}.
            </p>
            <p>
              Delegate application data is collected exclusively to evaluate invitation requests,
              coordinate attendance logistics in {event.locationDisplay}, and communicate regarding
              the event as consented: &ldquo;{event.registrationConsentText}&rdquo;
            </p>
            <p>
              Client network addresses are pseudonymized via keyed HMAC digests for rate limiting
              and abuse protection, and administrative access is restricted to authorized
              secretariat personnel.
            </p>
          </div>
        </EditorialContainer>
      </main>

      <SiteFooter event={event} sponsor={sponsor} />
    </div>
  );
}
