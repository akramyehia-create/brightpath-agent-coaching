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
        .select("id, agent_id, week_start, aht, qa, csat, tht, coaching_notes")
        .gte("week_start", from)
        .lte("week_start", to)
        .order("week_start")
        .order("id");
      if (error) throw new Error(error.message);
      return data;
    },
  });

async function fetchReviews(type: "weekly" | "monthly") {
  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, review_type, period_start, highlights, root_cause, review_action_items(id, description, assignee, due_date, done, created_at)",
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
      "id, agent_id, meeting_date, meeting_time, status, kpi_recap, strengths, improvements, action_items, next_checkin, completed_at, sent_at, agents(name, email)",
    )
    .order("meeting_date", { ascending: false })
    .order("id")
    .limit(500);
  if (error) throw new Error(error.message);
  return data;
}
export type OneOnOne = Awaited<ReturnType<typeof fetchOneOnOnes>>[number];

export const oneOnOnesQuery = queryOptions({ queryKey: ["one_on_ones"], queryFn: fetchOneOnOnes });

export const allowedLeadsQuery = queryOptions({
  queryKey: ["allowed_leads"],
  queryFn: async () => {
    const { data, error } = await supabase.from("allowed_leads").select("email").order("email");
    if (error) throw new Error(error.message);
    return data;
  },
});
