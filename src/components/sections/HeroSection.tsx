import { RoundtableDiagram } from "@/components/sections/RoundtableDiagram";
import { EditorialButtonLink } from "@/components/ui/EditorialButton";
import { EditorialContainer, SectionEyebrow } from "@/components/ui/EditorialLayout";
import type { EventMetadata } from "@/content/schema";

export function HeroSection({ event }: { event: EventMetadata }) {
  const eventFacts = [
    { label: "Date", value: event.dateDisplay, tabular: true, emphasize: true },
    { label: "Time", value: event.timeDisplay, tabular: true, emphasize: false },
    { label: "Location", value: event.locationDisplay, tabular: false, emphasize: false },
    { label: "Format", value: event.formatDisplay, tabular: false, emphasize: false },
  ];

  return (
    <section id="top" className="border-b border-hairline-strong bg-canvas">
      <EditorialContainer className="pt-10 pb-12 sm:pt-14 sm:pb-16 lg:pt-24 lg:pb-20">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:items-center md:gap-6 lg:gap-10">
          <div className="editorial-hero-settle md:col-span-8 lg:col-span-7">
            <SectionEyebrow label={event.heroEyebrow} />

            <h1 className="type-display mt-6 max-w-[16ch] text-ink lg:max-w-[15ch]">
              {event.heroTitlePrimary}{" "}
              <span className="text-accent">{event.heroTitleRegion}</span>
            </h1>

            <p className="mt-6 max-w-[54ch] text-lg leading-[1.6] text-ink-secondary sm:text-[1.1875rem] lg:mt-7 lg:text-[1.25rem]">
              {event.heroTagline}
            </p>

            <div className="mt-9 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-4 lg:mt-10">
              <EditorialButtonLink
                href="#register"
                variant="primary"
                className="w-full sm:w-auto"
              >
                {event.primaryCtaLabel} →
              </EditorialButtonLink>

              <EditorialButtonLink
                href="#agenda"
                variant="secondary"
                className="w-full sm:w-auto"
              >
                {event.secondaryCtaLabel} →
              </EditorialButtonLink>
            </div>

            <a
              href="/decision-brief"
              className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-accent transition-colors hover:text-ink"
            >
              Explore capital allocation decisions
              <span aria-hidden="true">↗</span>
            </a>
          </div>

          <div className="hidden md:col-span-4 md:flex md:justify-end lg:col-span-5">
            <RoundtableDiagram className="h-auto w-full max-w-[230px] lg:max-w-[400px] xl:max-w-[430px]" />
          </div>
        </div>
      </EditorialContainer>

      <div className="border-t border-hairline-strong bg-surface">
        <EditorialContainer>
          <dl
            aria-label="Event details"
            className="grid grid-cols-2 lg:grid-cols-4"
          >
            {eventFacts.map((fact, idx) => {
              const cellBorders = [
                idx < 2 ? "border-b border-hairline lg:border-b-0" : "",
                idx % 2 === 0 ? "border-r border-hairline" : "",
                idx < 3 ? "lg:border-r lg:border-hairline" : "",
                idx === 0
                  ? "pr-4 sm:pr-6 lg:pr-8"
                  : idx === 3
                    ? "pl-4 sm:pl-6 lg:pl-8"
                    : idx % 2 === 0
                      ? "pr-4 sm:pr-6 lg:px-8"
                      : "pl-4 sm:pl-6 lg:px-8",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <div key={fact.label} className={`py-5 sm:py-6 lg:py-7 ${cellBorders}`}>
                  <dt className="type-eyebrow text-ink-secondary">{fact.label}</dt>
                  <dd
                    className={`mt-2 text-sm leading-snug text-ink sm:text-[15px] ${fact.tabular ? "tabular-nums" : ""
                      } ${fact.emphasize ? "font-medium" : "font-normal"}`}
                  >
                    {fact.value}
                  </dd>
                </div>
              );
            })}
          </dl>
        </EditorialContainer>
      </div>
    </section>
  );
}
