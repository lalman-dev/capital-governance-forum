import { describe, expect, it, vi } from "vitest";
import { emailOutbox, registrationAuditLogs, registrations } from "@/db/schema";
import type { ServerEnv } from "@/lib/env";
import { InMemoryRateLimiter } from "@/lib/rate-limit";
import {
  handleRegistrationPost,
  handleRegistrationTokenGet,
  MAX_REGISTRATION_BODY_BYTES,
} from "@/lib/registration/api";
import {
  createRegistration,
  DuplicateRegistrationError,
  EMAIL_UNIQUE_CONSTRAINT,
  extractPgUniqueViolation,
  REFERENCE_CODE_UNIQUE_CONSTRAINT,
  ReferenceCodeGenerationError,
} from "@/lib/registration/service";
import {
  normalizeRegistrationInput,
  serverRegistrationSubmissionSchema,
} from "@/lib/registration/validation";
import { isValidReferenceCodeFormat } from "@/lib/security/reference-id";
import { createFormTimingToken, DEFAULT_MAX_AGE_MS } from "@/lib/security/tokens";

const TEST_FORM_TOKEN_SECRET = "b".repeat(32);

function makeValidFormToken(ageMs = 5000, secret = TEST_FORM_TOKEN_SECRET): string {
  return createFormTimingToken(Date.now() - ageMs, secret);
}

function makeValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    firstName: "Amina",
    lastName: "Al Mansoori",
    email: "  Amina.AlMansoori@Example.AE ",
    jobTitle: "Chief Investment Officer",
    organization: "Emirates Infrastructure Authority",
    phoneCountryCode: "+971",
    phone: "50 123 4567",
    country: "United Arab Emirates",
    industry: "Energy & Utilities",
    privacyConsent: true,
    website: "",
    formToken: makeValidFormToken(),
    ...overrides,
  };
}

function makeJsonRequest(
  body: unknown,
  options: { headers?: Record<string, string>; rawText?: string } = {},
) {
  const payloadText = options.rawText ?? JSON.stringify(body);
  return new Request("https://forum.example.ae/api/registrations", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "forum.example.ae",
      ...options.headers,
    },
    body: payloadText,
  });
}

function makeTestEnv(overrides: Partial<ServerEnv> = {}): ServerEnv {
  return {
    NODE_ENV: "test",
    NEXT_PUBLIC_SITE_URL: "https://forum.example.ae",
    DATABASE_URL: "postgres://user:pass@localhost:5432/test",
    DIRECT_DATABASE_URL: "postgres://user:pass@localhost:5432/test",
    NEXT_PUBLIC_SUPABASE_URL: undefined,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    IP_HASH_SECRET: "a".repeat(32),
    FORM_TOKEN_SECRET: "b".repeat(32),
    RESEND_API_KEY: undefined,
    EMAIL_FROM: undefined,
    ...overrides,
  };
}

function createFakeDb(options: {
  onRegistrationInsert?: (values: Record<string, unknown>, attempt: number) => void;
  onAuditInsert?: (values: Record<string, unknown>) => void;
  onOutboxInsert?: (values: Record<string, unknown>) => void;
} = {}) {
  const insertedRegistrations: Array<Record<string, unknown>> = [];
  const insertedAuditLogs: Array<Record<string, unknown>> = [];
  const insertedOutboxJobs: Array<Record<string, unknown>> = [];
  let attempt = 0;

  const db = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    transaction: async <T,>(fn: (tx: any) => Promise<T>): Promise<T> => {
      attempt += 1;
      const currentAttempt = attempt;

      const tx = {
        insert: (table: unknown) => ({
          values: (values: Record<string, unknown>) => {
            if (table === registrations) {
              options.onRegistrationInsert?.(values, currentAttempt);
              insertedRegistrations.push(values);
              return {
                returning: async () => [
                  {
                    id: `reg-uuid-${currentAttempt}`,
                    referenceCode: values.referenceCode,
                    status: values.status,
                  },
                ],
              };
            }
            if (table === emailOutbox) {
              options.onOutboxInsert?.(values);
              insertedOutboxJobs.push(values);
              return {
                onConflictDoNothing: () => ({
                  returning: async () => [{ id: `outbox-uuid-${currentAttempt}` }],
                }),
                returning: async () => [{ id: `outbox-uuid-${currentAttempt}` }],
              };
            }
            expect(table).toBe(registrationAuditLogs);
            options.onAuditInsert?.(values);
            insertedAuditLogs.push(values);
            return {
              returning: async () => [{ id: `audit-uuid-${currentAttempt}` }],
            };
          },
        }),
      };

      return fn(tx);
    },
  };

  return { db, insertedRegistrations, insertedAuditLogs, insertedOutboxJobs };
}

