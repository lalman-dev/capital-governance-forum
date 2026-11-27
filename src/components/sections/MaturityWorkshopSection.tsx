import Image from "next/image";
import { EditorialSection, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { EventMetadata, WorkshopMetric } from "@/content/schema";

export function MaturityWorkshopSection({
  event,
  metrics,
}: {
  event: EventMetadata;
  metrics: WorkshopMetric[];
}) {
  return (
    <EditorialSection id="workshop" surface="plum">
      <EditorialReveal>
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <SectionEyebrow label={event.workshopEyebrow} tone="plum" />
            <h2 className="type-h2 mt-5 max-w-2xl text-white">{event.workshopHeading}</h2>
            <p className="mt-6 max-w-[60ch] text-base leading-[1.7] text-lavender/85 lg:text-lg">
              {event.workshopDescription}
            </p>

            <dl className="mt-12 grid grid-cols-1 divide-y divide-lavender/20 border-t border-b border-lavender/20 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {metrics.map((metric, idx) => (
                <div
                  key={metric.id}
                  className={`flex flex-col py-6 ${
                    idx === 0
                      ? "sm:pr-6"
                      : idx === metrics.length - 1
                        ? "sm:pl-6"
                        : "sm:px-6"
                  }`}
                >
                  <dt className="order-2 mt-3 text-sm leading-snug text-lavender/80">
                    {metric.label}
                  </dt>
                  <dd className="tabular-nums order-1 text-5xl leading-none font-light tracking-[-0.03em] text-white">
                    {metric.value}
                    {metric.unit && (
                      <span className="ml-0.5 text-3xl text-lavender">{metric.unit}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="lg:col-span-5">
            <figure>
              <div className="relative aspect-[4/3] w-full overflow-hidden">
                <Image
                  src={event.workshopImagePath}
                  alt="Illustrative executive roundtable format"
                  fill
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-plum/40 via-transparent to-plum/10"
                />
              </div>
              <figcaption className="mt-3 text-xs tracking-wide text-lavender/75">
                Illustrative executive roundtable format
              </figcaption>
            </figure>
          </div>
        </div>
      </EditorialReveal>
    </EditorialSection>
  );
}
