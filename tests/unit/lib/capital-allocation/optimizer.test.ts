
import { describe, expect, it } from "vitest";
import { DEMO_PROJECTS } from "../../../../src/lib/capital-allocation/projects";
import { optimizePortfolio } from "../../../../src/lib/capital-allocation/optimizer";
import type { AllocationScenario } from "../../../../src/lib/capital-allocation/types";

function createScenario(
    overrides: Partial<AllocationScenario> = {},
): AllocationScenario {
    return {
        budget: 50,
        planningHorizonMonths: 24,
        strategicPriorities: ["transformation"],
        projects: DEMO_PROJECTS,
        selectedProjectIds: [],
        ...overrides,
    };
}

describe("optimizePortfolio", () => {
    it("recommends a portfolio within the available budget", () => {
        const result = optimizePortfolio(
            createScenario({ budget: 30 }),
        );

        expect(result.recommendedPortfolio.totalInvestment).toBeLessThanOrEqual(30);
        expect(result.recommendedPortfolio.remainingCapital).toBeGreaterThanOrEqual(0);
    });

    it("excludes projects beyond the planning horizon", () => {
        const result = optimizePortfolio(
            createScenario({ planningHorizonMonths: 18 }),
        );

        expect(result.excludedProjectIds).toContain("infrastructure-expansion");
        expect(result.excludedProjectIds).toContain("innovation-ai");
        expect(result.projectScores.map((score) => score.projectId)).not.toContain(
            "infrastructure-expansion",
        );
    });

    it("selects the highest-scoring feasible portfolio", () => {
        const projects = DEMO_PROJECTS.filter(
            (project) =>
                project.id === "operational-efficiency" ||
                project.id === "infrastructure-expansion",
        );

        const result = optimizePortfolio(
            createScenario({
                budget: 30,
                planningHorizonMonths: 36,
                projects,
                strategicPriorities: ["transformation"],
            }),
        );

        expect(result.recommendedPortfolio.projectIds).toEqual([
            "operational-efficiency",
        ]);
    });

    it("ranks alternatives from highest to lowest priority score", () => {
        const result = optimizePortfolio(createScenario());

        const scores = result.alternatives.map(
            (alternative) => alternative.totalPriorityScore,
        );

        for (let index = 1; index < scores.length; index += 1) {
            const previousScore = scores[index - 1];
            const currentScore = scores[index];

            if (previousScore === undefined || currentScore === undefined) {
                continue;
            }

            expect(previousScore).toBeGreaterThanOrEqual(currentScore);
        }
    });

    it("returns an empty portfolio when no project is affordable", () => {
        const result = optimizePortfolio(
            createScenario({ budget: 0 }),
        );

        expect(result.recommendedPortfolio.projectIds).toEqual([]);
        expect(result.recommendedPortfolio.totalInvestment).toBe(0);
        expect(result.recommendedPortfolio.remainingCapital).toBe(0);
    });

    it("returns no more than five alternatives", () => {
        const result = optimizePortfolio(createScenario());

        expect(result.alternatives.length).toBeLessThanOrEqual(5);
    });
});