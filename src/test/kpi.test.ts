import { describe, expect, it } from "vitest";
import { METRICS, attainment, compositeScore, ragFromAttainment, ragStatus, resolveTargets, resolveWeek } from "@/lib/kpi";
import { parseKpiRows, parseRoster, parseTargets, toNumber } from "@/lib/sheet-parse";

const targets = resolveTargets([]);

describe("scoring (values from the HexClad KPI spreadsheet)", () => {
  it("uses the sheet's targets", () => {
    expect(targets).toEqual({ aht: 420, qa: 90, csat: 92, tickets: 40 });
    expect(METRICS.reduce((s, m) => s + m.weight, 0)).toBe(1);
  });
  it("computes attainment per KPI, lower-is-better inverted", () => {
    expect(attainment(500, 420, false)).toBeCloseTo(0.84, 3);
    expect(attainment(79.0, 90, true)).toBeCloseTo(0.878, 3);
    expect(attainment(90.0, 92, true)).toBeCloseTo(0.978, 3);
    expect(attainment(9.8, 40, true)).toBeCloseTo(0.245, 3);
  });
  it("caps attainment at 100%", () => {
    expect(attainment(162, 420, false)).toBe(1);
    expect(attainment(46.8, 40, true)).toBe(1);
  });
  it("matches Dec week 4 score vs target", () => {
    expect(compositeScore({ aht: 162, qa: 100, csat: 100, tickets: 9.8 }, targets)).toBeCloseTo(0.81125, 4);
    expect(compositeScore({ aht: 108, qa: 94.9, csat: 100, tickets: 46.8 }, targets)).toBeCloseTo(1.0, 4);
    expect(compositeScore({}, targets)).toBeNull();
  });
});

describe("Red / Amber / Green", () => {
  it("is green at or above target, amber from 95%, red below 95%", () => {
    expect(ragFromAttainment(1)).toBe("green");
    expect(ragFromAttainment(0.975)).toBe("amber");
    expect(ragFromAttainment(0.95)).toBe("amber");
    expect(ragFromAttainment(0.942)).toBe("red");
    expect(ragFromAttainment(null)).toBe("none");
  });
  it("judges single KPIs against their target", () => {
    expect(ragStatus(162, 420, false)).toBe("green");
    expect(ragStatus(430, 420, false)).toBe("amber");
    expect(ragStatus(500, 420, false)).toBe("red");
    expect(ragStatus(null, 420, false)).toBe("none");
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
    expect(toNumber(100, true)).toBe(100);
    expect(toNumber("", true)).toBeNull();
  });
  it("reads KPI rows and skips agents with no numbers yet", () => {
    const rows = parseKpiRows([
      ["Week", "Week Start", "Emp ID", "Agent Name", "Team Leader", "AHT (Sec)", "QA Score", "CSAT", "AVG Message Sent", "AHT Attainment"],
      ["2027-W01", "2026-12-28", "EG168", "Islam Hisham", "Akram Yehia", 162, "100.0%", 100, 9.8, 1.0],
      ["2027-W01", "2026-12-28", "EG0020", "Walid Tarek", "Akram Yehia"],
    ]);
    expect(rows).toEqual([
      { emp_id: "EG168", week_start: "2026-12-28", aht: 162, qa: 100, csat: 100, tickets: 9.8, coaching_notes: "" },
    ]);
  });
  it("reads the roster and targets blocks", () => {
    const tab = [
      ["KPI", "Unit", "Direction", "Target", "Weight"],
      ["AHT", "seconds", "Lower is Better", 420, 0.25],
      ["QA Score", "Percentage", "Higher is Better", 0.9, 0.25],
      ["CSAT", "Score (/5)", "Higher is Better", 92, 0.25],
      ["AVG Message Sent", "Msgs / Attended Day", "Higher is Better", 40, 0.25],
      [],
      ["Emp ID", "Agent Name", "Team Leader", "Status"],
      ["EG168", "Islam Hisham", "Akram Yehia", "Active"],
    ];
    expect(parseTargets(tab)).toEqual([
      { metric: "aht", target: 420 },
      { metric: "qa", target: 90 },
      { metric: "csat", target: 92 },
      { metric: "tickets", target: 40 },
    ]);
    expect(parseRoster(tab)).toEqual([{ emp_id: "EG168", name: "Islam Hisham", team_leader: "Akram Yehia" }]);
  });
});
