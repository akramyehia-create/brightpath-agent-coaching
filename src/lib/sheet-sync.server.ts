import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizeName, parseKpiRows, parseRoster, parseTargets, type Cell, type KpiRow } from "./sheet-parse";

// The team's "HexClad Weekly KPI Tracker" Google Sheet.
const SPREADSHEET_ID = "1h8xQG7MKDXmgddBREUd1m_opnQRbky5O7943QnPVb4o";
const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_sheets/v4";
const ROSTER_TAB = "Targets & Roster";
const LOG_TAB = "Weekly KPI Log";

export interface SyncStatus {
  lastSyncedAt: string | null;
  lastChangedAt: string | null;
  lastError: string | null;
}

const syncStatus: SyncStatus = {
  lastSyncedAt: null,
  lastChangedAt: null,
  lastError: null,
};

export function getStoredSyncStatus(): SyncStatus {
  return { ...syncStatus };
}

async function gateway(path: string): Promise<unknown> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const sheetsKey = process.env["GOOGLE_SHEETS_API_KEY"];
  if (!lovableKey || !sheetsKey) throw new Error("The Google Sheets connection is not set up.");
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": sheetsKey },
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Google Sheets request failed [${response.status}]: ${body}`);
    throw new Error(`Couldn't read the spreadsheet (error ${response.status}).`);
  }
  return response.json();
}

