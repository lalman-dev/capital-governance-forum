import type { InvestmentProject } from "./types";

export const DEMO_PROJECTS: InvestmentProject[] = [
    {
        id: "digital-transformation",
        name: "Digital Transformation",
        description:
            "Modernize core digital capabilities, integrate systems, and improve decision-making through connected data.",
        cost: 20,
        strategicAlignment: {
            growth: 3,
            resilience: 3,
            transformation: 5,
            efficiency: 4,
        },
        expectedImpact: 5,
        executionReadiness: 3,
        risk: "medium",
        benefitHorizon: 18,
    },
    {
        id: "infrastructure-expansion",
        name: "Infrastructure Expansion",
        description:
            "Expand operational capacity to support long-term growth and increased demand.",
        cost: 30,
        strategicAlignment: {
            growth: 5,
            resilience: 4,
            transformation: 3,
            efficiency: 2,
        },
        expectedImpact: 5,
        executionReadiness: 2,
        risk: "high",
        benefitHorizon: 36,
    },
    {
        id: "operational-efficiency",
        name: "Operational Efficiency",
        description:
            "Optimize operating processes, reduce inefficiencies, and improve resource utilization.",
        cost: 12,
        strategicAlignment: {
            growth: 2,
            resilience: 3,
            transformation: 3,
            efficiency: 5,
        },
        expectedImpact: 4,
        executionReadiness: 5,
        risk: "low",
        benefitHorizon: 12,
    },
    {
        id: "innovation-ai",
        name: "Innovation & AI",
        description:
            "Develop new digital capabilities and introduce AI-enabled opportunities for future value creation.",
        cost: 15,
        strategicAlignment: {
            growth: 4,
            resilience: 2,
            transformation: 5,
            efficiency: 3,
        },
        expectedImpact: 5,
        executionReadiness: 2,
        risk: "high",
        benefitHorizon: 24,
    },
    {
        id: "resilience-modernization",
        name: "Resilience & Modernization",
        description:
            "Strengthen infrastructure, improve operational resilience, and reduce exposure to disruption.",
        cost: 18,
        strategicAlignment: {
            growth: 2,
            resilience: 5,
            transformation: 2,
            efficiency: 3,
        },
        expectedImpact: 4,
        executionReadiness: 4,
        risk: "low",
        benefitHorizon: 18,
    },
];