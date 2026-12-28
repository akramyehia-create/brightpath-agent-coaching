import { addDays, format, isValid, parseISO, startOfWeek } from "date-fns";

export type MetricKey = "aht" | "qa" | "csat" | "tht";

export interface Metric {
  key: MetricKey;
  label: string;
  short: string;
  unit: "sec" | "%" | "/5" | "hrs";
  higherIsBetter: boolean;
  defaultTarget: number;
  /** Share of the composite score. */
  weight: number;
}

// Mirrors the "Targets & Roster" tab of the KPI spreadsheet.
export const METRICS: Metric[] = [
  { key: "aht", label: "Average handle time", short: "AHT", unit: "sec", higherIsBetter: false, defaultTarget: 180, weight: 0.25 },
  { key: "qa", label: "QA score", short: "QA", unit: "%", higherIsBetter: true, defaultTarget: 90, weight: 0.25 },
  { key: "csat", label: "Customer satisfaction", short: "CSAT", unit: "/5", higherIsBetter: true, defaultTarget: 4.6, weight: 0.25 },
  { key: "tht", label: "Total handle time", short: "THT", unit: "hrs", higherIsBetter: false, defaultTarget: 1, weight: 0.25 },
];

export type Rag = "green" | "amber" | "red" | "none";

/** Attainment per KPI is capped at 120%. */
export const ATTAINMENT_CAP = 1.2;
/** A score below 95% of target raises a coaching flag (Red). */
export const COACHING_THRESHOLD = 0.95;

/** Share of target achieved (1 = on target), capped; null when there is nothing to judge. */
export function attainment(
  value: number | null | undefined,
  target: number,
  higherIsBetter: boolean,
): number | null {
  if (value === null || value === undefined || Number.isNaN(value) || target <= 0) return null;
  if (higherIsBetter) return Math.min(value / target, ATTAINMENT_CAP);
  if (value <= 0) return ATTAINMENT_CAP;
  return Math.min(target / value, ATTAINMENT_CAP);
}

/** Green: 100% of target or better. Amber: 95% up to 100%. Red: below 95% (coaching flag). */
export function ragFromAttainment(a: number | null): Rag {
  if (a === null) return "none";
  if (a >= 1 - 1e-9) return "green";
  if (a >= COACHING_THRESHOLD - 1e-9) return "amber";
  return "red";
}

export function ragStatus(
  value: number | null | undefined,
  target: number,
  higherIsBetter: boolean,
): Rag {
  return ragFromAttainment(attainment(value, target, higherIsBetter));
}

/** Weighted "score vs target" over the KPIs that have a value; null when none do. */
export function compositeScore(
  values: Partial<Record<MetricKey, number | null | undefined>> | null | undefined,
  targets: Record<MetricKey, number>,
): number | null {
  let sum = 0;
  let weight = 0;
  for (const m of METRICS) {
    const a = attainment(values?.[m.key], targets[m.key], m.higherIsBetter);
    if (a === null) continue;
    sum += a * m.weight;
    weight += m.weight;
  }
  return weight > 0 ? sum / weight : null;
}

export function formatPercent(share: number | null): string {
  return share === null ? "—" : `${(share * 100).toFixed(1)}%`;
}

export type Targets = Record<MetricKey, number>;

export function resolveTargets(rows: { metric: string; target: number }[]): Targets {
  const out = {} as Targets;
  for (const m of METRICS) {
    const row = rows.find((r) => r.metric === m.key);
    out[m.key] = row ? Number(row.target) : m.defaultTarget;
  }
  return out;
}

export function formatMetric(value: number | null | undefined, metric: Metric): string {
  if (value === null || value === undefined) return "—";
  const n = Number(value);
  if (metric.unit === "sec") return `${Math.round(n)}s`;
  if (metric.unit === "%") return `${n.toFixed(1)}%`;
  if (metric.unit === "/5") return n.toFixed(2);
  return `${n.toFixed(2)}h`;
}

/** Weeks start on Monday. Returns yyyy-MM-dd. */
export function weekStartOf(date: Date): string {
  return format(startOfWeek(date, { weekStartsOn: 1 }), "yyyy-MM-dd");
}

/** Turns any (possibly invalid) yyyy-MM-dd into the Monday of that week; defaults to this week. */
export function resolveWeek(value: string | undefined): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = parseISO(value);
    if (isValid(d)) return weekStartOf(d);
  }
  return weekStartOf(new Date());
}

export function shiftWeek(week: string, weeks: number): string {
  return format(addDays(parseISO(week), weeks * 7), "yyyy-MM-dd");
}

export function formatDate(value: string | null | undefined, pattern = "d MMM yyyy"): string {
  if (!value) return "—";
  const d = parseISO(value);
  return isValid(d) ? format(d, pattern) : "—";
}

export function formatTime(value: string | null | undefined): string {
  return value ? value.slice(0, 5) : "—";
}
