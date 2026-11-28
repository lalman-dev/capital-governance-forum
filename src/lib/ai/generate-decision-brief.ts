
import "server-only";

import { getGeminiClient } from "@/lib/ai/openai";
import {
    decisionBriefSchema,
    type DecisionBrief,
} from "@/lib/ai/decision-brief-schema";

export interface DecisionBriefInput {
    scenario: unknown;
    userPortfolio: unknown;
    recommendedPortfolio: unknown;
    optimization: unknown;
    portfolioAnalysis: unknown;
}

const SYSTEM_PROMPT = `
You are a senior strategic capital allocation advisor preparing an executive decision brief for a UAE leadership committee.

Analyze the supplied portfolio data and produce a concise, professional, evidence-based executive brief.

Rules:
- Use only the facts and metrics provided in the input.
- Never invent revenue, ROI, cash flow, payback periods, financial projections, or business outcomes.
- Clearly distinguish calculated metrics from qualitative strategic judgments.
- Explain why the recommended portfolio may be preferable.
- Identify meaningful trade-offs.
- Identify risks and provide practical mitigation suggestions.
- Generate insightful questions for the investment committee.
- Highlight missing data and limitations.
- Do not claim certainty when the data does not support it.
- Maintain a professional executive tone.
`;

export async function generateDecisionBrief(
    input: DecisionBriefInput,
): Promise<DecisionBrief> {
    const ai = getGeminiClient();

    const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: `${SYSTEM_PROMPT}\n\nPortfolio data:\n${JSON.stringify(input, null, 2)}`,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: "OBJECT",
                properties: {
                    executiveSummary: { type: "STRING" },
                    recommendationRationale: { type: "STRING" },
                    tradeoffs: {
                        type: "ARRAY",
                        items: { type: "STRING" },
                    },
                    risks: {
                        type: "ARRAY",
                        items: {
                            type: "OBJECT",
                            properties: {
                                risk: { type: "STRING" },
                                basis: { type: "STRING" },
                                mitigation: { type: "STRING" },
                            },
                            required: ["risk", "basis", "mitigation"],
                        },
                    },
                    committeeQuestions: {
                        type: "ARRAY",
                        items: { type: "STRING" },
                    },
                    dataLimitations: {
                        type: "ARRAY",
                        items: { type: "STRING" },
                    },
                },
                required: [
                    "executiveSummary",
                    "recommendationRationale",
                    "tradeoffs",
                    "risks",
                    "committeeQuestions",
                    "dataLimitations",
                ],
            },
        },
    });

    const text = response.text;

    if (!text) {
        throw new Error("Gemini returned an empty decision brief.");
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error("Gemini returned invalid JSON.");
    }

    return decisionBriefSchema.parse(parsed);
}
