import { AgendaTimeline } from "@/components/sections/AgendaTimeline";
import { EditorialSection, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { AgendaSession, EventMetadata } from "@/content/schema";

export function AgendaSection({
  event,
  sessions,
}: {
  event: EventMetadata;
  sessions: AgendaSession[];
}) {
  return (
    <EditorialSection id="agenda" surface="surface">
      <EditorialReveal>
        <div className="mb-10 grid grid-cols-1 gap-6 border-b border-hairline-strong pb-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <SectionEyebrow label={`${event.agendaEyebrow} · Provisional programme`} />
            <h2 className="type-h2 mt-5 text-ink">{event.agendaDateHeading}</h2>
          </div>

          <div className="lg:col-span-5 lg:text-right">
            <p className="tabular-nums text-xs font-medium tracking-[0.12em] uppercase text-ink">
              Core Forum · {event.timeDisplay}
            </p>
            <p className="mt-1.5 text-sm text-ink-secondary">{event.agendaDraftNotice}</p>
          </div>
        </div>

        <AgendaTimeline sessions={sessions} />
      </EditorialReveal>
    </EditorialSection>
  );
}
