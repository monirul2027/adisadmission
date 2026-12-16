import { describe, expect, it } from "vitest";
import { formatISODate } from "@/lib/date-entry";

describe("formatISODate (Admission Date display)", () => {
  it("shows a stored date as DD/MM/YYYY with no day shift", () => {
    expect(formatISODate("2026-12-17")).toBe("17/12/2026");
    expect(formatISODate("2027-01-01")).toBe("01/01/2027");
  });
  it("shows a dash for a missing or malformed date", () => {
    expect(formatISODate(null)).toBe("—");
    expect(formatISODate(undefined)).toBe("—");
    expect(formatISODate("17/12/2026")).toBe("—");
  });
});
