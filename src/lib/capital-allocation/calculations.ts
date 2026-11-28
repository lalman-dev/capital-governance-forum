import type {
    AllocationScenario,
    PortfolioAnalysis,
    ProjectAnalysis,
    ProjectRisk,
    StrategicPriority,
} from "./types";

const ALL_PRIORITIES: StrategicPriority[] = [
    "growth",
    "resilience",
    "transformation",
    "efficiency",
];

function calculateAlignmentScore(
    project: AllocationScenario["projects"][number],
    priorities: StrategicPriority[],
): number {
    const activePriorities =
        priorities.length > 0 ? priorities : ALL_PRIORITIES;

    const total = activePriorities.reduce(
        (sum, priority) => sum + project.strategicAlignment[priority],
        0,
    );

    return total / activePriorities.length;
}

function analyzeProject(
    project: AllocationScenario["projects"][number],
    selected: boolean,
    priorities: StrategicPriority[],
): ProjectAnalysis {
    return {
        projectId: project.id,
        cost: project.cost,
        selected,
        alignmentScore: calculateAlignmentScore(project, priorities),
        expectedImpact: project.expectedImpact,
        executionReadiness: project.executionReadiness,
        risk: project.risk,
        benefitHorizon: project.benefitHorizon,
    };
}

function calculateAverage(
    values: number[],
): number | null {
    if (values.length === 0) {
        return null;
    }

    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function calculatePortfolioAnalysis(
    scenario: AllocationScenario,
): PortfolioAnalysis {
    const selectedIds = new Set(scenario.selectedProjectIds);

    const selectedProjects = scenario.projects.filter((project) =>
        selectedIds.has(project.id),
    );

    const excludedProjects = scenario.projects.filter(
        (project) => !selectedIds.has(project.id),
    );

    const totalInvestment = selectedProjects.reduce(
        (total, project) => total + project.cost,
        0,
    );

    const remainingCapital = scenario.budget - totalInvestment;

    const budgetUtilization =
        scenario.budget > 0
            ? (totalInvestment / scenario.budget) * 100
            : 0;

    const selectedAnalysis = selectedProjects.map((project) =>
        analyzeProject(project, true, scenario.strategicPriorities),
    );

    const excludedAnalysis = excludedProjects.map((project) =>
        analyzeProject(project, false, scenario.strategicPriorities),
    );

    const riskDistribution: Record<ProjectRisk, number> = {
        low: 0,
        medium: 0,
        high: 0,
    };

    for (const project of selectedAnalysis) {
        riskDistribution[project.risk] =
            (riskDistribution[project.risk] ?? 0) + 1;
    }

    const benefitHorizonDistribution: Record<string, number> = {};

    for (const project of selectedAnalysis) {
        const horizon = `${project.benefitHorizon} months`;

        benefitHorizonDistribution[horizon] =
            (benefitHorizonDistribution[horizon] ?? 0) + 1;
    }

    return {
        budget: scenario.budget,
        totalInvestment,
        remainingCapital,
        budgetUtilization,
        isWithinBudget: totalInvestment <= scenario.budget,

        selectedProjects: selectedAnalysis,
        excludedProjects: excludedAnalysis,

        averageStrategicAlignment: calculateAverage(
            selectedAnalysis.map((project) => project.alignmentScore),
        ),

        averageExpectedImpact: calculateAverage(
            selectedAnalysis.map((project) => project.expectedImpact),
        ),

        averageExecutionReadiness: calculateAverage(
            selectedAnalysis.map((project) => project.executionReadiness),
        ),

        riskDistribution,

        benefitHorizonDistribution,
    };
}