describe("server registration validation", () => {
  it("accepts a valid payload and normalizes email and empty phone metadata", () => {
    const parsed = serverRegistrationSubmissionSchema.parse(
      makeValidPayload({ phone: "" }),
    );
    const normalized = normalizeRegistrationInput(parsed);

    expect(normalized.email).toBe("Amina.AlMansoori@Example.AE");
    expect(normalized.emailNormalized).toBe("amina.almansoori@example.ae");
    expect(normalized.phone).toBeNull();
    expect(normalized.phoneCountryCode).toBeNull();
  });

  it("rejects missing required fields, invalid email, invalid phone, false consent, and unexpected fields", () => {
    expect(
      serverRegistrationSubmissionSchema.safeParse(makeValidPayload({ firstName: "   " })).success,
    ).toBe(false);

    expect(
      serverRegistrationSubmissionSchema.safeParse(makeValidPayload({ email: "not-an-email" }))
        .success,
    ).toBe(false);

    expect(
      serverRegistrationSubmissionSchema.safeParse(makeValidPayload({ phone: "abc-invalid" }))
        .success,
    ).toBe(false);

    expect(
      serverRegistrationSubmissionSchema.safeParse(makeValidPayload({ phone: "123" })).success,
    ).toBe(false);

    expect(
      serverRegistrationSubmissionSchema.safeParse(makeValidPayload({ privacyConsent: false }))
        .success,
    ).toBe(false);

    expect(
      serverRegistrationSubmissionSchema.safeParse(
        makeValidPayload({ status: "approved", referenceCode: "CGF-26-8K4P9W2M" }),
      ).success,
    ).toBe(false);
  });
});

describe("createRegistration persistence and PostgreSQL constraint handling", () => {
  it("persists registration with pending_review status, normalized email, and audit log inside one transaction", async () => {
    const { db, insertedRegistrations, insertedAuditLogs } = createFakeDb();
    const parsed = serverRegistrationSubmissionSchema.parse(makeValidPayload());
    const input = normalizeRegistrationInput(parsed);

    const result = await createRegistration(db, {
      input,
      ipHash: "h".repeat(64),
      userAgentSummary: "Mozilla/5.0",
    });

    expect(isValidReferenceCodeFormat(result.referenceCode)).toBe(true);
    expect(result.status).toBe("pending_review");
    expect(insertedRegistrations).toHaveLength(1);
    expect(insertedRegistrations[0]).toMatchObject({
      referenceCode: result.referenceCode,
      firstName: "Amina",
      lastName: "Al Mansoori",
      email: "Amina.AlMansoori@Example.AE",
      emailNormalized: "amina.almansoori@example.ae",
      phoneCountryCode: "+971",
      phone: "50 123 4567",
      organization: "Emirates Infrastructure Authority",
      jobTitle: "Chief Investment Officer",
      country: "United Arab Emirates",
      industry: "Energy & Utilities",
      status: "pending_review",
      privacyConsent: true,
      privacyPolicyVersion: "v1.0",
      ipHash: "h".repeat(64),
      userAgentSummary: "Mozilla/5.0",
    });

    expect(insertedAuditLogs).toEqual([
      {
        registrationId: result.id,
        actorAdminId: null,
        actorType: "applicant",
        action: "registration_submitted",
        previousStatus: null,
        newStatus: "pending_review",
        metadata: {
          source: "public_api",
          country: "United Arab Emirates",
          industry: "Energy & Utilities",
        },
      },
    ]);
  });

  it("unwraps DrizzleQueryError cause chain and throws DuplicateRegistrationError on email unique violation", async () => {
    const wrappedEmailConflict = Object.assign(new Error("Failed query"), {
      cause: {
        code: "23505",
        constraint_name: EMAIL_UNIQUE_CONSTRAINT,
      },
    });

    expect(extractPgUniqueViolation(wrappedEmailConflict)).toEqual({
      code: "23505",
      constraintName: EMAIL_UNIQUE_CONSTRAINT,
    });

    const { db } = createFakeDb({
      onRegistrationInsert: () => {
        throw wrappedEmailConflict;
      },
    });

    const input = normalizeRegistrationInput(
      serverRegistrationSubmissionSchema.parse(makeValidPayload()),
    );

    await expect(
      createRegistration(db, { input, ipHash: null, userAgentSummary: null }),
    ).rejects.toThrow(DuplicateRegistrationError);
  });

  it("does not misclassify unrelated unique violations as duplicate email", async () => {
    const unrelatedError = Object.assign(new Error("Failed query"), {
      cause: {
        code: "23505",
        constraint_name: "some_other_uq",
      },
    });

    const { db } = createFakeDb({
      onRegistrationInsert: () => {
        throw unrelatedError;
      },
    });

    const input = normalizeRegistrationInput(
      serverRegistrationSubmissionSchema.parse(makeValidPayload()),
    );

    await expect(
      createRegistration(db, { input, ipHash: null, userAgentSummary: null }),
    ).rejects.toThrow("Failed query");
  });

  it("retries boundedly when generated reference code collides and throws after max attempts", async () => {
    const refConflict = Object.assign(new Error("Failed query"), {
      cause: {
        code: "23505",
        constraint_name: REFERENCE_CODE_UNIQUE_CONSTRAINT,
      },
    });

    const { db } = createFakeDb({
      onRegistrationInsert: (_values, attempt) => {
        if (attempt === 1) {
          throw refConflict;
        }
      },
    });

    const input = normalizeRegistrationInput(
      serverRegistrationSubmissionSchema.parse(makeValidPayload()),
    );

    const generateReference = vi
      .fn()
      .mockReturnValueOnce("CGF-26-22222222")
      .mockReturnValueOnce("CGF-26-33333333");

    const okResult = await createRegistration(
      db,
      { input, ipHash: null, userAgentSummary: null },
      { generateReference },
    );

    expect(generateReference).toHaveBeenCalledTimes(2);
    expect(okResult.referenceCode).toBe("CGF-26-33333333");

    const { db: alwaysCollideDb } = createFakeDb({
      onRegistrationInsert: () => {
        throw refConflict;
      },
    });

    await expect(
      createRegistration(alwaysCollideDb, { input, ipHash: null, userAgentSummary: null }),
    ).rejects.toThrow(ReferenceCodeGenerationError);
  });
});

