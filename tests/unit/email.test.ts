import { afterEach, describe, expect, it, vi } from "vitest";
import {
  sendTransactionalEmail,
  type ResendSendClient,
} from "@/lib/email";
import {
  buildRegistrationReceivedIdempotencyKey,
  buildSeatConfirmedIdempotencyKey,
  escapeHtml,
  REGISTRATION_RECEIVED_SUBJECT,
  renderRegistrationReceivedEmail,
  renderSeatConfirmedEmail,
  SEAT_CONFIRMED_SUBJECT,
} from "@/lib/email/templates";
import { resetServerEnvCacheForTests, type ServerEnv } from "@/lib/env";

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
    RESEND_API_KEY: "re_test_key_1234567890",
    EMAIL_FROM: "forum@example.ae",
    ...overrides,
  };
}

describe("email templates (R11 Phase 3)", () => {
  it("renders registration_received with required disclosures, reference code, and no seat guarantee", () => {
    const rendered = renderRegistrationReceivedEmail({
      firstName: "Amina",
      lastName: "Al Mansoori",
      referenceCode: "CGF-26-8K4P9W2M",
      organization: "Emirates Energy Authority",
    });

    expect(rendered.templateKey).toBe("registration_received");
    expect(rendered.subject).toBe(
      "Registration Received — Capital Governance Forum UAE",
    );
    expect(rendered.subject).toBe(REGISTRATION_RECEIVED_SUBJECT);

    for (const output of [rendered.text, rendered.html]) {
      expect(output).toContain("Amina Al Mansoori");
      expect(output).toContain("CGF-26-8K4P9W2M");
      expect(output).toContain("Emirates Energy Authority");
      expect(output.toLowerCase()).toContain("thank you for your interest");
      expect(output.toLowerCase()).toContain("successfully received");
      expect(output.toLowerCase()).toContain("does not guarantee");
      expect(output.toLowerCase()).toContain("review your registration");
      expect(output.toLowerCase()).toContain("contact");
      expect(output).not.toContain("Your Seat Is Confirmed");
      expect(output.toLowerCase()).not.toContain("your seat is confirmed");
      expect(output.toLowerCase()).not.toContain("emirates palace");
      expect(output.toLowerCase()).not.toContain("st. regis");
      expect(output.toLowerCase()).not.toContain("adnec");
    }
  });

  it("renders seat_confirmed with verified event metadata and no hallucinated venue or speakers", () => {
    const rendered = renderSeatConfirmedEmail({
      firstName: "Tariq",
      lastName: "Al Nahyan",
      referenceCode: "CGF-26-CONFIRM1",
      organization: "Abu Dhabi Capital Holdings",
    });

    expect(rendered.templateKey).toBe("seat_confirmed");
    expect(rendered.subject).toBe(
      "Your Seat Is Confirmed — Capital Governance Forum UAE",
    );
    expect(rendered.subject).toBe(SEAT_CONFIRMED_SUBJECT);

    for (const output of [rendered.text, rendered.html]) {
      expect(output).toContain("Tariq Al Nahyan");
      expect(output).toContain("CGF-26-CONFIRM1");
      expect(output).toContain("Capital Governance Forum UAE");
      expect(output).toContain("Tuesday, 26 January 2027");
      expect(output).toContain("10:00 AM – 1:00 PM GST");
      expect(output).toContain("Abu Dhabi, UAE");
      expect(output.toLowerCase()).toContain("in-person, invitation-only");
      expect(output).toContain("IFS Copperleaf");
      expect(output).toContain("Events First Group");
      expect(output.toLowerCase()).not.toContain("emirates palace");
      expect(output.toLowerCase()).not.toContain("four seasons");
      expect(output.toLowerCase()).not.toContain("adnec");
    }
  });

  it("HTML-escapes all interpolated user fields and builds deterministic idempotency keys", () => {
    const xssPayload = `<script>alert("xss")</script> & 'quoted'/path`;
    expect(escapeHtml(xssPayload)).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;&#x2F;script&gt; &amp; &#39;quoted&#39;&#x2F;path",
    );

    const ack = renderRegistrationReceivedEmail({
      firstName: `Amina <img src=x onerror="alert(1)">`,
      lastName: "O'Connor & Co",
      referenceCode: "CGF-26-<BAD>&1",
      organization: `Capital "Holdings" <script>`,
    });

    expect(ack.html).not.toContain("<script>");
    expect(ack.html).not.toContain("<img src=x");
    expect(ack.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(ack.html).toContain("O&#39;Connor &amp; Co");
    expect(ack.html).toContain("CGF-26-&lt;BAD&gt;&amp;1");

    const conf = renderSeatConfirmedEmail({
      firstName: "<b>Bob</b>",
      lastName: "Smith",
      referenceCode: "CGF-26-OKAY0001",
    });
    expect(conf.html).not.toContain("<b>Bob</b>");
    expect(conf.html).toContain("&lt;b&gt;Bob&lt;&#x2F;b&gt;");

    expect(buildRegistrationReceivedIdempotencyKey("reg-123")).toBe(
      "registration_received:reg-123",
    );
    expect(buildSeatConfirmedIdempotencyKey("reg-123", "audit-456")).toBe(
      "seat_confirmed:reg-123:audit-456",
    );
  });
});

