// Pure helpers that turn rows of the KPI spreadsheet into records. Client-safe and unit-tested.
export type Cell = string | number | boolean | null | undefined;

export interface RosterRow {
  emp_id: string;
  name: string;
  team_leader: string;
}

export interface KpiRow {
  emp_id: string;
  week_start: string;
  aht: number | null;
  qa: number | null;
  csat: number | null;
  tickets: number | null;
  coaching_notes: string;
}

const text = (c: Cell) => (c === null || c === undefined ? "" : String(c).trim());

/** "95.1%", "0.951" and 0.951 all become 95.1; "" becomes null. */
export function toNumber(c: Cell, percent = false): number | null {
  const raw = text(c);
  if (raw === "") return null;
  const hadSign = raw.endsWith("%");
  const n = Number(raw.replace(/[%,\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  if (percent && !hadSign && n <= 1.5) return Math.round(n * 1000) / 10;
  return n;
}

export function toIsoDate(c: Cell): string | null {
  const raw = text(c);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (us) return `${us[3]}-${us[1]!.padStart(2, "0")}-${us[2]!.padStart(2, "0")}`;
  return null;
}

export const normalizeName = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");

/** Roster block of the "Targets & Roster" tab: rows under the "Emp ID" header. */
export function parseRoster(rows: Cell[][]): RosterRow[] {
  const start = rows.findIndex((r) => text(r[0]).toLowerCase() === "emp id");
  if (start < 0) return [];
  const out: RosterRow[] = [];
  for (const r of rows.slice(start + 1)) {
    const emp_id = text(r[0]);
    const name = text(r[1]);
    if (!emp_id || !name) continue;
    out.push({ emp_id, name, team_leader: text(r[2]) });
  }
  return out;
}

/** Target block of the "Targets & Roster" tab. */
export function parseTargets(rows: Cell[][]): { metric: string; target: number }[] {
  const names: Record<string, string> = {
    aht: "aht",
    "qa score": "qa",
    csat: "csat",
    "avg message sent": "tickets",
  };
  const out: { metric: string; target: number }[] = [];
  for (const r of rows) {
    const metric = names[text(r[0]).toLowerCase()];
    if (!metric || out.some((o) => o.metric === metric)) continue;
    const target = toNumber(r[3], metric === "qa" || metric === "csat");
    if (target !== null && target > 0) out.push({ metric, target });
  }
  return out;
}

/** A weekly tab or the "Weekly KPI Log": header row first, one row per agent per week. */
export function parseKpiRows(rows: Cell[][]): KpiRow[] {
  const header = (rows[0] ?? []).map((h) => text(h).toLowerCase());
  const col = (test: (h: string) => boolean) => header.findIndex(test);
  const iWeek = col((h) => h === "week start");
  const iEmp = col((h) => h === "emp id");
  const kpi = (name: string) => col((h) => h.startsWith(name) && !h.includes("attainment"));
  const iAht = kpi("aht");
  const iQa = kpi("qa");
  const iCsat = kpi("csat");
  const iMsgs = kpi("avg message sent");
  const iNotes = col((h) => h === "coaching notes");
  if (iWeek < 0 || iEmp < 0) return [];
  const out: KpiRow[] = [];
  for (const r of rows.slice(1)) {
    const emp_id = text(r[iEmp]);
    const week_start = toIsoDate(r[iWeek]);
    if (!emp_id || !week_start) continue;
    const row: KpiRow = {
      emp_id,
      week_start,
      aht: iAht < 0 ? null : toNumber(r[iAht]),
      qa: iQa < 0 ? null : toNumber(r[iQa], true),
      csat: iCsat < 0 ? null : toNumber(r[iCsat], true),
      tickets: iMsgs < 0 ? null : toNumber(r[iMsgs]),
      coaching_notes: iNotes < 0 ? "" : text(r[iNotes]).slice(0, 2000),
    };
    if (row.aht === null && row.qa === null && row.csat === null && row.tickets === null) continue;
    out.push(row);
  }
  return out;
}
