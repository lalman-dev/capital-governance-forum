import { describe, expect, it } from "vitest";
import { DEMO_PROJECTS } from "../../../../src/lib/capital-allocation/projects";
import { calculatePortfolioAnalysis } from "../../../../src/lib/capital-allocation/calculations";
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

describe("calculatePortfolioAnalysis", () => {
    it("returns zero investment for an empty portfolio", () => {
        const result = calculatePortfolioAnalysis(createScenario());

        expect(result.totalInvestment).toBe(0);
        expect(result.remainingCapital).toBe(50);
        expect(result.budgetUtilization).toBe(0);
        expect(result.isWithinBudget).toBe(true);
        expect(result.averageStrategicAlignment).toBeNull();
    });

    it("calculates total investment and remaining capital correctly", () => {
        const result = calculatePortfolioAnalysis(
            createScenario({
                selectedProjectIds: [
                    "digital-transformation",
                    "operational-efficiency",
                ],
            }),
        );

        expect(result.totalInvestment).toBe(32);
        expect(result.remainingCapital).toBe(18);
        expect(result.budgetUtilization).toBe(64);
        expect(result.isWithinBudget).toBe(true);
    });

    it("identifies a portfolio exceeding the budget", () => {
        const result = calculatePortfolioAnalysis(
            createScenario({
                budget: 25,
                selectedProjectIds: [
                    "digital-transformation",
                    "infrastructure-expansion",
                ],
            }),
        );

        expect(result.totalInvestment).toBe(50);
        expect(result.remainingCapital).toBe(-25);
        expect(result.budgetUtilization).toBe(200);
        expect(result.isWithinBudget).toBe(false);
    });

    it("calculates strategic alignment based on selected priorities", () => {
        const result = calculatePortfolioAnalysis(
            createScenario({
                strategicPriorities: ["transformation"],
                selectedProjectIds: ["digital-transformation"],
            }),
        );

        expect(result.averageStrategicAlignment).toBe(5);
    });

    it("calculates risk distribution for selected projects", () => {
        const result = calculatePortfolioAnalysis(
            createScenario({
                selectedProjectIds: [
                    "operational-efficiency",
                    "digital-transformation",
                    "infrastructure-expansion",
                ],
            }),
        );

        expect(result.riskDistribution).toEqual({
            low: 1,
            medium: 1,
            high: 1,
        });
    });

    it("calculates benefit horizon distribution", () => {
        const result = calculatePortfolioAnalysis(
            createScenario({
                selectedProjectIds: [
                    "digital-transformation",
                    "operational-efficiency",
                    "resilience-modernization",
                ],
            }),
        );

        expect(result.benefitHorizonDistribution).toEqual({
            "12 months": 1,
            "18 months": 2,
        });
    });

    it("separates selected and excluded projects", () => {
        const result = calculatePortfolioAnalysis(
            createScenario({
                selectedProjectIds: ["digital-transformation"],
            }),
        );

        expect(result.selectedProjects).toHaveLength(1);
        expect(result.excludedProjects).toHaveLength(4);
        expect(result.selectedProjects.every((project) => project.selected)).toBe(true);
        expect(result.excludedProjects.every((project) => !project.selected)).toBe(true);
    });
});