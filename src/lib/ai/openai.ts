import "server-only";
import { GoogleGenAI } from "@google/genai";
import { getServerEnv } from "../env";

let client: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
    if (client) return client;

    const apiKey = getServerEnv().GEMINI_API_KEY;

    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not configured");
    }

    client = new GoogleGenAI({ apiKey });
    return client;
}