/** Reads the roster/targets tab plus every KPI tab ("Weekly KPI Log" and any "*week*" tab). */
export async function readKpiSheet(): Promise<{ roster: Cell[][]; kpiTabs: Cell[][][] }> {
  const meta = (await gateway(`/spreadsheets/${SPREADSHEET_ID}?fields=sheets.properties.title`)) as {
    sheets?: { properties?: { title?: string } }[];
  };
  const titles = (meta.sheets ?? []).map((s) => s.properties?.title ?? "");
  const weeklyTabs = titles.filter((t) => t !== LOG_TAB && /week/i.test(t));
  const kpiTitles = [...(titles.includes(LOG_TAB) ? [LOG_TAB] : []), ...weeklyTabs];
  const ranges = [ROSTER_TAB, ...kpiTitles].map((t) => `'${t}'!A1:T1000`);
  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const data = (await gateway(
    `/spreadsheets/${SPREADSHEET_ID}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
  )) as { valueRanges?: { values?: Cell[][] }[] };
  const values = (data.valueRanges ?? []).map((v) => v.values ?? []);
  return { roster: values[0] ?? [], kpiTabs: values.slice(1) };
}

const sameNum = (a: number | null | undefined, b: number | null | undefined) => {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  return Math.abs(Number(a) - Number(b)) < 1e-6;
};

/**
 * Reads the Google Sheet and writes to the DB only when data actually changed.
 * Keeps the last good data if the read fails or returns incomplete data.
 * Never touches 1-on-1s, reviews, or roles.
 */
export async function performSheetSync(supabase: SupabaseClient<Database>) {
  try {
    const sheet = await readKpiSheet();
    const roster = parseRoster(sheet.roster);
    const targets = parseTargets(sheet.roster);
    if (roster.length === 0) {
      throw new Error("Spreadsheet returned an empty roster. Kept last good data.");
    }

    // Later tabs win when the same agent and week appears twice.
    const byKey = new Map<string, KpiRow>();
    for (const tab of sheet.kpiTabs) {
      for (const row of parseKpiRows(tab)) byKey.set(`${row.emp_id}|${row.week_start}`, row);
    }

    const { data: existing, error: agentsError } = await supabase
      .from("agents")
      .select("id, name, email, job_title, emp_id, team_leader");
    if (agentsError) throw new Error(agentsError.message);

    const updates: typeof existing = [];
    const inserts: { name: string; email: string; emp_id: string; team_leader: string }[] = [];
    const claimed = new Set<string>();
    for (const r of roster) {
      const match =
        existing.find((a) => a.emp_id === r.emp_id) ??
        existing.find(
          (a) => !a.emp_id && !claimed.has(a.id) && normalizeName(a.name) === normalizeName(r.name),
        );
      if (!match) {
        inserts.push({ name: r.name, email: "", emp_id: r.emp_id, team_leader: r.team_leader });
        continue;
      }
      claimed.add(match.id);
      if (match.emp_id !== r.emp_id || match.team_leader !== r.team_leader) {
        updates.push({ ...match, emp_id: r.emp_id, team_leader: r.team_leader });
      }
    }

    let wroteChanges = false;
    if (updates.length > 0) {
      const { error } = await supabase.from("agents").upsert(updates, { onConflict: "id" });
      if (error) throw new Error(error.message);
      wroteChanges = true;
    }
    if (inserts.length > 0) {
      const { error } = await supabase.from("agents").insert(inserts);
      if (error) throw new Error(error.message);
      wroteChanges = true;
    }

    const { data: agents, error: reloadError } = await supabase.from("agents").select("id, emp_id");
    if (reloadError) throw new Error(reloadError.message);
    const idByEmp = new Map(agents.filter((a) => a.emp_id).map((a) => [a.emp_id as string, a.id]));

    const candidateRows: {
      agent_id: string;
      week_start: string;
      aht: number | null;
      qa: number | null;
      csat: number | null;
      tickets: number | null;
      coaching_notes: string;
    }[] = [];
    let skipped = 0;
    for (const row of byKey.values()) {
      const agent_id = idByEmp.get(row.emp_id);
      if (!agent_id) {
        skipped += 1;
        continue;
      }
      candidateRows.push({
        agent_id,
        week_start: row.week_start,
        aht: row.aht,
        qa: row.qa,
        csat: row.csat,
        tickets: row.tickets,
        coaching_notes: row.coaching_notes,
      });
    }

    // Diff KPI rows against DB so we only write changed rows.
    let changedKpiRows = candidateRows;
    if (candidateRows.length > 0) {
      const { data: existingKpis, error: kpiLoadErr } = await supabase
        .from("weekly_kpis")
        .select("agent_id, week_start, aht, qa, csat, tickets, coaching_notes");
      if (kpiLoadErr) throw new Error(kpiLoadErr.message);

      const existingMap = new Map(
        (existingKpis ?? []).map((k) => [`${k.agent_id}|${k.week_start}`, k]),
      );
      changedKpiRows = candidateRows.filter((row) => {
        const prev = existingMap.get(`${row.agent_id}|${row.week_start}`);
        if (!prev) return true;
        return (
          !sameNum(prev.aht, row.aht) ||
          !sameNum(prev.qa, row.qa) ||
          !sameNum(prev.csat, row.csat) ||
          !sameNum(prev.tickets, row.tickets) ||
          (prev.coaching_notes ?? "") !== row.coaching_notes
        );
      });

      if (changedKpiRows.length > 0) {
        const { error } = await supabase
          .from("weekly_kpis")
          .upsert(changedKpiRows, { onConflict: "agent_id,week_start" });
        if (error) throw new Error(error.message);
        wroteChanges = true;
      }
    }

    if (targets.length > 0) {
      const { data: existingTargets, error: targetsLoadErr } = await supabase
        .from("kpi_targets")
        .select("metric, target");
      if (targetsLoadErr) throw new Error(targetsLoadErr.message);
      const targetMap = new Map((existingTargets ?? []).map((t) => [t.metric, Number(t.target)]));
      const changedTargets = targets.filter((t) => !sameNum(targetMap.get(t.metric), t.target));
      if (changedTargets.length > 0) {
        const { error } = await supabase.from("kpi_targets").upsert(changedTargets, { onConflict: "metric" });
        if (error) throw new Error(error.message);
        wroteChanges = true;
      }
    }

    const now = new Date().toISOString();
    syncStatus.lastSyncedAt = now;
    syncStatus.lastError = null;
    if (wroteChanges) syncStatus.lastChangedAt = now;

    const weeks = [...new Set(candidateRows.map((r) => r.week_start))].sort();
    return {
      agentsAdded: inserts.length,
      kpiRows: candidateRows.length,
      changedRows: changedKpiRows.length,
      skipped,
      weeks,
      latestWeek: weeks[weeks.length - 1] ?? null,
      syncStatus: getStoredSyncStatus(),
    };
  } catch (err) {
    syncStatus.lastError = err instanceof Error ? err.message : "Sheet sync failed.";
    throw err;
  }
}
