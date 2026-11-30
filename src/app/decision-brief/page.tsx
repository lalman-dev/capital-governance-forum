import {
  EditorialSection,
  SectionEyebrow,
} from "@/components/ui/EditorialLayout";
import { DecisionBriefControls } from "./DecisionBriefControls";
import Link from "next/link";

function CapitalIntelligenceVisual() {
  return (
    <div
      className="relative mx-auto w-full max-w-[460px] overflow-hidden rounded-2xl bg-[#170430] p-6 sm:p-8"
      aria-label="Abstract capital intelligence visualization"
    >
      {/* Ambient glow */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_55%_45%,rgba(132,39,226,0.30),transparent_55%)]" />

      <div className="relative flex items-center justify-between">
        <span className="text-[10px] tracking-[0.2em] text-[#C9A8ED]">
          CAPITAL INTELLIGENCE
        </span>

        <span className="flex items-center gap-2 text-[10px] text-[#D8C6EC]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#B78AFF] motion-reduce:animate-none" />
          SYSTEM OVERVIEW
        </span>
      </div>

      {/* Intelligence network */}
      <div className="relative mt-5 aspect-square w-full">
        <svg
          viewBox="0 0 400 400"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full"
          role="img"
          aria-label="Capital allocation network connecting strategic investment priorities"
        >
          <defs>
            <radialGradient id="capitalGlow">
              <stop offset="0%" stopColor="#B78AFF" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#8427E2" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="capitalFlow" x1="70" y1="50" x2="330" y2="350">
              <stop stopColor="#CDA9FF" stopOpacity="0.8" />
              <stop offset="1" stopColor="#8427E2" stopOpacity="0.15" />
            </linearGradient>
          </defs>

          {/* Background field */}
          <circle cx="200" cy="200" r="150" fill="url(#capitalGlow)" />

          {/* Orbital rings */}
          <circle
            cx="200"
            cy="200"
            r="135"
            stroke="#CDA9FF"
            strokeOpacity="0.12"
            strokeWidth="1"
          />

          <circle
            cx="200"
            cy="200"
            r="100"
            stroke="#CDA9FF"
            strokeOpacity="0.2"
            strokeWidth="1"
            strokeDasharray="3 8"
          />

          <circle
            cx="200"
            cy="200"
            r="65"
            stroke="#CDA9FF"
            strokeOpacity="0.25"
            strokeWidth="1"
          />

          {/* Capital flow paths */}
          <g stroke="url(#capitalFlow)" strokeWidth="1.5">
            <path d="M200 200 L90 95" />
            <path d="M200 200 L310 85" />
            <path d="M200 200 L345 205" />
            <path d="M200 200 L290 315" />
            <path d="M200 200 L105 315" />
            <path d="M200 200 L55 205" />
          </g>

          {/* Secondary connections */}
          <g stroke="#B78AFF" strokeOpacity="0.22" strokeWidth="1">
            <path d="M90 95 L310 85" />
            <path d="M310 85 L345 205" />
            <path d="M345 205 L290 315" />
            <path d="M290 315 L105 315" />
            <path d="M105 315 L55 205" />
            <path d="M55 205 L90 95" />
          </g>

          {/* Outer nodes */}
          <g fill="#D6B8FF">
            <circle cx="90" cy="95" r="4" />
            <circle cx="310" cy="85" r="4" />
            <circle cx="345" cy="205" r="4" />
            <circle cx="290" cy="315" r="4" />
            <circle cx="105" cy="315" r="4" />
            <circle cx="55" cy="205" r="4" />
          </g>

          {/* Node halos */}
          <g fill="#8427E2" fillOpacity="0.16">
            <circle cx="90" cy="95" r="14" />
            <circle cx="310" cy="85" r="14" />
            <circle cx="345" cy="205" r="14" />
            <circle cx="290" cy="315" r="14" />
            <circle cx="105" cy="315" r="14" />
            <circle cx="55" cy="205" r="14" />
          </g>

          {/* Animated center pulse */}
          <circle
            cx="200"
            cy="200"
            r="38"
            fill="#8427E2"
            fillOpacity="0.12"
            className="animate-pulse motion-reduce:animate-none"
          />

          {/* Core */}
          <circle cx="200" cy="200" r="24" fill="#8427E2" fillOpacity="0.35" />
          <circle cx="200" cy="200" r="12" fill="#CDA9FF" />
          <circle cx="200" cy="200" r="5" fill="#FFFFFF" />

          {/* Moving signal */}
          <circle
            cx="0"
            cy="0"
            r="3"
            fill="#FFFFFF"
            className="motion-reduce:hidden"
          >
            <animateMotion
              dur="8s"
              repeatCount="indefinite"
              path="M200 200 L310 85 L345 205 L290 315 L105 315 L55 205 L90 95 L200 200"
            />
          </circle>
        </svg>

        {/* Floating labels */}
        <div className="absolute left-[3%] top-[19%] rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[9px] tracking-wider text-[#D8C6EC] backdrop-blur-sm">
          GROWTH
        </div>

        <div className="absolute right-[0%] top-[19%] rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[9px] tracking-wider text-[#D8C6EC] backdrop-blur-sm">
          TRANSFORMATION
        </div>

        <div className="absolute bottom-[15%] left-[12%] rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[9px] tracking-wider text-[#D8C6EC] backdrop-blur-sm">
          RESILIENCE
        </div>

        <div className="absolute bottom-[15%] right-[8%] rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[9px] tracking-wider text-[#D8C6EC] backdrop-blur-sm">
          EFFICIENCY
        </div>
      </div>

      {/* Bottom annotation */}
      <div className="relative border-t border-white/10 pt-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[#BDA4D6]">STRATEGIC ALIGNMENT</p>
            <p className="mt-1 text-sm text-white">
              Capital meets opportunity
            </p>
          </div>

          <span className="text-lg tracking-[0.15em] text-[#CDA9FF]">
            01 — 04
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DecisionBriefPage() {
  return (
    <main>
      <EditorialSection surface="canvas" className="min-h-screen !pt-8">
        <div className="mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-ink-secondary transition-colors hover:text-ink"
          >
            <span aria-hidden="true">←</span>
            Back to Forum
          </Link>
        </div>
        <SectionEyebrow label="Capital Governance Forum UAE" index="01" />

        {/* Hero */}
        <div className="mt-12 grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          {/* Hero copy */}
          <div>
            <p className="type-eyebrow text-[#8427E2]">
              Executive decision intelligence
            </p>

            <h1 className="type-display mt-5">
              Capital Allocation
              <br />
              <span className="text-[#8427E2]">Decision Brief</span>
            </h1>

            <p className="mt-8 max-w-2xl text-base leading-8 text-ink-secondary lg:text-lg">
              Evaluate competing investment priorities, understand portfolio
              trade-offs, and explore how limited capital can be allocated across
              strategic initiatives.
            </p>

            {/* Hero supporting panel */}
            <div className="mt-10 flex max-w-lg items-start gap-4 border-l-2 border-[#8427E2] bg-[#EEE6F8]/70 px-5 py-4">
              <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#8427E2]" />

              <div>
                <p className="text-xs font-medium tracking-wider text-[#542181]">
                  A STRATEGIC DECISION ENVIRONMENT
                </p>

                <p className="mt-3 text-xs leading-5 text-[#542181]">
                  AI-assisted analysis of strategic rationale, trade-offs, risks, and
                  investment committee considerations.
                </p>
              </div>
            </div>
          </div>

          {/* Hero visual */}
          <CapitalIntelligenceVisual />
        </div>

        {/* Disclaimer */}
        <div className="mt-16 border-y border-hairline py-8">
          <p className="type-eyebrow text-ink-secondary">
            Illustrative decision environment
          </p>

          <p className="mt-3 max-w-2xl text-sm leading-7 text-ink-secondary">
            This tool uses illustrative project data for demonstration purposes.
            It is designed to support executive discussion—not replace financial
            due diligence, investment approvals, or professional judgment.
          </p>
        </div>

        {/* Allocation tool */}
        <div className="mt-16">
          <DecisionBriefControls />
        </div>
      </EditorialSection>
    </main>
  );
}