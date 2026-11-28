
import type {
    AllocationScenario,
    PortfolioAlternative,
    PortfolioOptimizationResult,
    ProjectPriorityScore,
    StrategicPriority,
} from "./types";

const ALL_PRIORITIES: StrategicPriority[] = [
    "growth",
    "resilience",
    "transformation",
    "efficiency",
];

const RISK_SCORE: Record<"low" | "medium" | "high", number> = {
    low: 100,
    medium: 60,
    high: 20,
};

const WEIGHTS = {
    alignment: 0.4,
    impact: 0.3,
    readiness: 0.2,
    risk: 0.1,
};

const MAX_ALTERNATIVES = 5;

function normalizeScore(value: number): number {
    return value * 20;
}

function calculateProjectScore(
    project: AllocationScenario["projects"][number],
    priorities: StrategicPriority[],
): ProjectPriorityScore {
    const activePriorities =
        priorities.length > 0 ? priorities : ALL_PRIORITIES;

    const alignmentScore =
        activePriorities.reduce(
            (sum, priority) => sum + project.strategicAlignment[priority],
            0,
        ) / activePriorities.length;

    const normalizedAlignment = normalizeScore(alignmentScore);
    const impactScore = normalizeScore(project.expectedImpact);
    const readinessScore = normalizeScore(project.executionReadiness);
    const riskScore = RISK_SCORE[project.risk];

    const totalScore =
        normalizedAlignment * WEIGHTS.alignment +
        impactScore * WEIGHTS.impact +
        readinessScore * WEIGHTS.readiness +
        riskScore * WEIGHTS.risk;

    return {
        projectId: project.id,
        alignmentScore: normalizedAlignment,
        impactScore,
        readinessScore,
        riskScore,
        totalScore: Number(totalScore.toFixed(2)),
    };
}

function generateCombinations<T>(items: T[]): T[][] {
    const combinations: T[][] = [];

    const totalCombinations = 1 << items.length;

    for (let mask = 1; mask < totalCombinations; mask += 1) {
        const combination: T[] = [];

        for (let index = 0; index < items.length; index += 1) {
            if ((mask & (1 << index)) !== 0) {
                const item = items[index];

                if (item !== undefined) {
                    combination.push(item);
                }
            }
        }

        combinations.push(combination);
    }

    return combinations;
}

function createAlternative(
    projects: AllocationScenario["projects"],
    scores: Map<string, ProjectPriorityScore>,
    budget: number,
): PortfolioAlternative {
    const totalInvestment = projects.reduce(
        (sum, project) => sum + project.cost,
        0,
    );

    const projectScores = projects.map(
        (project) => scores.get(project.id)!.totalScore,
    );

    const totalPriorityScore = projectScores.reduce(
        (sum, score) => sum + score,
        0,
    );

    const averageProjectScore =
        projectScores.length > 0
            ? totalPriorityScore / projectScores.length
            : 0;

    return {
        projectIds: projects.map((project) => project.id),
        totalInvestment,
        remainingCapital: budget - totalInvestment,
        totalPriorityScore: Number(totalPriorityScore.toFixed(2)),
        averageProjectScore: Number(averageProjectScore.toFixed(2)),
    };
}

export function optimizePortfolio(
    scenario: AllocationScenario,
): PortfolioOptimizationResult {
    const eligibleProjects = scenario.projects.filter(
        (project) => project.benefitHorizon <= scenario.planningHorizonMonths,
    );

    const excludedProjectIds = scenario.projects
        .filter(
            (project) => project.benefitHorizon > scenario.planningHorizonMonths,
        )
        .map((project) => project.id);

    const projectScores = eligibleProjects.map((project) =>
        calculateProjectScore(project, scenario.strategicPriorities),
    );

    const scoresById = new Map(
        projectScores.map((score) => [score.projectId, score]),
    );

    const feasibleAlternatives = generateCombinations(eligibleProjects)
        .map((projects) =>
            createAlternative(projects, scoresById, scenario.budget),
        )
        .filter((alternative) => alternative.totalInvestment <= scenario.budget);

    feasibleAlternatives.sort((a, b) => {
        if (b.totalPriorityScore !== a.totalPriorityScore) {
            return b.totalPriorityScore - a.totalPriorityScore;
        }

        if (b.averageProjectScore !== a.averageProjectScore) {
            return b.averageProjectScore - a.averageProjectScore;
        }

        return a.totalInvestment - b.totalInvestment;
    });

    const alternatives = feasibleAlternatives.slice(0, MAX_ALTERNATIVES);

    const recommendedPortfolio =
        alternatives[0] ?? {
            projectIds: [],
            totalInvestment: 0,
            remainingCapital: scenario.budget,
            totalPriorityScore: 0,
            averageProjectScore: 0,
        };

    return {
        budget: scenario.budget,
        planningHorizonMonths: scenario.planningHorizonMonths,
        recommendedPortfolio,
        alternatives,
        projectScores,
        excludedProjectIds,
    };
}