describe("POST /api/registrations handler", () => {
  it("returns 201 Created with minimal payload and generated reference on valid submission", async () => {
    const { db } = createFakeDb();
    const rateLimiter = new InMemoryRateLimiter();

    const response = await handleRegistrationPost(
      makeJsonRequest(makeValidPayload(), {
        headers: {
          "x-forwarded-for": "203.0.113.10",
          "user-agent": "TestBrowser/1.0",
        },
      }),
      {
        getDb: () => db,
        rateLimiter,
        getEnv: () => makeTestEnv(),
      },
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toContain("no-store");

    const body = (await response.json()) as {
      success: boolean;
      reference: string;
      message: string;
    };

    expect(body.success).toBe(true);
    expect(isValidReferenceCodeFormat(body.reference)).toBe(true);
    expect(body.message).toBe("Your registration has been received.");
    expect(Object.keys(body)).toEqual(["success", "reference", "message"]);
  });

  it("returns 400 Bad Request for invalid JSON, non-JSON content-type, oversized payloads, unexpected fields, and validation errors", async () => {
    const { db } = createFakeDb();
    const rateLimiter = new InMemoryRateLimiter();
    const deps = { getDb: () => db, rateLimiter, getEnv: () => makeTestEnv() };

    const wrongCtRes = await handleRegistrationPost(
      new Request("https://forum.example.ae/api/registrations", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "{}",
      }),
      deps,
    );
    expect(wrongCtRes.status).toBe(400);

    const badJsonRes = await handleRegistrationPost(
      makeJsonRequest(null, { rawText: "{invalid-json" }),
      deps,
    );
    expect(badJsonRes.status).toBe(400);

    const oversizedRes = await handleRegistrationPost(
      makeJsonRequest({ firstName: "A".repeat(MAX_REGISTRATION_BODY_BYTES + 100) }),
      deps,
    );
    expect(oversizedRes.status).toBe(400);

    const unexpectedRes = await handleRegistrationPost(
      makeJsonRequest(makeValidPayload({ status: "approved" })),
      deps,
    );
    expect(unexpectedRes.status).toBe(400);

    const invalidFieldsRes = await handleRegistrationPost(
      makeJsonRequest(makeValidPayload({ email: "bad", privacyConsent: false })),
      deps,
    );
    expect(invalidFieldsRes.status).toBe(400);
    const errBody = (await invalidFieldsRes.json()) as {
      success: boolean;
      fieldErrors: Record<string, string>;
    };
    expect(errBody.success).toBe(false);
    expect(errBody.fieldErrors.email).toBeDefined();
    expect(errBody.fieldErrors.privacyConsent).toBeDefined();
  });

  it("blocks cross-origin browser submissions with 403", async () => {
    const { db } = createFakeDb();
    const response = await handleRegistrationPost(
      makeJsonRequest(makeValidPayload(), {
        headers: {
          origin: "https://evil.example.net",
          host: "forum.example.ae",
        },
      }),
      {
        getDb: () => db,
        rateLimiter: new InMemoryRateLimiter(),
        getEnv: () => makeTestEnv(),
      },
    );

    expect(response.status).toBe(403);
  });

  it("returns 409 Conflict without leaking existing reference, status, or PII on duplicate email", async () => {
    const seenEmails = new Set<string>();
    const { db } = createFakeDb({
      onRegistrationInsert: (values) => {
        const emailNorm = String(values.emailNormalized);
        if (seenEmails.has(emailNorm)) {
          throw Object.assign(new Error("duplicate key value violates unique constraint"), {
            cause: {
              code: "23505",
              constraint_name: EMAIL_UNIQUE_CONSTRAINT,
            },
          });
        }
        seenEmails.add(emailNorm);
      },
    });

    const deps = {
      getDb: () => db,
      rateLimiter: new InMemoryRateLimiter(),
      getEnv: () => makeTestEnv(),
    };

    const first = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), deps);
    expect(first.status).toBe(201);

    const second = await handleRegistrationPost(
      makeJsonRequest(makeValidPayload({ email: "amina.almansoori@example.ae" })),
      deps,
    );
    expect(second.status).toBe(409);

    const body = (await second.json()) as Record<string, unknown>;
    expect(body.success).toBe(false);
    expect(body.reference).toBeUndefined();
    expect(body.status).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("CGF-26-");
    expect(JSON.stringify(body)).not.toContain("amina");
  });

  it("returns 429 Too Many Requests with Retry-After when rate limit is exceeded", async () => {
    const { db } = createFakeDb();
    const rateLimiter = new InMemoryRateLimiter();
    const deps = { getDb: () => db, rateLimiter, getEnv: () => makeTestEnv() };

    for (let i = 0; i < 3; i += 1) {
      const res = await handleRegistrationPost(
        makeJsonRequest(makeValidPayload(), {
          headers: { "x-forwarded-for": `198.51.100.${i + 1}` },
        }),
        deps,
      );
      // 1st succeeds; 2nd & 3rd hit same DB? Here fakeDB has no uniqueness tracker, all 3 succeed within email limit 3
      expect(res.status).toBe(201);
    }

    const throttled = await handleRegistrationPost(
      makeJsonRequest(makeValidPayload(), {
        headers: { "x-forwarded-for": "198.51.100.99" },
      }),
      deps,
    );
    expect(throttled.status).toBe(429);
    expect(Number(throttled.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("returns generic 500 Internal Server Error without leaking database internals", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const unconfiguredRes = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), {
      getDb: () => null,
      rateLimiter: new InMemoryRateLimiter(),
      getEnv: () => makeTestEnv(),
    });
    expect(unconfiguredRes.status).toBe(500);
    const body1 = (await unconfiguredRes.json()) as { success: boolean; error: string };
    expect(body1.success).toBe(false);
    expect(body1.error).not.toMatch(/postgres|DATABASE_URL|select/i);

    const { db: failingDb } = createFakeDb({
      onRegistrationInsert: () => {
        throw new Error("FATAL: password authentication failed for postgres://secret");
      },
    });

    const dbErrRes = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), {
      getDb: () => failingDb,
      rateLimiter: new InMemoryRateLimiter(),
      getEnv: () => makeTestEnv(),
    });
    expect(dbErrRes.status).toBe(500);
    const body2 = (await dbErrRes.json()) as { success: boolean; error: string };
    expect(body2.error).toBe(
      "Unable to process your registration at this time. Please try again later.",
    );
    expect(JSON.stringify(body2)).not.toContain("postgres://");
    expect(JSON.stringify(body2)).not.toContain("password authentication");

    errorSpy.mockRestore();
  });
});

