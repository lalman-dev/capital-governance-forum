import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "plum" | "lavender";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-white border border-accent hover:bg-plum hover:border-plum",
  secondary:
    "bg-surface text-ink border border-control-border hover:border-ink hover:bg-lavender",
  plum:
    "bg-plum text-white border border-plum hover:bg-accent hover:border-accent",
  lavender:
    "bg-lavender text-plum border border-lavender hover:bg-white hover:border-white",
};

const BASE_CLASSES =
  "inline-flex min-h-[48px] items-center justify-center gap-2.5 px-6 py-3 text-xs font-medium tracking-[0.1em] uppercase transition-colors duration-200 cursor-pointer";

export function EditorialButtonLink({
  variant = "primary",
  className = "",
  children,
  ...props
}: {
  variant?: ButtonVariant;
  className?: string;
  children: ReactNode;
} & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={`${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${className}`} {...props}>
      {children}
    </a>
  );
}

export function EditorialButton({
  variant = "primary",
  className = "",
  children,
  ...props
}: {
  variant?: ButtonVariant;
  className?: string;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}
