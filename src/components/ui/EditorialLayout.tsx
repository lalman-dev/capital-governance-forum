import type { ReactNode } from "react";

export function EditorialContainer({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-12 ${className}`}>
      {children}
    </div>
  );
}

export type SectionSurface = "canvas" | "surface" | "plum";

const SURFACE_CLASSES: Record<SectionSurface, string> = {
  canvas: "bg-canvas text-ink border-b border-hairline",
  surface: "bg-surface text-ink border-b border-hairline",
  plum: "bg-plum text-white",
};

export function EditorialSection({
  id,
  surface = "canvas",
  className = "",
  children,
}: {
  id?: string;
  surface?: SectionSurface;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`${SURFACE_CLASSES[surface]} py-18 lg:py-28 ${className}`}>
      <EditorialContainer>{children}</EditorialContainer>
    </section>
  );
}

export function SectionEyebrow({
  label,
  index,
  tone = "light",
}: {
  label: string;
  index?: string;
  tone?: "light" | "plum";
}) {
  const ruleColor = tone === "plum" ? "bg-lavender/45" : "bg-ink-decorative";
  const textColor = tone === "plum" ? "text-lavender" : "text-ink-secondary";

  return (
    <div className="flex items-center gap-3">
      {index && (
        <span className={`tabular-nums type-eyebrow ${textColor}`}>{index}</span>
      )}
      <span aria-hidden="true" className={`h-px w-6 ${ruleColor}`} />
      <p className={`type-eyebrow ${textColor}`}>{label}</p>
    </div>
  );
}
