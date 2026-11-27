import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

// Match Next.js env precedence (.env.local, .env.*) for local Drizzle CLI commands without printing values.
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", {
  info: () => {},
  error: (...args: unknown[]) => {
    console.error(...args);
  },
});

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL || "",
  },
  strict: true,
  verbose: true,
});
