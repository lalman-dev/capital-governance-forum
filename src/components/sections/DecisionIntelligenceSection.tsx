
import Link from "next/link";
import { EditorialSection } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";

const capabilities = [
    "Compare competing investment priorities",
    "Allocate capital within budget constraints",
    "Understand strategic trade-offs",
    "Evaluate execution readiness and risks",
];

export function DecisionIntelligenceSection() {
    return (
        <EditorialSection surface="canvas">
            <EditorialReveal>
                <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
                    <div className="lg:col-span-5">
                        <p className="type-eyebrow text-accent">
                            CAPITAL DECISION INTELLIGENCE
                        </p>

                        <h2 className="type-h2 mt-5 max-w-[16ch] text-ink">
                            From competing priorities to confident decisions.
                        </h2>

                        <p className="mt-6 max-w-[55ch] text-base leading-[1.7] text-ink-secondary">
                            Explore how different capital allocation scenarios perform against strategic
                            priorities, budgets, execution readiness, and planning horizons. AI-assisted
                            analysis helps translate your scenario into an executive decision brief.
                        </p>

                        <Link
                            href="/decision-brief"
                            className="group/cta mt-8 inline-flex min-h-[44px] items-center text-sm font-medium text-ink transition-colors hover:text-accent focus-visible:text-accent"
                        >
                            <span className="relative inline-flex items-center gap-2 after:absolute after:inset-x-0 after:-bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 group-hover/cta:after:scale-x-100 group-focus-visible/cta:after:scale-x-100 motion-reduce:after:transition-none">
                                Generate an executive brief
                                <span aria-hidden="true">↗</span>
                            </span>
                        </Link>
                    </div>

                    <div className="lg:col-span-7">
                        <div className="border-y border-hairline-strong">
                            {capabilities.map((capability, index) => (
                                <div
                                    key={capability}
                                    className="flex items-start gap-5 border-b border-hairline py-5 last:border-b-0 sm:gap-8 sm:py-6"
                                >
                                    <span className="type-eyebrow tabular-nums text-accent">
                                        0{index + 1}
                                    </span>

                                    <p className="max-w-[48ch] text-base leading-[1.65] text-ink">
                                        {capability}
                                    </p>
                                </div>
                            ))}
                        </div>

                        <div className="mt-8 border border-hairline bg-surface p-6 sm:p-8">
                            <p className="type-eyebrow text-ink-secondary">
                                BUILT FOR STRATEGIC DISCUSSION
                            </p>

                            <p className="mt-3 text-sm leading-[1.7] text-ink-secondary">
                                An interactive scenario—not a substitute for financial diligence,
                                governance, or executive judgment.
                            </p>
                        </div>
                    </div>
                </div>
            </EditorialReveal>
        </EditorialSection>
    );
}
