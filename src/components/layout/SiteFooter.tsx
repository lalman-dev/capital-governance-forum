import Image from "next/image";
import Link from "next/link";
import { EditorialContainer } from "@/components/ui/EditorialLayout";
import type { EventMetadata, SponsorOrganization } from "@/content/schema";

const FOOTER_NAV_LINKS = [
  { href: "/#forum", label: "The Forum" },
  { href: "/#agenda", label: "Agenda" },
  { href: "/#speakers", label: "Speakers" },
  { href: "/#about", label: "About IFS Copperleaf" },
  { href: "/privacy", label: "Privacy Notice" },
  { href: "/terms", label: "Terms" },
  { href: "/admin/login", label: "Admin Login" },
] as const;

export function SiteFooter({
  event,
  sponsor,
}: {
  event: EventMetadata;
  sponsor: SponsorOrganization;
}) {
  const summaryParts = event.footerSummaryLine.split(" · ");
  const hasThreeParts = summaryParts.length === 3;

  return (
    <footer className="border-t border-white/15 bg-ink text-white">
      <EditorialContainer className="py-10 sm:py-12 lg:py-16">
        <div className="flex flex-col justify-between gap-7 border-b border-white/15 pb-8 sm:flex-row sm:items-end sm:gap-10 sm:pb-10 lg:pb-12">
          <div>
            <p className="type-eyebrow text-white/65">{event.hostedByLabel}</p>
            <div className="mt-3 inline-flex bg-white px-3.5 py-2 sm:mt-4">
              <Image
                src={sponsor.logoPath}
                alt={sponsor.logoAlt}
                width={150}
                height={48}
                loading="eager"
                className="h-8 w-auto object-contain"
              />
            </div>
          </div>

          <div className="sm:text-right">
            <p className="type-eyebrow text-white/65">{event.initiativeByLabel}</p>
            <a
              href={event.initiativeOrgUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-[44px] items-center py-1 transition-opacity hover:opacity-80 sm:mt-4"
              aria-label={`${event.initiativeOrgName} (opens in new tab)`}
            >
              <Image
                src={event.initiativeLogoPath}
                alt={event.initiativeOrgName}
                width={114}
                height={40}
                loading="eager"
                className="h-9 w-auto object-contain"
              />
            </a>
          </div>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-4 text-xs text-white/65 sm:mt-8 sm:gap-5 lg:flex-row lg:items-center lg:gap-6">
          <p>
            {hasThreeParts ? (
              <>
                {summaryParts[0]} · {summaryParts[1]} ·{" "}
                <span className="whitespace-nowrap">{summaryParts[2]}</span>
              </>
            ) : (
              event.footerSummaryLine
            )}
          </p>

          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-0 sm:gap-x-6">
            {FOOTER_NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group/nav inline-flex min-h-[40px] items-center py-2 text-white/90 transition-colors hover:text-white focus-visible:text-white sm:min-h-[36px] sm:py-1.5"
              >
                <span className="relative after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 group-hover/nav:after:scale-x-100 group-focus-visible/nav:after:scale-x-100 motion-reduce:after:transition-none">
                  {item.label}
                </span>
              </Link>
            ))}
          </nav>

          <p>{event.copyrightText}</p>
        </div>
      </EditorialContainer>
    </footer>
  );
}
