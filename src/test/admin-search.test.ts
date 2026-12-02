import { describe, expect, it } from "vitest";
import { matchesSearch } from "@/lib/admin-search";

describe("admin table search", () => {
  it("matches everything when the search box is empty", () => {
    expect(matchesSearch("", "Ayesha Islam", "Md Karim", "ADIS-2027-01")).toBe(true);
    expect(matchesSearch("   ", "Ayesha Islam", "Md Karim", "ADIS-2027-01")).toBe(true);
  });

  it("matches student name, father's name and application number case-insensitively", () => {
    expect(matchesSearch("ayesha", "Ayesha Islam", "Md Karim", "ADIS-2027-01")).toBe(true);
    expect(matchesSearch("KARIM", "Ayesha Islam", "Md Karim", "ADIS-2027-01")).toBe(true);
    expect(matchesSearch("adis-2027-01", "Ayesha Islam", "Md Karim", "ADIS-2027-01")).toBe(true);
  });

  it("does not match unrelated text", () => {
    expect(matchesSearch("xyz", "Ayesha Islam", "Md Karim", "ADIS-2027-01")).toBe(false);
  });

  it("tolerates missing values", () => {
    expect(matchesSearch("karim", null, undefined, "ADIS-2027-01")).toBe(false);
    expect(matchesSearch("karim", "Ayesha", "Md Karim", null)).toBe(true);
  });
});
