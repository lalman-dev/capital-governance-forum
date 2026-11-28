import { z } from "zod";

export const decisionBriefSchema = z.object({
    executiveSummary: z.string().min(1).max(1200),

    recommendationRationale: z.string().min(1).max(2000),

    tradeoffs: z.array(z.string().min(1).max(500)).min(1).max(5),

    risks: z
        .array(
            z.object({
                risk: z.string().min(1).max(300),
                basis: z.string().min(1).max(500),
                mitigation: z.string().min(1).max(500),
            }),
        )
        .min(1)
        .max(5),

    committeeQuestions: z.array(z.string().min(1).max(500)).min(1).max(6),

    dataLimitations: z.array(z.string().min(1).max(500)).min(1).max(8),
});

export type DecisionBrief = z.infer<typeof decisionBriefSchema>;