import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, canManageTeam, kpisQuery, latestKpiWeekQuery, targetsQuery } from "@/lib/queries";
import { getSyncStatus, syncFromSheet } from "@/lib/sheet-sync.functions";
import {
  METRICS,
  compositeScore,
  formatDate,
  formatMetric,
  formatPercent,
  ragFromAttainment,
  ragStatus,
  resolveTargets,
  resolveWeek,
  shiftWeek,
} from "@/lib/kpi";
import { pageHead } from "@/lib/head";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: z.object({ week: z.string().optional(), tl: z.string().optional() }),
  loaderDeps: ({ search }) => ({ week: search.week }),
  loader: async ({ context, deps }) => {
    const [, , latestWeek] = await Promise.all([
      context.queryClient.ensureQueryData(agentsQuery),
      context.queryClient.ensureQueryData(targetsQuery),
      context.queryClient.ensureQueryData(latestKpiWeekQuery),
    ]);
    const week = deps.week ? resolveWeek(deps.week) : (latestWeek ?? resolveWeek(undefined));
    await context.queryClient.ensureQueryData(kpisQuery(week, week));
  },
  head: () =>
    pageHead("KPI & Weekly Dashboard", "Each agent's weekly KPIs against target with Red, Amber and Green status."),
  component: DashboardPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const ALL = "all";
const average = (nums: number[]) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);

