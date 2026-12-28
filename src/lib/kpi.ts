import { addDays, format, isValid, parseISO, startOfWeek } from "date-fns";

export type MetricKey = "csat" | "aht" | "fcr" | "qa" | "tickets" | "adherence";

export interface Metric {
  key: MetricKey;
  label: string;
  short: string;
  unit: "%" | "min" | "";
  higherIsBetter: boolean;
  defaultTarget: number;
}

export const METRICS: Metric[] = [
  { key: "csat", label: "Customer satisfaction", short: "CSAT", unit: "%", higherIsBetter: true, defaultTarget: 90 },
  { key: "aht", label: "Average handle time", short: "AHT", unit: "min", higherIsBetter: false, defaultTarget: 8 },
  { key: "fcr", label: "First-contact resolution", short: "FCR", unit: "%", higherIsBetter: true, defaultTarget: 75 },
  { key: "qa", label: "Quality score", short: "QA", unit: "%", higherIsBetter: true, defaultTarget: 90 },
  { key: "tickets", label: "Tickets solved", short: "Tickets", unit: "", higherIsBetter: true, defaultTarget: 120 },
  { key: "adherence", label: "Schedule adherence", short: "Adherence", unit: "%", higherIsBetter: true, defaultTarget: 95 },
];

export type Rag = "green" | "amber" | "red" | "none";

/** How far off target (as a share of the target) still counts as Amber. */
export const AMBER_TOLERANCE = 0.1;

/**
 * Green: on or better than target. Amber: missed by up to 10% of the target.
 * Red: missed by more than 10%. "none" when there is no value to judge.
 */
export function ragStatus(
  value: number | null | undefined,
  target: number,
  higherIsBetter: boolean,
): Rag {
  if (value === null || value === undefined || Number.isNaN(value) || target <= 0) return "none";
  const gap = higherIsBetter ? (target - value) / target : (value - target) / target;
  if (gap <= 0) return "green";
  if (gap <= AMBER_TOLERANCE + 1e-9) return "amber";
  return "red";
}

const RANK: Record<Rag, number> = { none: 0, green: 1, amber: 2, red: 3 };

/** The overall status is the worst status among the metrics that have a value. */
export function worstStatus(statuses: Rag[]): Rag {
  let worst: Rag = "none";
  for (const s of statuses) if (RANK[s] > RANK[worst]) worst = s;
  return worst;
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
  const n = Math.round(Number(value) * 10) / 10;
  if (metric.unit === "%") return `${n}%`;
  if (metric.unit === "min") return `${n} min`;
  return String(n);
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
