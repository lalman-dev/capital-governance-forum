"use client";

import { useMemo, useState } from "react";
import { DEMO_PROJECTS } from "@/lib/capital-allocation/projects";
import { calculatePortfolioAnalysis } from "@/lib/capital-allocation/calculations";
import { optimizePortfolio } from "@/lib/capital-allocation/optimizer";
import type { StrategicPriority } from "@/lib/capital-allocation/types";
import { EditorialButton } from "@/components/ui/EditorialButton";
import type { DecisionBrief } from "@/lib/ai/decision-brief-schema";

const PRIORITIES: { id: StrategicPriority; label: string }[] = [
  { id: "growth", label: "Growth" },
  { id: "resilience", label: "Resilience" },
  { id: "transformation", label: "Transformation" },
  { id: "efficiency", label: "Efficiency" },
];

export function DecisionBriefControls() {
  const [budget, setBudget] = useState(50);
  const [planningHorizonMonths, setPlanningHorizonMonths] = useState(24);
  const [strategicPriorities, setStrategicPriorities] =
    useState<StrategicPriority[]>(["growth", "transformation"]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [decisionBrief, setDecisionBrief] = useState<DecisionBrief | null>(null);
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const scenario = useMemo(
    () => ({
      budget,
      planningHorizonMonths,
      strategicPriorities,
      projects: DEMO_PROJECTS,
      selectedProjectIds,
    }),
    [budget, planningHorizonMonths, strategicPriorities, selectedProjectIds],
  );

  const analysis = useMemo(
    () => calculatePortfolioAnalysis(scenario),
    [scenario],
  );

  const optimization = useMemo(
    () => optimizePortfolio(scenario),
    [scenario],
  );

  function togglePriority(priority: StrategicPriority) {
    setStrategicPriorities((current) =>
      current.includes(priority)
        ? current.filter((item) => item !== priority)
        : [...current, priority],
    );
  }

  function toggleProject(projectId: string) {
    setSelectedProjectIds((current) =>
      current.includes(projectId)
        ? current.filter((id) => id !== projectId)
        : [...current, projectId],
    );
  }

  function applyRecommendation() {
    setSelectedProjectIds(optimization.recommendedPortfolio.projectIds);
  }

  async function generateBrief() {
    setIsGeneratingBrief(true);
    setBriefError(null);
    setDecisionBrief(null);

    try {
      const response = await fetch("/api/decision-brief", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          budget,
          planningHorizonMonths,
          strategicPriorities,
          selectedProjectIds,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to generate the executive brief.",
        );
      }

      setDecisionBrief(result.decisionBrief);
    } catch (error) {
      setBriefError(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setIsGeneratingBrief(false);
    }
  }

  return (
    <section className="border-y border-hairline py-12">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        {/* Scenario controls */}
        <div className="rounded-2xl border border-[#E8DDF3] bg-[#F5F0FA] p-6 lg:col-span-5 lg:p-8">
          <p className="type-eyebrow text-ink-secondary">Scenario parameters</p>

          <div className="mt-8">
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor="budget" className="text-sm font-medium">
                Available capital
              </label>
              <span className="tabular-nums text-2xl font-light">
                AED {budget}M
              </span>
            </div>

            <input
              id="budget"
              type="range"
              min={10}
              max={100}
              step={5}
              value={budget}
              onChange={(event) => setBudget(Number(event.target.value))}
              className="mt-5 w-full accent-accent"
            />

            <div className="mt-2 flex justify-between text-xs text-ink-secondary">
              <span>AED 10M</span>
              <span>AED 100M</span>
            </div>
          </div>

          <div className="mt-10">
            <label
              htmlFor="planning-horizon"
              className="text-sm font-medium"
            >
              Planning horizon
            </label>

            <select
              id="planning-horizon"
              value={planningHorizonMonths}
              onChange={(event) =>
                setPlanningHorizonMonths(Number(event.target.value))
              }
              className="mt-3 min-h-12 w-full border border-control-border bg-surface px-4 text-sm"
            >
              <option value={12}>12 months</option>
              <option value={18}>18 months</option>
              <option value={24}>24 months</option>
              <option value={36}>36 months</option>
            </select>
          </div>

          <div className="mt-10">
            <p className="text-sm font-medium">Strategic priorities</p>
            <p className="mt-2 text-sm leading-6 text-ink-secondary">
              Select the areas that matter most to this allocation.
            </p>

            <div className="mt-4 space-y-3">
              {PRIORITIES.map((priority) => (
                <label
                  key={priority.id}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors ${strategicPriorities.includes(priority.id)
                    ? "border border-[#D8C0F0] bg-[#EEE6F8] text-[#542181]"
                    : "border border-transparent hover:bg-white/70"
                    }`}
                >
                  <input
                    type="checkbox"
                    checked={strategicPriorities.includes(priority.id)}
                    onChange={() => togglePriority(priority.id)}
                    className="size-4 accent-accent"
                  />
                  {priority.label}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Project selection */}
        <div className="lg:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="type-eyebrow text-ink-secondary">Investment options</p>
              <h2 className="type-h3 mt-3">Select projects</h2>
            </div>

            <span className="text-xs text-ink-secondary">
              {selectedProjectIds.length} selected
            </span>
          </div>

          <div className="mt-6 divide-y divide-hairline border-y border-hairline">
            {DEMO_PROJECTS.map((project) => {
              const selected = selectedProjectIds.includes(project.id);
              const eligible =
                project.benefitHorizon <= planningHorizonMonths;

              return (
                <label
                  key={project.id}
                  className={`flex cursor-pointer gap-4 py-5 ${!eligible ? "opacity-50" : ""
                    }`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleProject(project.id)}
                    className="mt-1 size-4 shrink-0 accent-accent"
                  />

                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {project.name}
                    </span>
                    <span className="mt-1 block text-sm leading-6 text-ink-secondary">
                      {project.description}
                    </span>
                    <span className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
                      <span>AED {project.cost}M</span>
                      <span>{project.benefitHorizon} months</span>
                      <span>{project.risk} risk</span>
                      {!eligible && (
                        <span className="text-error">
                          Outside planning horizon
                        </span>
                      )}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <EditorialButton
              variant="secondary"
              onClick={applyRecommendation}
              className="w-full sm:w-auto"
            >
              Apply recommended portfolio
            </EditorialButton>

            <EditorialButton
              onClick={generateBrief}
              disabled={isGeneratingBrief}
              className="w-full sm:w-auto"
            >
              {isGeneratingBrief
                ? "Preparing executive brief..."
                : "Generate executive decision brief"}
            </EditorialButton>
          </div>
        </div>
      </div>

      {/* Manual portfolio analysis */}
      <div className="mt-16 border-t border-hairline pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="type-eyebrow text-ink-secondary">
              01 / Your proposed allocation
            </p>
            <h2 className="type-h3 mt-3">Your portfolio</h2>
          </div>

          <p className="text-xs tracking-wide text-ink-secondary">
            USER-SELECTED · LIVE CALCULATION
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-8 lg:grid-cols-4">
          <div>
            <p className="text-sm text-ink-secondary">Capital allocated</p>
            <p className="tabular-nums mt-2 text-3xl font-light">
              AED {analysis.totalInvestment}M
            </p>
          </div>

          <div>
            <p className="text-sm text-ink-secondary">Capital remaining</p>
            <p className="tabular-nums mt-2 text-3xl font-light">
              AED {analysis.remainingCapital}M
            </p>
          </div>

          <div>
            <p className="text-sm text-ink-secondary">Budget utilization</p>
            <p className="tabular-nums mt-2 text-3xl font-light">
              {analysis.budgetUtilization.toFixed(1)}%
            </p>
          </div>

          <div>
            <p className="text-sm text-ink-secondary">Portfolio impact</p>
            <p className="tabular-nums mt-2 text-3xl font-light">
              {analysis.averageExpectedImpact?.toFixed(1) ?? "—"}/5
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <span
            className={`text-sm ${analysis.isWithinBudget ? "text-ink-secondary" : "text-error"
              }`}
          >
            {analysis.isWithinBudget
              ? "Allocation is within budget"
              : "Allocation exceeds available capital"}
          </span>
        </div>
      </div>

      {/* Optimizer recommendation */}
      <div className="mt-20 border-t border-hairline pt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="type-eyebrow text-ink-secondary">
              02 / Model-optimized allocation
            </p>
            <h2 className="type-h2 mt-3">Recommended portfolio</h2>
          </div>

          <p className="text-xs tracking-wide text-ink-secondary">
            ALGORITHMICALLY GENERATED · CONSTRAINT-BASED
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2">
          <div className="relative overflow-hidden rounded-2xl border border-[#DCC8F2] bg-[#F0E8FA] p-7 sm:p-8">
            <p className="text-xs font-medium tracking-[0.16em] text-[#6D35A5]">
              MODEL RECOMMENDATION
            </p>

            <p className="mt-3 text-sm text-[#542181]">
              Recommended investment
            </p>
            <p className="tabular-nums mt-3 text-4xl font-light tracking-tight text-[#542181]">
              AED {optimization.recommendedPortfolio.totalInvestment}M
            </p>
            <p className="mt-3 text-sm text-ink-secondary">
              AED {optimization.recommendedPortfolio.remainingCapital}M remaining
            </p>
          </div>

          <div>
            <p className="text-sm text-ink-secondary">
              Projects in recommended portfolio
            </p>

            {optimization.recommendedPortfolio.projectIds.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {optimization.recommendedPortfolio.projectIds.map((id) => {
                  const project = DEMO_PROJECTS.find((item) => item.id === id);

                  return project ? (
                    <li
                      key={id}
                      className="border-b border-hairline pb-3 text-sm"
                    >
                      {project.name}
                    </li>
                  ) : null;
                })}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-ink-secondary">
                No feasible portfolio found for these parameters.
              </p>
            )}
          </div>
        </div>

        {optimization.alternatives.length > 1 && (
          <div className="mt-10">
            <h3 className="text-sm font-medium">Alternative portfolios</h3>

            <div className="mt-4 divide-y divide-hairline border-y border-hairline">
              {optimization.alternatives.slice(1, 5).map((alternative, index) => (
                <div
                  key={alternative.projectIds.join("-")}
                  className="flex items-center justify-between gap-4 py-4"
                >
                  <span className="text-sm text-ink-secondary">
                    Alternative {index + 1}
                  </span>
                  <span className="tabular-nums text-sm">
                    AED {alternative.totalInvestment}M
                  </span>
                  <span className="tabular-nums text-sm text-ink-secondary">
                    Score {alternative.averageProjectScore.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* AI Executive Decision Brief */}
      {(isGeneratingBrief || briefError || decisionBrief) && (
        <div className="mt-20 border-t border-hairline pt-12">
          <div className="mb-8">
            <p className="type-eyebrow text-[#6D35A5]">
              03 / AI-powered strategic analysis
            </p>
            <h2 className="type-h2 mt-3">Executive decision brief</h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-ink-secondary">
              A strategic interpretation of your capital allocation scenario to
              support committee discussion and decision-making.
            </p>
          </div>

          {isGeneratingBrief && (
            <div className="rounded-2xl border border-[#DCC8F2] bg-[#F5F0FA] p-8">
              <div className="flex items-center gap-3">
                <span className="size-2 animate-pulse rounded-full bg-[#8427E2]" />
                <p className="text-sm font-medium text-[#542181]">
                  Analyzing your capital allocation scenario...
                </p>
              </div>
              <p className="mt-4 text-sm leading-6 text-ink-secondary">
                Evaluating strategic alignment, portfolio trade-offs, execution
                considerations, and committee-level questions.
              </p>
            </div>
          )}

          {briefError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
              {briefError}
            </div>
          )}

          {decisionBrief && (
            <div className="space-y-8">
              <section className="rounded-2xl border border-[#DCC8F2] bg-[#F5F0FA] p-7 sm:p-9">
                <p className="text-xs font-medium tracking-[0.16em] text-[#6D35A5]">
                  EXECUTIVE SUMMARY
                </p>
                <p className="mt-5 text-lg leading-8 text-[#32164F]">
                  {decisionBrief.executiveSummary}
                </p>
              </section>

              <section>
                <p className="type-eyebrow text-ink-secondary">
                  Recommendation rationale
                </p>
                <h3 className="type-h3 mt-3">Why this portfolio</h3>
                <p className="mt-4 max-w-4xl text-sm leading-7 text-ink-secondary">
                  {decisionBrief.recommendationRationale}
                </p>
              </section>

              <section>
                <p className="type-eyebrow text-ink-secondary">Portfolio implications</p>
                <h3 className="type-h3 mt-3">Trade-offs to consider</h3>
                <div className="mt-5 space-y-4">
                  {decisionBrief.tradeoffs.map((tradeoff, index) => (
                    <div
                      key={index}
                      className="border-l-2 border-[#D8C0F0] py-2 pl-5"
                    >
                      <p className="text-sm leading-7 text-ink-secondary">
                        {tradeoff}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <p className="type-eyebrow text-ink-secondary">Risk review</p>
                <h3 className="type-h3 mt-3">Risks & mitigations</h3>
                <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {decisionBrief.risks.map((risk, index) => (
                    <article
                      key={index}
                      className="rounded-xl border border-hairline bg-surface p-6"
                    >
                      <h4 className="text-sm font-medium">{risk.risk}</h4>

                      <p className="mt-3 text-sm leading-6 text-ink-secondary">
                        <span className="font-medium text-ink">Basis: </span>
                        {risk.basis}
                      </p>

                      <p className="mt-3 text-sm leading-6 text-ink-secondary">
                        <span className="font-medium text-ink">Suggested mitigation: </span>
                        {risk.mitigation}
                      </p>
                    </article>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-hairline p-7 sm:p-9">
                <p className="type-eyebrow text-ink-secondary">
                  Committee discussion
                </p>
                <h3 className="type-h3 mt-3">Questions before approval</h3>
                <ol className="mt-6 space-y-4">
                  {decisionBrief.committeeQuestions.map((question, index) => (
                    <li key={index} className="flex gap-4 text-sm leading-7">
                      <span className="tabular-nums text-[#8427E2]">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span>{question}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="rounded-xl bg-[#F8F6F2] p-6">
                <p className="type-eyebrow text-ink-secondary">
                  Analytical limitations
                </p>
                <h3 className="type-h3 mt-3">What this analysis cannot establish</h3>
                <ul className="mt-5 space-y-3">
                  {decisionBrief.dataLimitations.map((limitation, index) => (
                    <li
                      key={index}
                      className="flex gap-3 text-sm leading-6 text-ink-secondary"
                    >
                      <span className="text-[#8427E2]">—</span>
                      {limitation}
                    </li>
                  ))}
                </ul>
              </section>

              <p className="text-xs leading-6 text-ink-secondary">
                AI-generated analysis for decision support only. The brief is based
                on illustrative scenario data and should not be treated as a
                substitute for financial due diligence, verified business cases,
                or committee judgment.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
