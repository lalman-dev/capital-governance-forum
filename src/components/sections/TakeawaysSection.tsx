import { EditorialSection, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { EventMetadata, KeyTakeaway } from "@/content/schema";

export function TakeawaysSection({
  event,
  takeaways,
}: {
  event: EventMetadata;
  takeaways: KeyTakeaway[];
}) {
  return (
    <EditorialSection id="takeaways" surface="canvas">
      <EditorialReveal>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-4">
            <SectionEyebrow label={event.takeawaysEyebrow} />
            <h2 className="type-h2 mt-5 text-ink">{event.takeawaysHeading}</h2>
          </div>

          <div className="lg:col-span-8">
            <ol className="grid grid-cols-1 border-t border-l border-hairline-strong sm:grid-cols-2">
              {takeaways.map((item) => (
                <li
                  key={item.id}
                  tabIndex={0}
                  className="group flex flex-col justify-between gap-10 border-r border-b border-hairline-strong bg-surface p-8 text-ink transition-colors duration-200 hover:bg-plum hover:text-white focus-visible:bg-plum focus-visible:text-white focus-visible:outline-offset-[-2px] motion-reduce:transition-none"
                >
                  <p className="text-base leading-[1.65] text-ink transition-colors duration-200 group-hover:text-white group-focus-visible:text-white motion-reduce:transition-none">
                    {item.text}
                  </p>
                  <span className="tabular-nums type-eyebrow text-accent transition-colors duration-200 group-hover:text-lavender group-focus-visible:text-lavender motion-reduce:transition-none">
                    {item.indexLabel}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </EditorialReveal>
    </EditorialSection>
  );
}
