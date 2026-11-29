import "server-only";

import { getOpenAIClient } from "@/lib/ai/openai";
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

You MUST return a valid JSON object containing ALL of the following fields:

{
  "executiveSummary": "string",
  "recommendationRationale": "string",
  "tradeoffs": ["string"],
  "risks": [
    {
      "risk": "string",
      "basis": "string",
      "mitigation": "string"
    }
  ],
  "committeeQuestions": ["string"],
  "dataLimitations": ["string"]
}

Requirements for every field:
- executiveSummary: A concise executive-level summary of the decision.
- recommendationRationale: Explain why the recommended portfolio is preferable using the supplied data.
- tradeoffs: Include at least 1 and no more than 5 meaningful trade-offs.
- risks: Include at least 1 and no more than 5 risks. Every risk must include risk, basis, and mitigation.
- committeeQuestions: Include at least 1 and no more than 6 insightful questions for the investment committee.
- dataLimitations: Include at least 1 and no more than 8 limitations or missing data points.

Rules:
- Use only facts and metrics provided in the input.
- Never invent revenue, ROI, cash flow, payback periods, financial projections, or business outcomes.
- Clearly distinguish calculated metrics from qualitative strategic judgments.
- Identify meaningful trade-offs.
- Identify risks and practical mitigation suggestions.
- Highlight missing data and limitations.
- Do not claim certainty when the data does not support it.
- Maintain a professional executive tone.
- Every field is mandatory.
- Do not omit fields.
- Do not return null values.
- Do not return markdown.
- Do not include code fences.
- Return JSON only.
`;

export async function generateDecisionBrief(
    input: DecisionBriefInput,
): Promise<DecisionBrief> {
    const ai = getOpenAIClient();

    const response = await ai.chat.completions.create({
        model: "openai/gpt-oss-20b",
        messages: [
            {
                role: "system",
                content: SYSTEM_PROMPT,
            },
            {
                role: "user",
                content: `Analyze the following capital allocation scenario and prepare the decision brief:\n\n${JSON.stringify(input, null, 2)}`,
            },
        ],
        response_format: {
            type: "json_schema",
            json_schema: {
                name: "decision_brief",
                strict: true,
                schema: {
                    type: "object",
                    properties: {
                        executiveSummary: {
                            type: "string",
                        },
                        recommendationRationale: {
                            type: "string",
                        },
                        tradeoffs: {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                        risks: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    risk: {
                                        type: "string",
                                    },
                                    basis: {
                                        type: "string",
                                    },
                                    mitigation: {
                                        type: "string",
                                    },
                                },
                                required: ["risk", "basis", "mitigation"],
                                additionalProperties: false,
                            },
                        },
                        committeeQuestions: {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                        dataLimitations: {
                            type: "array",
                            items: {
                                type: "string",
                            },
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
                    additionalProperties: false,
                },
            },
        },
    });

    const content = response.choices[0]?.message?.content;

    if (!content) {
        throw new Error("Groq returned an empty decision brief.");
    }

    const parsedJson = JSON.parse(content);

    const decisionBrief = decisionBriefSchema.parse(parsedJson);

    return decisionBrief;
}