describe("GET /api/registrations/token and mandatory POST token enforcement", () => {
  it("issues a signed token with no-store and security headers", async () => {
    const response = await handleRegistrationTokenGet({
      getEnv: () => makeTestEnv(),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");

    const body = (await response.json()) as { token: string };
    expect(typeof body.token).toBe("string");
    const parts = body.token.split(".");
    expect(parts).toHaveLength(3);
    expect(parts[1]).toMatch(/^[a-f0-9]{32}$/);
    expect(parts[2]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("returns safe generic 500 when FORM_TOKEN_SECRET is missing on token endpoint", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleRegistrationTokenGet({
      getEnv: () => makeTestEnv({ FORM_TOKEN_SECRET: undefined }),
    });

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = (await response.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).not.toMatch(/FORM_TOKEN_SECRET|env/i);

    errorSpy.mockRestore();
  });

  it("rejects missing, invalid, expired, future-issued, and tampered form tokens before DB persistence", async () => {
    let dbCalled = false;
    const { db } = createFakeDb({
      onRegistrationInsert: () => {
        dbCalled = true;
      },
    });
    const deps = {
      getDb: () => db,
      rateLimiter: new InMemoryRateLimiter(),
      getEnv: () => makeTestEnv(),
    };

    const validToken = makeValidFormToken(5000);
    const [ts, nonce, sig] = validToken.split(".");
    const flippedNonce = `${nonce?.[0] === "a" ? "b" : "a"}${nonce?.slice(1)}`;

    const missingPayload = makeValidPayload();
    delete (missingPayload as Record<string, unknown>).formToken;

    const cases = [
      missingPayload,
      makeValidPayload({ formToken: "" }),
      makeValidPayload({ formToken: "malformed-token" }),
      makeValidPayload({ formToken: makeValidFormToken(DEFAULT_MAX_AGE_MS + 60_000) }),
      makeValidPayload({ formToken: makeValidFormToken(-120_000) }), // future-issued
      makeValidPayload({ formToken: `${Number(ts) - 1000}.${nonce}.${sig}` }), // tampered timestamp
      makeValidPayload({ formToken: `${ts}.${flippedNonce}.${sig}` }), // tampered nonce
      makeValidPayload({ formToken: `${ts}.${nonce}.${"0".repeat(64)}` }), // bad signature
    ];

    for (const payload of cases) {
      const res = await handleRegistrationPost(makeJsonRequest(payload), deps);
      expect(res.status).toBe(400);
    }

    expect(dbCalled).toBe(false);
  });

  it("fails closed with 500 in production if FORM_TOKEN_SECRET is missing", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db } = createFakeDb();

    const response = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), {
      getDb: () => db,
      rateLimiter: new InMemoryRateLimiter(),
      getEnv: () => makeTestEnv({ NODE_ENV: "production", FORM_TOKEN_SECRET: undefined }),
    });

    expect(response.status).toBe(500);
    const body = (await response.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).not.toMatch(/FORM_TOKEN_SECRET|env/i);

    errorSpy.mockRestore();
  });
});

