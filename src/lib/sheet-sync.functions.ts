import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeName, parseKpiRows, parseRoster, parseTargets, type KpiRow } from "./sheet-parse";
import { readKpiSheet } from "./sheet-sync.server";

/** Pulls the roster, targets and weekly KPIs from the team's Google Sheet. Team leads only. */
export const syncFromSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: isLead, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "lead",
    });
    if (roleError || !isLead) throw new Error("Only team leads can sync from the spreadsheet.");

    const sheet = await readKpiSheet();
    const roster = parseRoster(sheet.roster);
    const targets = parseTargets(sheet.roster);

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
    if (updates.length > 0) {
      const { error } = await supabase.from("agents").upsert(updates, { onConflict: "id" });
      if (error) throw new Error(error.message);
    }
    if (inserts.length > 0) {
      const { error } = await supabase.from("agents").insert(inserts);
      if (error) throw new Error(error.message);
    }

    const { data: agents, error: reloadError } = await supabase.from("agents").select("id, emp_id");
    if (reloadError) throw new Error(reloadError.message);
    const idByEmp = new Map(agents.filter((a) => a.emp_id).map((a) => [a.emp_id as string, a.id]));

    const kpiRows = [];
    let skipped = 0;
    for (const row of byKey.values()) {
      const agent_id = idByEmp.get(row.emp_id);
      if (!agent_id) {
        skipped += 1;
        continue;
      }
      kpiRows.push({
        agent_id,
        week_start: row.week_start,
        aht: row.aht,
        qa: row.qa,
        csat: row.csat,
        tht: row.tht,
        coaching_notes: row.coaching_notes,
      });
    }
    if (kpiRows.length > 0) {
      const { error } = await supabase
        .from("weekly_kpis")
        .upsert(kpiRows, { onConflict: "agent_id,week_start" });
      if (error) throw new Error(error.message);
    }
    if (targets.length > 0) {
      const { error } = await supabase.from("kpi_targets").upsert(targets, { onConflict: "metric" });
      if (error) throw new Error(error.message);
    }

    const weeks = [...new Set(kpiRows.map((r) => r.week_start))].sort();
    return {
      agentsAdded: inserts.length,
      kpiRows: kpiRows.length,
      skipped,
      weeks,
      latestWeek: weeks[weeks.length - 1] ?? null,
    };
  });