function formatSyncTime(iso: string | null | undefined): string {
  if (!iso) return "Not synced yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Not synced yet";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function DashboardPage() {
  const { access } = Route.useRouteContext();
  const isSuperadmin = access.role === "superadmin";
  const isAgent = access.role === "agent";
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();

  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: targetRows } = useSuspenseQuery(targetsQuery);
  const { data: latestWeek } = useSuspenseQuery(latestKpiWeekQuery);
  const week = search.week ? resolveWeek(search.week) : (latestWeek ?? resolveWeek(undefined));
  const { data: kpis } = useSuspenseQuery(kpisQuery(week, week));
  const targets = resolveTargets(targetRows);

  const fetchSyncStatus = useServerFn(getSyncStatus);
  const syncStatus = useQuery({
    queryKey: ["sync_status"],
    queryFn: () => fetchSyncStatus(),
    staleTime: 10_000,
  });

  // Subscribe to realtime changes so server-side sheet syncs update open screens without refresh.
  useEffect(() => {
    const channel = supabase
      .channel("kpi-live-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "weekly_kpis" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["weekly_kpis"] });
        void queryClient.invalidateQueries({ queryKey: latestKpiWeekQuery.queryKey });
        void queryClient.invalidateQueries({ queryKey: ["sync_status"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "kpi_targets" }, () => {
        void queryClient.invalidateQueries({ queryKey: targetsQuery.queryKey });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "agents" }, () => {
        void queryClient.invalidateQueries({ queryKey: agentsQuery.queryKey });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const leaders = [...new Set(agents.map((a) => a.team_leader).filter(Boolean))].sort();
  const leader = search.tl && leaders.includes(search.tl) ? search.tl : ALL;

  const rows = agents
    .filter((a) => leader === ALL || a.team_leader === leader)
    .map((agent) => {
      const kpi = kpis.find((k) => k.agent_id === agent.id);
      const score = compositeScore(kpi, targets);
      return { agent, kpi, score, overall: ragFromAttainment(score) };
    });
  const scored = rows.filter((r) => r.score !== null);
  const teamScore = average(scored.map((r) => r.score as number));
  const flagged = rows.filter((r) => r.overall === "red");

  const sync = useServerFn(syncFromSheet);
  const syncSheet = useMutation({
    mutationFn: () => sync(),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["weekly_kpis"] });
      await queryClient.invalidateQueries({ queryKey: agentsQuery.queryKey });
      await queryClient.invalidateQueries({ queryKey: targetsQuery.queryKey });
      await queryClient.invalidateQueries({ queryKey: latestKpiWeekQuery.queryKey });
      await queryClient.invalidateQueries({ queryKey: ["sync_status"] });
      const added = result.agentsAdded ? ` ${result.agentsAdded} new agents added.` : "";
      const skipped = result.skipped ? ` ${result.skipped} rows skipped.` : "";
      toast.success(
        `Synced ${result.kpiRows} KPI entries (${result.changedRows} changed) across ${result.weeks.length} week(s).${added}${skipped}`,
      );
      if (kpis.length === 0 && result.latestWeek && result.latestWeek !== week) {
        void navigate({ to: ".", search: (prev) => ({ ...prev, week: result.latestWeek ?? undefined }) });
      }
    },
    onError: (e) => {
      void queryClient.invalidateQueries({ queryKey: ["sync_status"] });
      toast.error(e.message);
    },
  });

  const syncWarning = syncStatus.data?.lastError ?? (syncSheet.error instanceof Error ? syncSheet.error.message : null);

  return (
    <div>
      <PageHeader
        title={isAgent ? "My KPIs" : "KPI & Weekly Dashboard"}
        description={
          isAgent
            ? "Your weekly KPIs against target (read-only from the KPI tracker)."
            : "Score vs target per agent (read-only from Google Sheet). Green ≥ 100%, Amber 95–100%, Red < 95%."
        }
      >
        <span className="text-xs text-muted-foreground">
          Last synced: {formatSyncTime(syncStatus.data?.lastSyncedAt)}
        </span>
        {isSuperadmin ? (
          <Button onClick={() => syncSheet.mutate()} disabled={syncSheet.isPending}>
            <RefreshCw className={syncSheet.isPending ? "size-4 animate-spin" : "size-4"} />
            {syncSheet.isPending ? "Syncing…" : "Sync from Google Sheet"}
          </Button>
        ) : null}
      </PageHeader>

      {syncWarning ? (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="size-4 shrink-0" />
          <span>Sheet sync warning (showing last good data): {syncWarning}</span>
        </div>
      ) : null}

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="icon" aria-label="Previous week">
          <Link to="/dashboard" search={(prev) => ({ ...prev, week: shiftWeek(week, -1) })}>
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <div className="rounded-lg border bg-card px-4 py-2 text-sm font-semibold">
          Week of {formatDate(week)}
        </div>
        <Button asChild variant="outline" size="icon" aria-label="Next week">
          <Link to="/dashboard" search={(prev) => ({ ...prev, week: shiftWeek(week, 1) })}>
            <ChevronRight className="size-4" />
          </Link>
        </Button>
        {latestWeek && latestWeek !== week ? (
          <Button asChild variant="ghost">
            <Link to="/dashboard" search={leader === ALL ? {} : { tl: leader }}>
              Latest week
            </Link>
          </Button>
        ) : null}
        {!isAgent && leaders.length > 0 ? (
          <div className="ml-auto">
            <Select
              value={leader}
              onValueChange={(v) =>
                void navigate({
                  to: ".",
                  search: (prev) => (v === ALL ? (prev.week ? { week: prev.week } : {}) : { ...prev, tl: v }),
                })
              }
            >
              <SelectTrigger className="w-52" aria-label="Team leader">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All team leaders</SelectItem>
                {leaders.map((l) => (
                  <SelectItem key={l} value={l}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border bg-card p-4 shadow-card">
          <p className="text-xs font-semibold text-muted-foreground">Score vs target</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{formatPercent(teamScore)}</p>
          <StatusPill status={ragFromAttainment(teamScore)} className="mt-2" />
        </div>
        {METRICS.map((m) => {
          const avg = average(
            rows.map((r) => r.kpi?.[m.key]).filter((v): v is number => v !== null && v !== undefined).map(Number),
          );
          return (
            <div key={m.key} className="rounded-xl border bg-card p-4 shadow-card">
              <p className="text-xs font-semibold text-muted-foreground">Avg {m.short}</p>
              <p className="mt-2 text-2xl font-bold tabular-nums">{formatMetric(avg, m)}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Target {m.higherIsBetter ? "≥" : "≤"} {formatMetric(targets[m.key], m)}
              </p>
            </div>
          );
        })}
        <div className="rounded-xl border bg-card p-4 shadow-card">
          <p className="text-xs font-semibold text-muted-foreground">Coaching flags</p>
          <p className="mt-2 text-2xl font-bold tabular-nums">{flagged.length}</p>
          <p className="mt-2 text-xs text-muted-foreground">Score below 95%</p>
        </div>
      </div>

      {agents.length === 0 ? (
        <EmptyState
          title="No agents yet"
          description="Sync from your Google Sheet to populate agents and weekly KPIs."
        />
      ) : (
        <>
          {scored.length === 0 ? (
            <p className="mb-4 rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
              No KPIs for this week yet. Sync from your Google Sheet or switch to another week.
            </p>
          ) : null}
          <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Agent</TableHead>
                  <TableHead>Team leader</TableHead>
                  {METRICS.map((m) => (
                    <TableHead key={m.key} title={m.label}>
                      <div>{m.short}</div>
                      <div className="text-xs font-normal text-muted-foreground">
                        {m.higherIsBetter ? "≥" : "≤"} {formatMetric(targets[m.key], m)}
                      </div>
                    </TableHead>
                  ))}
                  <TableHead>Score vs target</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ agent, kpi, score, overall }) => (
                  <TableRow key={agent.id}>
                    <TableCell className="font-medium whitespace-nowrap">{agent.name}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {agent.team_leader || "—"}
                    </TableCell>
                    {METRICS.map((m) => (
                      <TableCell key={m.key}>
                        <StatusPill status={ragStatus(kpi?.[m.key], targets[m.key], m.higherIsBetter)}>
                          {formatMetric(kpi?.[m.key], m)}
                        </StatusPill>
                      </TableCell>
                    ))}
                    <TableCell className="font-semibold tabular-nums">{formatPercent(score)}</TableCell>
                    <TableCell>
                      <StatusPill status={overall} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {flagged.length > 0 ? (
            <section className="mt-8">
              <h2 className="text-lg font-bold">Coaching follow-up queue</h2>
              <p className="text-sm text-muted-foreground">Agents scoring below 95% of target this week.</p>
              <ul className="mt-3 divide-y rounded-xl border bg-card shadow-card">
                {[...flagged]
                  .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
                  .map(({ agent, kpi, score }) => (
                    <li key={agent.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{agent.name}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {kpi?.coaching_notes || agent.team_leader || "No coaching notes yet"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <StatusPill status="red">{formatPercent(score)}</StatusPill>
                        {!isAgent && canManageTeam(access, agent.team_leader) ? (
                          <Button asChild size="sm" variant="outline">
                            <Link to="/one-on-ones">Schedule 1-on-1</Link>
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
