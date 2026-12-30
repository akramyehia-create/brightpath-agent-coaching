import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const agentsQuery = queryOptions({
  queryKey: ["agents"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("agents")
      .select("id, name, email, job_title, emp_id, team_leader")
      .order("name")
      .order("id");
    if (error) throw new Error(error.message);
    return data;
  },
});

export const targetsQuery = queryOptions({
  queryKey: ["kpi_targets"],
  queryFn: async () => {
    const { data, error } = await supabase.from("kpi_targets").select("metric, target");
    if (error) throw new Error(error.message);
    return data;
  },
});

/** Weekly KPI rows whose week starts between the two dates (inclusive). */
export const kpisQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["weekly_kpis", from, to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("weekly_kpis")
        .select("id, agent_id, week_start, aht, qa, csat, tickets, coaching_notes")
        .gte("week_start", from)
        .lte("week_start", to)
        .order("week_start")
        .order("id");
      if (error) throw new Error(error.message);
      return data;
    },
  });

export const latestKpiWeekQuery = queryOptions({
  queryKey: ["latest_kpi_week"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("weekly_kpis")
      .select("week_start")
      .order("week_start", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data?.week_start ?? null;
  },
});

async function fetchReviews(type: "weekly" | "monthly") {
  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, review_type, period_start, team, highlights, root_cause, review_action_items(id, description, assignee, due_date, done, created_at)",
    )
    .eq("review_type", type)
    .order("period_start", { ascending: false })
    .limit(60);
  if (error) throw new Error(error.message);
  return data;
}
export type Review = Awaited<ReturnType<typeof fetchReviews>>[number];

export const reviewsQuery = (type: "weekly" | "monthly") =>
  queryOptions({ queryKey: ["reviews", type], queryFn: () => fetchReviews(type) });

async function fetchOneOnOnes() {
  const { data, error } = await supabase
    .from("one_on_ones")
    .select(
      "id, agent_id, meeting_date, meeting_time, status, kpi_recap, strengths, improvements, action_items, next_checkin, completed_at, sent_at, shared_at, agents(name, email, team_leader)",
    )
    .order("meeting_date", { ascending: false })
    .order("id")
    .limit(500);
  if (error) throw new Error(error.message);
  return data;
}
export type OneOnOne = Awaited<ReturnType<typeof fetchOneOnOnes>>[number];

export const oneOnOnesQuery = queryOptions({ queryKey: ["one_on_ones"], queryFn: fetchOneOnOnes });

export type UserRole = "superadmin" | "lead" | "agent";
export type UserStatus = "pending" | "active" | "deactivated";

export interface AccessContext {
  role: UserRole | null;
  status: UserStatus;
  team: string;
  agentId: string | null;
}

export function canManageTeam(access: AccessContext, team: string): boolean {
  if (access.status !== "active") return false;
  if (access.role === "superadmin") return true;
  if (access.role === "lead") return Boolean(team) && access.team === team;
  return false;
}

export interface ManagedUser {
  user_id: string;
  email: string;
  status: UserStatus;
  role: UserRole | null;
  team: string;
  agent_id: string | null;
  created_at: string;
  approved_at: string | null;
}

export const userProfilesQuery = queryOptions({
  queryKey: ["user_profiles"],
  queryFn: async (): Promise<ManagedUser[]> => {
    const [profilesRes, rolesRes] = await Promise.all([
      supabase
        .from("user_profiles")
        .select("user_id, email, status, team, agent_id, created_at, approved_at")
        .order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    if (profilesRes.error) throw new Error(profilesRes.error.message);
    if (rolesRes.error) throw new Error(rolesRes.error.message);
    const roleMap = new Map<string, UserRole>();
    for (const r of rolesRes.data ?? []) {
      roleMap.set(r.user_id, r.role as UserRole);
    }
    return (profilesRes.data ?? []).map((p) => ({
      user_id: p.user_id,
      email: p.email,
      status: p.status as UserStatus,
      role: roleMap.get(p.user_id) ?? null,
      team: p.team,
      agent_id: p.agent_id,
      created_at: p.created_at,
      approved_at: p.approved_at,
    }));
  },
});
