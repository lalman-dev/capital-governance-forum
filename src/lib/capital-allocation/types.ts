export type StrategicPriority =
    | "growth"
    | "resilience"
    | "transformation"
    | "efficiency";

export type ProjectRisk = "low" | "medium" | "high";

export type BenefitHorizon = 12 | 18 | 24 | 36;

export interface InvestmentProject {
    id: string;
    name: string;
    description: string;

    /** Investment required in AED millions */
    cost: number;

    /** Strategic alignment score, from 1 (low) to 5 (high) */
    strategicAlignment: Record<StrategicPriority, number>;

    /** Expected business impact, from 1 (low) to 5 (high) */
    expectedImpact: number;

    /** Execution readiness, from 1 (low) to 5 (high) */
    executionReadiness: number;

    risk: ProjectRisk;

    /** Months until the project is expected to deliver benefits */
    benefitHorizon: BenefitHorizon;
}

export interface AllocationScenario {
    budget: number;
    planningHorizonMonths: number;
    strategicPriorities: StrategicPriority[];
    projects: InvestmentProject[];
    selectedProjectIds: string[];
}

export interface ProjectAnalysis {
    projectId: string;
    cost: number;
    selected: boolean;
    alignmentScore: number;
    expectedImpact: number;
    executionReadiness: number;
    risk: ProjectRisk;
    benefitHorizon: BenefitHorizon;
}

export interface PortfolioAnalysis {
    budget: number;
    totalInvestment: number;
    remainingCapital: number;
    budgetUtilization: number;

    isWithinBudget: boolean;

    selectedProjects: ProjectAnalysis[];
    excludedProjects: ProjectAnalysis[];

    averageStrategicAlignment: number | null;
    averageExpectedImpact: number | null;
    averageExecutionReadiness: number | null;

    riskDistribution: Record<ProjectRisk, number>;

    benefitHorizonDistribution: Record<string, number>;
}

export interface ProjectPriorityScore {
    projectId: string;
    alignmentScore: number;
    impactScore: number;
    readinessScore: number;
    riskScore: number;
    totalScore: number;
}

export interface PortfolioAlternative {
    projectIds: string[];
    totalInvestment: number;
    remainingCapital: number;
    totalPriorityScore: number;
    averageProjectScore: number;
}

export interface PortfolioOptimizationResult {
    budget: number;
    planningHorizonMonths: number;
    recommendedPortfolio: PortfolioAlternative;
    alternatives: PortfolioAlternative[];
    projectScores: ProjectPriorityScore[];
    excludedProjectIds: string[];
}