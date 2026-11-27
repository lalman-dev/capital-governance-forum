import { describe, expect, it } from "vitest";
import { getForumContent } from "@/content";

describe("authoritative forum content reconciliation", () => {
  it("validates the complete event content bundle against strict Zod schemas", () => {
    const content = getForumContent();

    expect(content.event.dateDisplay).toBe("Tuesday, 26 January 2027");
    expect(content.event.timeDisplay).toBe("10:00 – 13:00 GST (UTC+4)");
    expect(content.event.locationDisplay).toBe("Abu Dhabi, UAE");
    expect(content.event.formatDisplay).toBe("In-person, invitation-only");

    expect(content.sectors.map((s) => s.name)).toEqual([
      "Energy",
      "Water",
      "Transport",
      "Ports",
      "Oil and gas",
    ]);

    expect(content.workshopMetrics).toHaveLength(3);
    expect(content.takeaways).toHaveLength(4);
    expect(content.agenda).toHaveLength(10);
    expect(content.speakers.map((s) => s.name)).toEqual([
      "Andy Sutherland",
      "Dylan Behrmann",
      "Brad Hocking",
    ]);

    expect(content.sponsor.name).toBe("IFS Copperleaf");
    expect(content.sponsor.websiteUrl).toBe("https://www.copperleaf.com");
    expect(content.event.initiativeOrgName).toBe("Events First Group");
  });

  it("preserves exact speaker attributions and LinkedIn links", () => {
    const content = getForumContent();
    const andy = content.speakers.find((s) => s.id === "andy-sutherland");
    const dylan = content.speakers.find((s) => s.id === "dylan-behrmann");
    const brad = content.speakers.find((s) => s.id === "brad-hocking");

    expect(andy?.jobTitle).toBe("EVP APJMEA");
    expect(andy?.linkedinUrl).toBe("https://www.linkedin.com/in/andrew-sutherland-technology/");
    expect(dylan?.jobTitle).toBe("Sales Director, Middle East");
    expect(dylan?.linkedinUrl).toBe("https://www.linkedin.com/in/dylan-behrmann/");
    expect(brad?.jobTitle).toBe("Director Consulting Delivery, APJMEA");
    expect(brad?.linkedinUrl).toBe("https://www.linkedin.com/in/brad-hocking/");
  });
});
