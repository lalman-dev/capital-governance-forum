import { EditorialSection } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { EventMetadata } from "@/content/schema";

export function ChallengeAndValueSection({ event }: { event: EventMetadata }) {
  return (
    <EditorialSection surface="surface">
      <EditorialReveal>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <article className="flex flex-col justify-between border border-hairline bg-canvas p-8 lg:col-span-6 lg:p-12">
            <div>
              <p className="tabular-nums type-eyebrow text-accent">{event.challengeIndex}</p>
              <h2 className="type-h2 mt-4 text-ink">{event.challengeHeading}</h2>
              <div className="mt-6 space-y-5">
                {event.challengeParagraphs.map((paragraph, idx) => (
                  <p
                    key={idx}
                    className="max-w-[60ch] text-base leading-[1.7] text-ink-secondary"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>
          </article>

          <article className="flex flex-col justify-between bg-plum p-8 text-white lg:col-span-6 lg:p-12">
            <div>
              <p className="tabular-nums type-eyebrow text-lavender">{event.whyAttendIndex}</p>
              <h2 className="type-h2 mt-4 text-white">{event.whyAttendHeading}</h2>
              <div className="mt-6 space-y-5">
                {event.whyAttendParagraphs.map((paragraph, idx) => (
                  <p
                    key={idx}
                    className="max-w-[60ch] text-base leading-[1.7] text-lavender/85"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>

            <div className="mt-10 border-t border-lavender/20 pt-4">
              <a
                href="#register"
                className="group/cta inline-flex min-h-[36px] items-center type-eyebrow text-lavender transition-colors hover:text-white focus-visible:text-white"
              >
                <span className="relative inline-flex items-center gap-1.5 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 group-hover/cta:after:scale-x-100 group-focus-visible/cta:after:scale-x-100 motion-reduce:after:transition-none">
                  {event.whyAttendCtaLabel} →
                </span>
              </a>
            </div>
          </article>
        </div>
      </EditorialReveal>
    </EditorialSection>
  );
}
