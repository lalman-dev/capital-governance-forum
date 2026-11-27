import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminUserRow } from "@/db/schema";

const routerReplaceMock = vi.fn();
const routerRefreshMock = vi.fn();
const nextRedirectMock = vi.fn((target: string) => {
  throw new Error(`NEXT_REDIRECT:${target}`);
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: routerReplaceMock,
    refresh: routerRefreshMock,
    push: vi.fn(),
  }),
  redirect: (target: string) => nextRedirectMock(target),
}));

import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { AdminShell } from "@/components/admin/AdminShell";
import { RegistrationDetailClient } from "@/components/admin/RegistrationDetailClient";
import { RegistrationListClient } from "@/components/admin/RegistrationListClient";
import { AdminAuthError } from "@/lib/auth/admin";
import {
  getAuthenticatedViewerIfPresent,
  requireAdminPageSession,
} from "@/lib/auth/admin-page";
import type {
  AdminRegistrationDetail,
  AdminRegistrationListItem,
} from "@/lib/registration/admin-client";

const sampleListItem: AdminRegistrationListItem = {
  id: "33333333-3333-4333-8333-333333333333",
  referenceCode: "CGF-26-8K4P9W2M",
  firstName: "Amina",
  lastName: "Al Mansoori",
  fullName: "Amina Al Mansoori",
  email: "amina@institution.ae",
  organization: "Emirates Energy Authority",
  jobTitle: "Chief Investment Officer",
  country: "United Arab Emirates",
  industry: "Energy & Utilities",
  status: "pending_review",
  reviewedByAdminId: null,
  reviewedAt: null,
  createdAt: "2026-11-26T10:00:00.000Z",
  updatedAt: "2026-11-26T10:00:00.000Z",
};

const sampleDetail: AdminRegistrationDetail = {
  ...sampleListItem,
  phoneCountryCode: "+971",
  phone: "50 123 4567",
  formattedPhone: "+971 50 123 4567",
  allowedNextStatuses: ["approved", "declined"],
  privacyConsent: true,
  privacyPolicyVersion: "v1.0",
  consentRecordedAt: "2026-11-26T10:00:00.000Z",
  internalNotes: "Initial screening note",
};

function makeJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Admin UI (R10.5)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    routerReplaceMock.mockReset();
    routerRefreshMock.mockReset();
    nextRedirectMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("server-side page session guards", () => {
    it("redirects unauthenticated or forbidden sessions to /admin/login and strips non-public fields", async () => {
      await expect(
        requireAdminPageSession(async () => {
          throw new AdminAuthError("UNAUTHENTICATED", "Auth required");
        }),
      ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

      await expect(
        requireAdminPageSession(async () => {
          throw new AdminAuthError("FORBIDDEN", "Not an admin");
        }),
      ).rejects.toThrow("NEXT_REDIRECT:/admin/login");

      const unavailable = await requireAdminPageSession(async () => {
        throw new AdminAuthError("DB_UNAVAILABLE", "DB down");
      });
      expect(unavailable.status).toBe("unavailable");

      const adminRow: AdminUserRow = {
        id: "11111111-1111-4111-8111-111111111111",
        email: "reviewer@forum.example.ae",
        fullName: "Panel Reviewer",
        role: "reviewer",
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const authed = await requireAdminPageSession(async () => ({
        authUserId: adminRow.id,
        adminUser: adminRow,
      }));
      expect(authed).toEqual({
        status: "authenticated",
        viewer: {
          fullName: "Panel Reviewer",
          email: "reviewer@forum.example.ae",
          role: "reviewer",
        },
      });

      expect(
        await getAuthenticatedViewerIfPresent(async () => {
          throw new AdminAuthError("UNAUTHENTICATED", "No session");
        }),
      ).toBeNull();
    });
  });

  describe("AdminLoginForm", () => {
    it("validates fields, toggles password visibility, and redirects on login without storing tokens", async () => {
      const fetchMock = vi.fn(async () =>
        makeJsonResponse({ success: true }, 200),
      );
      vi.stubGlobal("fetch", fetchMock);

      render(<AdminLoginForm />);

      const emailInput = screen.getByLabelText(/Administrator email/i);
      const passwordInput = screen.getByLabelText(/^Password$/i);
      const toggleBtn = screen.getByRole("button", { name: /Show password/i });

      expect(passwordInput).toHaveAttribute("type", "password");
      expect(toggleBtn).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(toggleBtn);
      expect(passwordInput).toHaveAttribute("type", "text");
      expect(toggleBtn).toHaveAttribute("aria-pressed", "true");

      // Invalid submission triggers client validation before fetch
      fireEvent.change(emailInput, { target: { value: "invalid-email" } });
      fireEvent.change(passwordInput, { target: { value: "short" } });
      fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

      expect(
        screen.getByText(/Please enter a valid administrator email address/i),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Password must be at least 8 characters/i),
      ).toBeInTheDocument();
      expect(emailInput).toHaveAttribute("aria-invalid", "true");
      expect(fetchMock).not.toHaveBeenCalled();

      // Valid submission
      fireEvent.change(emailInput, {
        target: { value: "Admin@Forum.Example.AE " },
      });
      fireEvent.change(passwordInput, {
        target: { value: "ValidPassword123!" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

      await waitFor(() => {
        expect(routerReplaceMock).toHaveBeenCalledWith("/admin/registrations");
      });

      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/auth/login",
        expect.objectContaining({
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
        }),
      );
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    });

    it("surfaces server authentication failures cleanly in an alert banner", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          makeJsonResponse(
            { success: false, error: "Invalid email or password." },
            401,
          ),
        ),
      );

      render(<AdminLoginForm />);

      fireEvent.change(screen.getByLabelText(/Administrator email/i), {
        target: { value: "admin@forum.example.ae" },
      });
      fireEvent.change(screen.getByLabelText(/^Password$/i), {
        target: { value: "WrongPassword123!" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Invalid email or password.",
        );
      });
      expect(routerReplaceMock).not.toHaveBeenCalled();
    });
  });

  describe("AdminShell logout and navigation", () => {
    it("displays verified admin identity and logs out via POST /api/admin/auth/logout", async () => {
      const fetchMock = vi.fn(async () =>
        makeJsonResponse({ success: true, message: "Signed out." }, 200),
      );
      vi.stubGlobal("fetch", fetchMock);

      render(
        <AdminShell
          viewer={{
            fullName: "Forum Director",
            email: "director@forum.example.ae",
            role: "super_admin",
          }}
          activeNav="registrations"
        >
          <div>Child content</div>
        </AdminShell>,
      );

      expect(
        screen.getByRole("navigation", { name: /Admin navigation/i }),
      ).toBeInTheDocument();
      expect(screen.getByText("Forum Director")).toBeInTheDocument();
      expect(screen.getByText("Super Admin")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Sign out/i }));

      await waitFor(() => {
        expect(routerReplaceMock).toHaveBeenCalledWith("/admin/login");
      });
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/auth/logout",
        expect.objectContaining({
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
        }),
      );
    });
  });

  describe("RegistrationListClient", () => {
    it("loads list items, hides Export CSV from reviewers, supports filtering, search, pagination, empty and retry states", async () => {
      let attempt = 0;
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        attempt += 1;

        if (attempt === 1) {
          return makeJsonResponse(
            { success: false, error: "Temporary list outage." },
            500,
          );
        }

        if (url.includes("status=approved")) {
          return makeJsonResponse({
            success: true,
            data: [],
            pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 0 },
            filters: {
              status: "approved",
              search: null,
              sortBy: "createdAt",
              sortOrder: "desc",
            },
          });
        }

        return makeJsonResponse({
          success: true,
          data: [sampleListItem],
          pagination: { page: 1, pageSize: 25, totalItems: 30, totalPages: 2 },
          filters: {
            status: null,
            search: null,
            sortBy: "createdAt",
            sortOrder: "desc",
          },
        });
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <RegistrationListClient viewerRole="reviewer" searchDebounceMs={10} />,
      );

      // Export UI must never be rendered for reviewer
      expect(
        screen.queryByRole("button", { name: /Export CSV/i }),
      ).not.toBeInTheDocument();

      // Error + retry
      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Temporary list outage.",
        );
      });
      fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

      await waitFor(() => {
        expect(screen.getAllByText("CGF-26-8K4P9W2M").length).toBeGreaterThan(0);
      });

      // Pagination Next enabled when totalPages=2
      fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining("page=2"),
          expect.anything(),
        );
      });

      // Status filter triggers empty state + clear filters
      fireEvent.change(screen.getByLabelText(/^Status$/i), {
        target: { value: "approved" },
      });
      await waitFor(() => {
        expect(screen.getByText(/No matching registrations/i)).toBeInTheDocument();
      });

      // Debounced search
      fireEvent.change(screen.getByLabelText(/^Search$/i), {
        target: { value: "Emirates" },
      });
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining("search=Emirates"),
          expect.anything(),
        );
      });
    });

    it("prevents stale earlier responses from overwriting newer search results and exposes CSV export to super_admin", async () => {
      let resolveSlowFirst!: (res: Response) => void;
      const slowFirstPromise = new Promise<Response>((resolve) => {
        resolveSlowFirst = resolve;
      });

      const createObjectUrlSpy = vi
        .spyOn(URL, "createObjectURL")
        .mockReturnValue("blob:test-url");
      const revokeObjectUrlSpy = vi
        .spyOn(URL, "revokeObjectURL")
        .mockImplementation(() => {});
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

      const newerRow: AdminRegistrationListItem = {
        ...sampleListItem,
        id: "55555555-5555-4555-8555-555555555555",
        referenceCode: "CGF-26-NEWEST01",
        fullName: "Tariq Al Nahyan",
      };

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith("/api/admin/registrations/export")) {
          return new Response('"Reference Code"\r\n"CGF-26-NEWEST01"', {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition":
                'attachment; filename="cgf-registrations-export-2026-11-27.csv"',
              "X-Export-Row-Count": "1",
              "X-Export-Has-More": "false",
            },
          });
        }
        if (!url.includes("status=declined")) {
          return slowFirstPromise;
        }
        return makeJsonResponse({
          success: true,
          data: [newerRow],
          pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          filters: {
            status: "declined",
            search: null,
            sortBy: "createdAt",
            sortOrder: "desc",
          },
        });
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <RegistrationListClient viewerRole="super_admin" searchDebounceMs={10} />,
      );

      // Export CSV button visible for super_admin
      const exportBtn = screen.getByRole("button", { name: /Export CSV/i });

      // Trigger newer filter before initial slow request finishes
      fireEvent.change(screen.getByLabelText(/^Status$/i), {
        target: { value: "declined" },
      });

      await waitFor(() => {
        expect(screen.getAllByText("CGF-26-NEWEST01").length).toBeGreaterThan(0);
      });

      // Now resolve slow first request and confirm it does NOT overwrite newer result
      resolveSlowFirst(
        makeJsonResponse({
          success: true,
          data: [sampleListItem],
          pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
          filters: {
            status: null,
            search: null,
            sortBy: "createdAt",
            sortOrder: "desc",
          },
        }),
      );

      await waitFor(() => {
        expect(screen.queryByText("CGF-26-8K4P9W2M")).not.toBeInTheDocument();
        expect(screen.getAllByText("CGF-26-NEWEST01").length).toBeGreaterThan(0);
      });

      // Trigger CSV export respecting active filter
      fireEvent.click(exportBtn);
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          "/api/admin/registrations/export?status=declined",
          expect.objectContaining({ method: "GET", credentials: "same-origin" }),
        );
      });
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:test-url");
      expect(screen.getByRole("status")).toHaveTextContent(
        "Downloaded 1 registration.",
      );
    });
  });

  describe("RegistrationDetailClient", () => {
    it("loads registration detail & audit history, requires confirmation before Approve, and updates state", async () => {
      const updatedDetail: AdminRegistrationDetail = {
        ...sampleDetail,
        status: "approved",
        allowedNextStatuses: ["declined"],
        internalNotes: "Verified board seat.",
      };

      const fetchMock = vi.fn(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url === `/api/admin/registrations/${sampleDetail.id}` && (!init?.method || init.method === "GET")) {
            return makeJsonResponse({
              success: true,
              data: {
                registration: fetchMock.mock.calls.length <= 1 ? sampleDetail : updatedDetail,
                auditLogs: [
                  {
                    id: "44444444-4444-4444-8444-444444444444",
                    actorAdminId: null,
                    actorType: "applicant",
                    action: "registration_submitted",
                    previousStatus: null,
                    newStatus: "pending_review",
                    metadata: { source: "public_api" },
                    createdAt: "2026-11-26T10:00:00.000Z",
                  },
                ],
              },
            });
          }
          if (url === `/api/admin/registrations/${sampleDetail.id}/status` && init?.method === "PATCH") {
            return makeJsonResponse({
              success: true,
              data: { registration: updatedDetail },
            });
          }
          throw new Error(`Unexpected fetch: ${url}`);
        },
      );
      vi.stubGlobal("fetch", fetchMock);

      render(<RegistrationDetailClient registrationId={sampleDetail.id} />);

      await waitFor(() => {
        expect(screen.getByText("Amina Al Mansoori")).toBeInTheDocument();
      });
      expect(screen.getByText("+971 50 123 4567")).toBeInTheDocument();
      expect(screen.getByText(/registration submitted/i)).toBeInTheDocument();

      // Update notes & click Approve -> opens confirmation, does not PATCH yet
      fireEvent.change(screen.getByLabelText(/Internal review notes/i), {
        target: { value: "Verified board seat." },
      });
      fireEvent.click(screen.getByRole("button", { name: /^Approve$/i }));

      expect(
        screen.getByText(/Confirm approval for Amina Al Mansoori/i),
      ).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Confirm triggers PATCH
      fireEvent.click(screen.getByRole("button", { name: /Confirm approval/i }));

      await waitFor(() => {
        expect(screen.getByRole("status")).toHaveTextContent(
          "Registration updated to Approved.",
        );
      });

      const patchCall = fetchMock.mock.calls[1];
      expect(patchCall?.[0]).toBe(
        `/api/admin/registrations/${sampleDetail.id}/status`,
      );
      expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
        status: "approved",
        internalNotes: "Verified board seat.",
      });

      // After becoming approved, Approve button is no longer shown while Decline remains available
      expect(
        screen.queryByRole("button", { name: /^Approve$/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /^Decline$/i }),
      ).toBeInTheDocument();
    });

    it("surfaces HTTP 409 concurrency conflicts clearly and offers record reload", async () => {
      const fetchMock = vi.fn(
        async (_input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "PATCH") {
            return makeJsonResponse(
              {
                success: false,
                error:
                  "Registration status changed concurrently; please refresh and retry.",
              },
              409,
            );
          }
          return makeJsonResponse({
            success: true,
            data: { registration: sampleDetail, auditLogs: [] },
          });
        },
      );
      vi.stubGlobal("fetch", fetchMock);

      render(<RegistrationDetailClient registrationId={sampleDetail.id} />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /^Decline$/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole("button", { name: /^Decline$/i }));
      fireEvent.click(screen.getByRole("button", { name: /Confirm decline/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Registration status changed concurrently; please refresh and retry.",
        );
      });
      expect(
        screen.getByRole("button", { name: /Reload latest record/i }),
      ).toBeInTheDocument();
    });
  });
});
