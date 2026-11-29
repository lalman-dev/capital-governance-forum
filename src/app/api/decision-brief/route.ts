import { NextResponse } from "next/server";
import { z } from "zod";
import { calculatePortfolioAnalysis } from "@/lib/capital-allocation/calculations";
import { optimizePortfolio } from "@/lib/capital-allocation/optimizer";
import { DEMO_PROJECTS } from "@/lib/capital-allocation/projects";
import { generateDecisionBrief } from "@/lib/ai/generate-decision-brief";
import { getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { PostgresRateLimiter } from "@/lib/rate-limit";
import type { AllocationScenario, StrategicPriority } from "@/lib/capital-allocation/types";
import { extractClientIp, pseudonymizeIp } from "@/lib/security/ip";
import { verifySameOrigin } from "@/lib/security/origin";

const requestSchema = z.object({
    budget: z.number().min(0).max(1000),
    planningHorizonMonths: z.number().int().min(12).max(36),
    strategicPriorities: z
        .array(
            z.enum(["growth", "resilience", "transformation", "efficiency"]),
        )
        .max(4),
    selectedProjectIds: z.array(z.string()).max(5),
});

const AI_RATE_LIMIT_POLICY = {
    namespace: "decision-brief-ai",
    limit: 5,
    windowMs: 10 * 60 * 1000,
};

export async function POST(request: Request) {
    const env = getServerEnv();

    if (!verifySameOrigin(request)) {
        return NextResponse.json(
            { error: "Invalid request origin." },
            { status: 403 },
        );
    }

    let body: unknown;

    try {
        body = await request.json();
    } catch {
        return NextResponse.json(
            { error: "Invalid JSON request." },
            { status: 400 },
        );
    }

    const parsed = requestSchema.safeParse(body);

    if (!parsed.success) {
        return NextResponse.json(
            { error: "Invalid decision brief request." },
            { status: 400 },
        );
    }

    const clientIp = extractClientIp(request.headers);

    if (!clientIp) {
        return NextResponse.json(
            { error: "Unable to identify request." },
            { status: 400 },
        );
    }

    let ipHash: string;

    try {
        ipHash = pseudonymizeIp(clientIp, env.IP_HASH_SECRET);
    } catch {
        logger.error("Decision brief rate-limit identity configuration failed.");

        return NextResponse.json(
            { error: "Service temporarily unavailable." },
            { status: 503 },
        );
    }

    const rateLimiter = new PostgresRateLimiter();

    try {
        const rateLimit = await rateLimiter.consume(
            ipHash,
            AI_RATE_LIMIT_POLICY,
        );

        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many requests. Please try again later." },
                {
                    status: 429,
                    headers: {
                        "Retry-After": String(rateLimit.retryAfterSeconds),
                    },
                },
            );
        }
    } catch (error) {
        logger.error("Decision brief rate limiter unavailable.", {
            errorName: error instanceof Error ? error.name : "UnknownError",
        });

        return NextResponse.json(
            { error: "Service temporarily unavailable." },
            { status: 503 },
        );
    }

    const input = parsed.data;

    const scenario: AllocationScenario = {
        budget: input.budget,
        planningHorizonMonths: input.planningHorizonMonths,
        strategicPriorities: input.strategicPriorities as StrategicPriority[],
        projects: DEMO_PROJECTS,
        selectedProjectIds: input.selectedProjectIds,
    };

    try {
        const portfolioAnalysis = calculatePortfolioAnalysis(scenario);
        const optimization = optimizePortfolio(scenario);

        const recommendedScenario: AllocationScenario = {
            ...scenario,
            selectedProjectIds: optimization.recommendedPortfolio.projectIds,
        };

        const recommendedAnalysis =
            calculatePortfolioAnalysis(recommendedScenario);

        const decisionBrief = await generateDecisionBrief({
            scenario: {
                budget: scenario.budget,
                planningHorizonMonths: scenario.planningHorizonMonths,
                strategicPriorities: scenario.strategicPriorities,
            },
            userPortfolio: portfolioAnalysis,
            recommendedPortfolio: recommendedAnalysis,
            optimization,
            portfolioAnalysis,
        });

        return NextResponse.json(
            {
                success: true,
                decisionBrief,
                portfolioAnalysis,
                recommendedAnalysis,
                optimization,
            },
            {
                headers: {
                    "Cache-Control": "no-store",
                },
            },
        );
    } catch (error) {
        if (process.env.NODE_ENV === "development") {
            console.error("Decision brief error details:", error);
        }

        logger.error("Decision brief generation failed.", {
            errorName: error instanceof Error ? error.name : "UnknownError",
            errorMessage: error instanceof Error ? error.message : String(error),
        });

        return NextResponse.json(
            { error: "Unable to generate the decision brief. Please try again." },
            { status: 500 },
        );
    }
}