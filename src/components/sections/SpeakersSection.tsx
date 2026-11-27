import Image from "next/image";
import { EditorialSection, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { AgendaSession, EventMetadata, SpeakerProfile } from "@/content/schema";

const PORTRAIT_POSITION: Record<string, string> = {
  "andy-sutherland": "object-center",
  "dylan-behrmann": "object-[50%_15%]",
  "brad-hocking": "object-[50%_18%]",
};

export function SpeakersSection({
  event,
  speakers,
  agenda,
}: {
  event: EventMetadata;
  speakers: SpeakerProfile[];
  agenda: AgendaSession[];
}) {
  return (
    <EditorialSection id="speakers" surface="canvas">
      <EditorialReveal>
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-hairline-strong pb-6 lg:mb-12 lg:flex-row lg:items-end lg:pb-8">
          <div>
            <SectionEyebrow label={event.speakersEyebrow} />
            <h2 className="type-h2 mt-5 text-ink">{event.speakersHeading}</h2>
          </div>
          <p className="text-sm text-ink-secondary">
            Executive leadership facilitating plenaries, roundtables, and the maturity assessment.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-10">
          {speakers.map((speaker) => {
            const attributedSessions = agenda.filter((s) => s.speakerId === speaker.id);
            const objectPos = PORTRAIT_POSITION[speaker.id] ?? "object-top";

            return (
              <article
                key={speaker.id}
                className="relative flex flex-col justify-between border border-hairline bg-surface before:pointer-events-none before:absolute before:-inset-y-px before:-left-px before:z-20 before:w-[3px] before:origin-top before:bg-accent before:[transform:scaleY(0)] before:transition-transform before:duration-[360ms] before:ease-[cubic-bezier(0.22,1,0.36,1)] hover:before:[transform:scaleY(1)] has-[:focus-visible]:before:[transform:scaleY(1)] motion-reduce:before:transition-none"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-hairline bg-canvas sm:aspect-[5/4]">
                    <Image
                      src={speaker.portraitPath}
                      alt={speaker.portraitAlt}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className={`object-cover ${objectPos} saturate-[0.9] contrast-[1.02]`}
                    />
                  </div>

                  <div className="p-5 sm:p-6">
                    <p className="type-eyebrow text-accent">{speaker.forumRole}</p>
                    <h3 className="mt-2 text-2xl font-normal tracking-[-0.015em] text-ink">
                      {speaker.name}
                    </h3>
                    <p className="mt-1 text-sm text-ink-secondary">{speaker.jobTitle}</p>
                    <p className="mt-0.5 text-sm font-medium text-ink">{speaker.company}</p>

                    {attributedSessions.length > 0 && (
                      <div className="mt-4 border-t border-hairline pt-3.5 sm:mt-5 sm:pt-4">
                        <p className="text-[11px] font-medium tracking-[0.12em] uppercase text-ink-secondary">
                          Programme Sessions
                        </p>
                        <ul className="mt-1.5 space-y-1.5 sm:mt-2 sm:space-y-2">
                          {attributedSessions.map((session) => (
                            <li key={session.id} className="text-xs leading-relaxed text-ink">
                              <span className="tabular-nums font-medium text-accent">
                                {session.timeRange}
                              </span>{" "}
                              · {session.title}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t border-hairline">
                  <a
                    href={speaker.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${speaker.name} on LinkedIn (opens in new tab)`}
                    className="group/link flex min-h-[44px] w-full items-center px-5 py-2 text-xs font-medium tracking-[0.1em] uppercase text-ink transition-colors hover:text-accent sm:px-6"
                  >
                    <span className="relative inline-flex items-center gap-1.5 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 group-hover/link:after:scale-x-100 group-focus-visible/link:after:scale-x-100 motion-reduce:after:transition-none">
                      LinkedIn Profile ↗
                    </span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </EditorialReveal>
    </EditorialSection>
  );
}
