import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InvitationForm } from "@/components/sections/InvitationForm";

const SAMPLE_TOKEN = "1700000000000." + "a".repeat(32) + "." + "b".repeat(64);

function mockTokenSuccess(token = SAMPLE_TOKEN) {
  return new Response(JSON.stringify({ token }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

async function fillValidForm() {
  fireEvent.change(screen.getByLabelText(/First name/i), { target: { value: "Amina" } });
  fireEvent.change(screen.getByLabelText(/Last name/i), { target: { value: "Al Mansoori" } });
  fireEvent.change(screen.getByLabelText(/Business email/i), {
    target: { value: "amina@example.test" },
  });
  fireEvent.change(screen.getByLabelText(/Job title/i), { target: { value: "CFO" } });
  fireEvent.change(screen.getByLabelText(/Company \/ Organization/i), {
    target: { value: "Emirates Grid" },
  });
  fireEvent.change(screen.getByLabelText(/Phone number/i), { target: { value: "50 123 4567" } });
  fireEvent.change(screen.getByLabelText(/Country \*/i), {
    target: { value: "United Arab Emirates" },
  });
  fireEvent.change(screen.getByLabelText(/Industry/i), {
    target: { value: "Energy & Utilities" },
  });
  fireEvent.click(screen.getByRole("checkbox"));
}

describe("InvitationForm API integration", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("fetches a signed token once on mount, keeps it out of storage/DOM, and submits without re-fetching token", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/registrations/token" && (!init?.method || init.method === "GET")) {
        return mockTokenSuccess();
      }
      if (url === "/api/registrations" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            success: true,
            reference: "CGF-26-8K4P9W2M",
            message: "Your registration has been received.",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitationForm consentText="I agree to be contacted." submitLabel="Request invitation" />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/registrations/token",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.body.textContent).not.toContain(SAMPLE_TOKEN);

    await fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: /Request invitation/i }));

    await waitFor(() => {
      expect(screen.getByText("CGF-26-8K4P9W2M")).toBeInTheDocument();
    });

    expect(screen.getByText("Your registration has been received.")).toBeInTheDocument();
    // Only 1 GET token call (on mount) and 1 POST registration call (never fetched token at submit)
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const postCall = fetchMock.mock.calls[1];
    expect(postCall?.[0]).toBe("/api/registrations");
    const sentBody = JSON.parse(String(postCall?.[1]?.body)) as Record<string, unknown>;
    expect(sentBody).toEqual({
      firstName: "Amina",
      lastName: "Al Mansoori",
      email: "amina@example.test",
      jobTitle: "CFO",
      organization: "Emirates Grid",
      phoneCountryCode: "+971",
      phone: "50 123 4567",
      country: "United Arab Emirates",
      industry: "Energy & Utilities",
      privacyConsent: true,
      website: "",
      formToken: SAMPLE_TOKEN,
    });
  });

  it("prevents double submission while request is in flight", async () => {
    let resolvePost!: (res: Response) => void;
    const postPromise = new Promise<Response>((resolve) => {
      resolvePost = resolve;
    });

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/registrations/token") return Promise.resolve(mockTokenSuccess());
      return postPromise;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitationForm consentText="I agree." submitLabel="Request invitation" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await fillValidForm();
    const submitBtn = screen.getByRole("button", { name: /Request invitation/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Submitting request/i })).toBeDisabled();
    });

    fireEvent.submit(submitBtn.closest("form")!);
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === "/api/registrations")).toHaveLength(1);

    resolvePost(
      new Response(
        JSON.stringify({
          success: true,
          reference: "CGF-26-9M2P4K8W",
          message: "Your registration has been received.",
        }),
        { status: 201 },
      ),
    );

    await waitFor(() => {
      expect(screen.getByText("CGF-26-9M2P4K8W")).toBeInTheDocument();
    });
  });

  it("handles token initialization failure gracefully without posting and allows manual refresh", async () => {
    let shouldFailToken = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/registrations/token") {
        if (shouldFailToken) {
          return new Response(JSON.stringify({ error: "unavailable" }), { status: 500 });
        }
        return mockTokenSuccess();
      }
      throw new Error("Should not call POST when no token is ready");
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitationForm consentText="I agree." submitLabel="Request invitation" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: /Request invitation/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/could not verify your form session/i);
    });
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === "/api/registrations")).toHaveLength(0);

    shouldFailToken = false;
    fireEvent.click(screen.getByRole("button", { name: /Refresh form session/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("preserves form inputs and surfaces clear messages on 409 duplicate, 429 rate-limit, 500, and network error", async () => {
    let nextPostBehavior: () => Promise<Response> = async () =>
      new Response(JSON.stringify({ success: false, error: "duplicate" }), { status: 409 });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/registrations/token") return mockTokenSuccess();
      return nextPostBehavior();
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitationForm consentText="I agree." submitLabel="Request invitation" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: /Request invitation/i }));

    // 409 duplicate
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/already been submitted/i);
    });
    expect(screen.getByLabelText(/First name/i)).toHaveValue("Amina");
    expect(screen.getByLabelText(/Business email/i)).toHaveAttribute("aria-invalid", "true");

    // 429 rate limit
    nextPostBehavior = async () =>
      new Response(JSON.stringify({ success: false }), {
        status: 429,
        headers: { "Retry-After": "120" },
      });
    fireEvent.change(screen.getByLabelText(/Business email/i), {
      target: { value: "other@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Request invitation/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Too many submission attempts/i);
    });
    expect(screen.getByLabelText(/Company \/ Organization/i)).toHaveValue("Emirates Grid");

    // 500 server failure
    nextPostBehavior = async () => new Response(JSON.stringify({ success: false }), { status: 500 });
    fireEvent.click(screen.getByRole("button", { name: /Request invitation/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/temporary server issue/i);
    });

    // Network failure
    nextPostBehavior = async () => {
      throw new TypeError("Failed to fetch");
    };
    fireEvent.click(screen.getByRole("button", { name: /Request invitation/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Unable to reach the server/i);
    });
    expect(screen.getByLabelText(/First name/i)).toHaveValue("Amina");
  });

  it("never shows fabricated success if 201 omits reference", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/registrations/token") return mockTokenSuccess();
      return new Response(JSON.stringify({ success: true }), { status: 201 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitationForm consentText="I agree." submitLabel="Request invitation" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: /Request invitation/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/temporary server issue/i);
    });
    expect(screen.queryByText(/Registration reference/i)).not.toBeInTheDocument();
  });
});
