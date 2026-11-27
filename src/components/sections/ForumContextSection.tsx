import Image from "next/image";
import { EditorialSection, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { EventMetadata, IndustrySector } from "@/content/schema";

const SECTOR_MEDIA: Record<string, { src: string; objectPosition: string }> = {
  energy: {
    src: "/images/sectors/energy.jpg",
    objectPosition: "object-[center_35%]",
  },
  water: {
    src: "/images/sectors/water.jpg",
    objectPosition: "object-[68%_45%]",
  },
  transport: {
    src: "/images/sectors/transport.jpg",
    objectPosition: "object-[55%_45%]",
  },
  ports: {
    src: "/images/sectors/ports.jpg",
    objectPosition: "object-center",
  },
  "oil-and-gas": {
    src: "/images/sectors/oil-and-gas.jpg",
    objectPosition: "object-[58%_40%]",
  },
};

export function ForumContextSection({
  event,
  sectors,
}: {
  event: EventMetadata;
  sectors: IndustrySector[];
}) {
  return (
    <EditorialSection id="forum" surface="canvas">
      <EditorialReveal>
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <SectionEyebrow label={event.aboutEyebrow} />
            <h2 className="type-h2 mt-5 text-ink">{event.aboutHeading}</h2>
          </div>

          <div className="space-y-6 lg:col-span-7">
            {event.aboutParagraphs.map((paragraph, idx) => (
              <p
                key={idx}
                className="max-w-[65ch] text-base leading-[1.7] text-ink-secondary lg:text-[1.0625rem]"
              >
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      </EditorialReveal>

      <EditorialReveal delayMs={60} className="mt-16 border-t border-hairline-strong pt-12">
        <div className="mb-6 flex flex-col justify-between gap-2 sm:flex-row sm:items-baseline">
          <p className="type-eyebrow text-ink-secondary">Asset-Intensive Industry Sectors</p>
          <p className="tabular-nums text-xs text-ink-secondary">01 — 05</p>
        </div>

        <ol className="grid grid-cols-1 border-t border-l border-hairline-strong sm:grid-cols-2 lg:grid-cols-5">
          {sectors.map((sector, idx) => {
            const media = SECTOR_MEDIA[sector.id];
            const isLastOddTablet = idx === sectors.length - 1;

            return (
              <li
                key={sector.id}
                className={`group relative min-h-[180px] overflow-hidden border-r border-b border-hairline-strong bg-plum sm:min-h-[240px] lg:min-h-[340px] ${
                  isLastOddTablet ? "sm:col-span-2 lg:col-span-1" : ""
                }`}
              >
                {media && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                  >
                    <Image
                      src={media.src}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 150vw, (max-width: 1024px) 80vw, 55vw"
                      className={`scale-100 object-cover ${media.objectPosition} saturate-[0.72] contrast-[1.06] transition-transform duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-plum/75 via-plum/30 to-plum/90 transition-opacity duration-500 group-hover:opacity-95 motion-reduce:transition-none" />
                    <div className="absolute inset-0 bg-plum/15 opacity-0 transition-opacity duration-500 group-hover:opacity-100 motion-reduce:transition-none" />
                  </div>
                )}

                <div className="relative z-10 flex h-full min-h-[180px] flex-col justify-between p-6 sm:min-h-[240px] lg:min-h-[340px]">
                  <span className="tabular-nums type-eyebrow text-lavender">
                    {sector.indexLabel}
                  </span>
                  <span className="text-lg font-medium tracking-[-0.01em] text-white">
                    {sector.name}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </EditorialReveal>
    </EditorialSection>
  );
}
