import Image from "next/image";
import { EditorialSection, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { SponsorOrganization } from "@/content/schema";

export function AboutHostSection({ sponsor }: { sponsor: SponsorOrganization }) {
  return (
    <EditorialSection id="about" surface="surface">
      <EditorialReveal>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="lg:col-span-5">
            <div className="border border-hairline-strong border-t-2 border-t-accent bg-canvas p-10 lg:p-14">
              <Image
                src={sponsor.logoPath}
                alt={sponsor.logoAlt}
                width={300}
                height={95}
                loading="eager"
                className="mx-auto h-auto w-full max-w-[240px] object-contain"
              />
            </div>
          </div>

          <div className="lg:col-span-7">
            <SectionEyebrow label={sponsor.eyebrow} />
            <h2 className="type-h2 mt-5 text-ink">{sponsor.leadStatement}</h2>
            <p className="mt-6 max-w-[65ch] text-base leading-[1.7] text-ink-secondary">
              {sponsor.description}
            </p>
            <div className="mt-6">
              <a
                href={sponsor.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${sponsor.ctaLabel} (opens in new tab)`}
                className="group/cta inline-flex min-h-[36px] items-center type-eyebrow text-accent transition-colors hover:text-plum focus-visible:text-plum"
              >
                <span className="relative inline-flex items-center gap-1.5 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 group-hover/cta:after:scale-x-100 group-focus-visible/cta:after:scale-x-100 motion-reduce:after:transition-none">
                  {sponsor.ctaLabel} →
                </span>
              </a>
            </div>
          </div>
        </div>
      </EditorialReveal>
    </EditorialSection>
  );
}
