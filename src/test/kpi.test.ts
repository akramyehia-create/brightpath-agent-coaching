import { describe, expect, it } from "vitest";
import { METRICS, attainment, compositeScore, ragFromAttainment, ragStatus, resolveTargets, resolveWeek } from "@/lib/kpi";
import { parseKpiRows, parseRoster, parseTargets, toNumber } from "@/lib/sheet-parse";

const targets = resolveTargets([]);

describe("scoring (values from the KPI spreadsheet)", () => {
  it("uses the sheet's targets", () => {
    expect(targets).toEqual({ aht: 180, qa: 90, csat: 4.6, tht: 1 });
    expect(METRICS.reduce((s, m) => s + m.weight, 0)).toBe(1);
  });
  it("computes attainment per KPI, lower-is-better inverted", () => {
    expect(attainment(206, 180, false)).toBeCloseTo(0.874, 3);
    expect(attainment(95.1, 90, true)).toBeCloseTo(1.057, 3);
    expect(attainment(4.88, 4.6, true)).toBeCloseTo(1.061, 3);
    expect(attainment(1.1, 1, false)).toBeCloseTo(0.909, 3);
  });
  it("caps attainment at 120%", () => {
    expect(attainment(143, 180, false)).toBe(1.2);
    expect(attainment(0.8, 1, false)).toBe(1.2);
  });
  it("matches the sheet's score vs target", () => {
    expect(compositeScore({ aht: 206, qa: 95.1, csat: 4.88, tht: 1.1 }, targets)).toBeCloseTo(0.975, 3);
    expect(compositeScore({ aht: 143, qa: 95.6, csat: 4.75, tht: 0.8 }, targets)).toBeCloseTo(1.124, 3);
    expect(compositeScore({}, targets)).toBeNull();
  });
});

describe("Red / Amber / Green", () => {
  it("is green at or above target, amber from 95%, red below 95%", () => {
    expect(ragFromAttainment(1.02)).toBe("green");
    expect(ragFromAttainment(1)).toBe("green");
    expect(ragFromAttainment(0.975)).toBe("amber");
    expect(ragFromAttainment(0.95)).toBe("amber");
    expect(ragFromAttainment(0.942)).toBe("red");
    expect(ragFromAttainment(null)).toBe("none");
  });
  it("judges single KPIs against their target", () => {
    expect(ragStatus(170, 180, false)).toBe("green");
    expect(ragStatus(185, 180, false)).toBe("amber");
    expect(ragStatus(249, 180, false)).toBe("red");
    expect(ragStatus(null, 180, false)).toBe("none");
  });
});

describe("resolveWeek", () => {
  it("snaps any day to the Monday of its week", () => {
    expect(resolveWeek("2026-12-30")).toBe("2026-12-28");
    expect(resolveWeek("2026-12-27")).toBe("2026-12-21");
  });
});

describe("spreadsheet parsing", () => {
  it("reads percentages as percent numbers", () => {
    expect(toNumber(0.951, true)).toBe(95.1);
    expect(toNumber("90.0%", true)).toBe(90);
    expect(toNumber("", true)).toBeNull();
  });
  it("reads KPI rows and skips agents with no numbers yet", () => {
    const rows = parseKpiRows([
      ["Week", "Week Start", "Emp ID", "Agent Name", "Team Leader", "AHT (Sec)", "QA Score", "CSAT", "THT (Hrs)", "AHT Attainment"],
      ["2026-W52", "2026-12-21", "EG168", "Islam Hisham", "Akram Yehia", 206, 0.951, 4.88, 1.1, 0.874],
      ["2027-W01", "2026-12-28", "EG176", "Fady Amir", "Akram Yehia"],
    ]);
    expect(rows).toEqual([
      { emp_id: "EG168", week_start: "2026-12-21", aht: 206, qa: 95.1, csat: 4.88, tht: 1.1, coaching_notes: "" },
    ]);
  });
  it("reads the roster and targets blocks", () => {
    const tab = [
      ["KPI", "Unit", "Direction", "Target", "Weight"],
      ["AHT", "Seconds", "Lower is Better", 180, 0.25],
      ["QA Score", "Percentage", "Higher is Better", 0.9, 0.25],
      [],
      ["Emp ID", "Agent Name", "Team Leader", "Status"],
      ["EG168", "Islam Hisham", "Akram Yehia", "Active"],
    ];
    expect(parseTargets(tab)).toEqual([
      { metric: "aht", target: 180 },
      { metric: "qa", target: 90 },
    ]);
    expect(parseRoster(tab)).toEqual([{ emp_id: "EG168", name: "Islam Hisham", team_leader: "Akram Yehia" }]);
  });
});
