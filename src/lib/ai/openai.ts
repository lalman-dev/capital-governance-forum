import "server-only";

import OpenAI from "openai";
import { getServerEnv } from "../env";

let client: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
    if (client) return client;

    const apiKey = getServerEnv().GROQ_API_KEY;

    if (!apiKey) {
        throw new Error("GROQ_API_KEY is not configured");
    }

    client = new OpenAI({
        apiKey,
        baseURL: "https://api.groq.com/openai/v1",
        timeout: 30_000,
        maxRetries: 1,
    });

    return client;
}