describe("safe registration error diagnostics", () => {
  it("logs failure stage and sanitized error/cause codes across rate_limit_ip, rate_limit_email, and registration_persist without exposing PII", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db } = createFakeDb();

    // 1. rate_limit_ip stage failure (production: omits sanitizedDetail)
    const ipFailLimiter = {
      consume: vi.fn().mockRejectedValueOnce(
        Object.assign(new Error("connect timeout"), {
          code: "CONNECT_TIMEOUT",
        }),
      ),
    };
    const res1 = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), {
      getDb: () => db,
      rateLimiter: ipFailLimiter,
      getEnv: () => makeTestEnv({ NODE_ENV: "production" }),
    });
    expect(res1.status).toBe(500);
    expect(await res1.json()).toEqual({
      success: false,
      error: "Unable to process your registration at this time. Please try again later.",
    });

    const log1 = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as {
      meta: Record<string, unknown>;
    };
    expect(log1.meta).toEqual({
      stage: "rate_limit_ip",
      errorName: "Error",
      errorCode: "CONNECT_TIMEOUT",
    });
    expect(log1.meta.sanitizedDetail).toBeUndefined();

    // 2. rate_limit_email stage failure (development: sanitizes URI, params, and emails)
    const emailFailLimiter = {
      consume: vi
        .fn()
        .mockResolvedValueOnce({
          allowed: true,
          limit: 10,
          remaining: 9,
          resetAt: new Date(),
          retryAfterSeconds: 0,
        })
        .mockRejectedValueOnce(
          Object.assign(
            new Error(
              'Failed query: insert into rate_limit_buckets\nparams: ["Amina.AlMansoori@Example.AE"]',
            ),
            {
              cause: Object.assign(
                new Error(
                  "invalid input for Amina.AlMansoori@Example.AE via postgres://user:secret@host/db",
                ),
                { code: "22007" },
              ),
            },
          ),
        ),
    };
    const res2 = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), {
      getDb: () => db,
      rateLimiter: emailFailLimiter,
      getEnv: () => makeTestEnv({ NODE_ENV: "development" }),
    });
    expect(res2.status).toBe(500);

    const log2 = JSON.parse(String(errorSpy.mock.calls[1]?.[0])) as {
      meta: Record<string, unknown>;
    };
    expect(log2.meta.stage).toBe("rate_limit_email");
    expect(log2.meta.causeCode).toBe("22007");
    expect(log2.meta.causeName).toBe("Error");
    expect(String(log2.meta.sanitizedDetail)).not.toContain("Amina.AlMansoori@Example.AE");
    expect(String(log2.meta.sanitizedDetail)).not.toContain("postgres://");
    expect(String(log2.meta.sanitizedDetail)).toContain("[REDACTED_EMAIL]");
    expect(String(log2.meta.sanitizedDetail)).toContain("[REDACTED_URI]");

    // 3. registration_persist stage failure
    const { db: failingDb } = createFakeDb({
      onRegistrationInsert: () => {
        throw Object.assign(new Error("insert error"), {
          cause: Object.assign(new Error("deadlock"), { code: "40P01" }),
        });
      },
    });
    const res3 = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), {
      getDb: () => failingDb,
      rateLimiter: new InMemoryRateLimiter(),
      getEnv: () => makeTestEnv({ NODE_ENV: "production" }),
    });
    expect(res3.status).toBe(500);

    const log3 = JSON.parse(String(errorSpy.mock.calls[2]?.[0])) as {
      meta: Record<string, unknown>;
    };
    expect(log3.meta).toEqual({
      stage: "registration_persist",
      errorName: "Error",
      causeName: "Error",
      causeCode: "40P01",
    });

    errorSpy.mockRestore();
  });

  it("enqueues registration_received outbox job atomically and still returns 201 if post-commit email dispatch fails", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const eventsOrder: string[] = [];

    const { db, insertedOutboxJobs } = createFakeDb({
      onOutboxInsert: () => eventsOrder.push("outbox_enqueued_in_tx"),
    });

    const dispatchOutboxJob = vi.fn(async () => {
      eventsOrder.push("post_commit_dispatch_attempted");
      throw new Error("Simulated Resend outage");
    });

    const res = await handleRegistrationPost(makeJsonRequest(makeValidPayload()), {
      getDb: () => db,
      rateLimiter: new InMemoryRateLimiter(),
      getEnv: () => makeTestEnv(),
      dispatchOutboxJob,
    });

    expect(res.status).toBe(201);
    const json = (await res.json()) as { success: boolean; reference: string };
    expect(json.success).toBe(true);
    expect(isValidReferenceCodeFormat(json.reference)).toBe(true);

    expect(insertedOutboxJobs).toHaveLength(1);
    expect(insertedOutboxJobs[0]).toEqual({
      registrationId: "reg-uuid-1",
      auditLogId: "audit-uuid-1",
      templateKey: "registration_received",
      idempotencyKey: "registration_received:reg-uuid-1",
      status: "pending",
      attemptCount: 0,
      maxAttempts: 5,
    });
    expect(eventsOrder).toEqual([
      "outbox_enqueued_in_tx",
      "post_commit_dispatch_attempted",
    ]);
    expect(dispatchOutboxJob).toHaveBeenCalledWith(
      db,
      "outbox-uuid-1",
      expect.objectContaining({ timeoutMs: 4000 }),
    );

    infoSpy.mockRestore();
    errorSpy.mockRestore();
  });
});
