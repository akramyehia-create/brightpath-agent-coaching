import { describe, expect, it } from "vitest";
import { ragStatus, resolveWeek, worstStatus } from "@/lib/kpi";

describe("ragStatus", () => {
  it("is green on or above target when higher is better", () => {
    expect(ragStatus(90, 90, true)).toBe("green");
    expect(ragStatus(96, 90, true)).toBe("green");
  });
  it("is amber within 10% of target and red beyond it", () => {
    expect(ragStatus(81, 90, true)).toBe("amber");
    expect(ragStatus(63, 70, true)).toBe("amber");
    expect(ragStatus(80.9, 90, true)).toBe("red");
  });
  it("treats lower as better for handle time", () => {
    expect(ragStatus(7.5, 8, false)).toBe("green");
    expect(ragStatus(8.8, 8, false)).toBe("amber");
    expect(ragStatus(9, 8, false)).toBe("red");
  });
  it("has no status without a value", () => {
    expect(ragStatus(null, 90, true)).toBe("none");
  });
});

describe("worstStatus", () => {
  it("takes the worst entered metric", () => {
    expect(worstStatus(["green", "none", "amber"])).toBe("amber");
    expect(worstStatus(["green", "red", "amber"])).toBe("red");
    expect(worstStatus(["none", "none"])).toBe("none");
  });
});

describe("resolveWeek", () => {
  it("snaps any day to the Monday of its week", () => {
    expect(resolveWeek("2026-12-30")).toBe("2026-12-28");
    expect(resolveWeek("2026-12-27")).toBe("2026-12-21");
  });
});