describe("transactional email service (R11 Phase 3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetServerEnvCacheForTests();
  });

  it("degrades gracefully without throwing or faking delivery when credentials are absent", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    resetServerEnvCacheForTests();

    const result = await sendTransactionalEmail({
      to: "delegate@example.com",
      subject: "Test",
      text: "Test",
      html: "<p>Test</p>",
    });

    expect(result.status).toBe("skipped_unconfigured");
  });

  it("sends email cleanly via Resend and forwards deterministic idempotencyKey", async () => {
    const sendSpy = vi.fn(async () => ({
      data: { id: "msg_123456789" },
      error: null,
    }));
    const clientFactory = (): ResendSendClient => ({
      emails: { send: sendSpy },
    });

    const result = await sendTransactionalEmail(
      {
        to: "delegate@institution.ae",
        subject: REGISTRATION_RECEIVED_SUBJECT,
        text: "Received",
        html: "<p>Received</p>",
        idempotencyKey: "registration_received:11111111-1111-4111-8111-111111111111",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: clientFactory,
      },
    );

    expect(result).toEqual({ status: "sent", messageId: "msg_123456789" });
    expect(sendSpy).toHaveBeenCalledWith(
      {
        from: "forum@example.ae",
        to: "delegate@institution.ae",
        subject: REGISTRATION_RECEIVED_SUBJECT,
        text: "Received",
        html: "<p>Received</p>",
      },
      {
        idempotencyKey: "registration_received:11111111-1111-4111-8111-111111111111",
      },
    );
  });

  it("rejects empty provider message id as failed rather than claiming sent", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await sendTransactionalEmail(
      {
        to: "delegate@institution.ae",
        subject: "Subject",
        text: "Body",
        html: "<p>Body</p>",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({
          emails: {
            send: async () => ({ data: {}, error: null }),
          },
        }),
      },
    );

    expect(result).toEqual({
      status: "failed",
      errorCode: "INVALID_PROVIDER_RESPONSE",
      error: "Email provider response omitted message identifier.",
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("handles provider errors cleanly and strips PII and secrets from returned error and logs", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await sendTransactionalEmail(
      {
        to: "sensitive.delegate@institution.ae",
        subject: SEAT_CONFIRMED_SUBJECT,
        text: "Confirmed",
        html: "<p>Confirmed</p>",
        idempotencyKey: "seat_confirmed:reg-1:audit-1",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({
          emails: {
            send: async () => ({
              data: null,
              error: {
                name: "validation_error",
                statusCode: 422,
                message:
                  "Cannot send to sensitive.delegate@institution.ae using key re_secret_abcdef12345",
              },
            }),
          },
        }),
      },
    );

    expect(result.status).toBe("failed");
    if (result.status === "failed") {
      expect(result.errorCode).toBe("PROVIDER_ERROR");
      expect(result.error).not.toContain("sensitive.delegate@institution.ae");
      expect(result.error).not.toContain("re_secret_abcdef12345");
      expect(result.error).toContain("[REDACTED_EMAIL]");
      expect(result.error).toContain("[REDACTED_KEY]");
    }

    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain("sensitive.delegate@institution.ae");
    expect(logged).not.toContain("re_secret_abcdef12345");
  });

  it("times out cleanly within timeoutMs and handles unexpected exceptions safely", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const timeoutResult = await sendTransactionalEmail(
      {
        to: "delegate@institution.ae",
        subject: "Subject",
        text: "Body",
        html: "<p>Body</p>",
        timeoutMs: 60,
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({
          emails: {
            send: () => new Promise(() => {}),
          },
        }),
      },
    );

    expect(timeoutResult).toEqual({
      status: "failed",
      errorCode: "EMAIL_TIMEOUT",
      error: "Email dispatch timed out before provider confirmation.",
    });

    const thrownResult = await sendTransactionalEmail(
      {
        to: "delegate@institution.ae",
        subject: "Subject",
        text: "Body",
        html: "<p>Body</p>",
      },
      {
        getEnv: () => makeTestEnv(),
        createClient: () => ({
          emails: {
            send: async () => {
              throw new Error(
                "Socket error reaching delegate@institution.ae with Bearer secret_token_xyz",
              );
            },
          },
        }),
      },
    );

    expect(thrownResult.status).toBe("failed");
    if (thrownResult.status === "failed") {
      expect(thrownResult.errorCode).toBe("UNEXPECTED_ERROR");
      expect(thrownResult.error).not.toContain("delegate@institution.ae");
      expect(thrownResult.error).not.toContain("secret_token_xyz");
    }

    const invalidPayloadResult = await sendTransactionalEmail(
      {
        to: "not-an-email",
        subject: "Subject",
        text: "Body",
        html: "<p>Body</p>",
      },
      {
        getEnv: () => makeTestEnv(),
      },
    );

    expect(invalidPayloadResult).toEqual({
      status: "failed",
      errorCode: "INVALID_PAYLOAD",
      error: "Transactional email payload failed validation.",
    });

    const allLogs = JSON.stringify(errorSpy.mock.calls);
    expect(allLogs).not.toContain("delegate@institution.ae");
    expect(allLogs).not.toContain("secret_token_xyz");
  });
});
