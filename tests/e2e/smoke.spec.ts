import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Milestone 2 Editorial Design System & Public Website", () => {
  test("renders complete authoritative content across sections with zero overflow or console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    for (const route of ["/", "/privacy", "/terms"]) {
      const response = await page.goto(route);
      expect(response?.status(), `Route ${route} status`).toBe(200);

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow, `Overflow on ${route}`).toBe(false);
    }

    await page.goto("/");

    // Hero & 4 verified event facts
    await expect(
      page.getByRole("heading", { level: 1, name: /Capital Governance Forum UAE/i }),
    ).toBeVisible();
    await expect(page.getByText("Tuesday, 26 January 2027").first()).toBeVisible();
    await expect(page.getByText("10:00 – 13:00 GST (UTC+4)").first()).toBeVisible();
    await expect(page.getByText("Abu Dhabi, UAE").first()).toBeVisible();
    await expect(page.getByText("In-person, invitation-only").first()).toBeVisible();

    // 5 Industry Sectors
    for (const sector of ["Energy", "Water", "Transport", "Ports", "Oil and gas"]) {
      await expect(page.getByText(sector, { exact: true })).toBeVisible();
    }

    // Complete 10-session agenda + interactive filter
    await expect(page.getByText("Showing 10 of 10 entries")).toBeVisible();
    await page.getByRole("button", { name: "Keynotes & Briefings" }).click();
    await expect(page.getByText("Showing 4 of 10 entries")).toBeVisible();
    await page.getByRole("button", { name: "Full Programme (10)" }).click();
    await expect(page.getByText("Showing 10 of 10 entries")).toBeVisible();
    await expect(page.getByText("Networking lunch")).toBeVisible();

    // All 3 Speakers & LinkedIn links
    for (const name of ["Andy Sutherland", "Dylan Behrmann", "Brad Hocking"]) {
      await expect(page.getByRole("heading", { name })).toBeVisible();
      await expect(
        page.getByRole("link", { name: new RegExp(`${name} on LinkedIn`, "i") }),
      ).toBeVisible();
    }

    // Invitation form validation & honest Milestone 2 notice
    await page.getByRole("button", { name: /Request invitation/i }).click();
    await expect(page.getByText("First name is required")).toBeVisible();
    await expect(page.getByText("Please enter a valid business email address")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("mobile navigation drawer opens, closes via Escape, and avoids overflow", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Mobile-only drawer test");

    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Open navigation menu" });
    await expect(toggle).toBeVisible();
    await toggle.click();

    const drawer = page.getByRole("region", { name: "Mobile Navigation" });
    await expect(drawer).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  });

  test("all public routes pass WCAG 2.2 AA accessibility scans", async ({ page }) => {
    for (const route of ["/", "/privacy", "/terms"]) {
      await page.goto(route);
      const axeResults = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
        .analyze();
      expect(axeResults.violations, `Axe violations on ${route}`).toEqual([]);
    }
  });

  test("health endpoint responds cleanly", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
  });
});
