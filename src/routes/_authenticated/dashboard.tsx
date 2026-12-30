import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Pencil, RefreshCw, Target } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, canManageTeam, kpisQuery, targetsQuery } from "@/lib/queries";
import { syncFromSheet } from "@/lib/sheet-sync.functions";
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
  type MetricKey,
  type Targets,
} from "@/lib/kpi";
import { pageHead } from "@/lib/head";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: z.object({ week: z.string().optional(), tl: z.string().optional() }),
  loaderDeps: ({ search }) => ({ week: search.week }),
  loader: async ({ context, deps }) => {
    const week = resolveWeek(deps.week);
    await Promise.all([
      context.queryClient.ensureQueryData(agentsQuery),
      context.queryClient.ensureQueryData(targetsQuery),
      context.queryClient.ensureQueryData(kpisQuery(week, week)),
    ]);
  },
  head: () =>
    pageHead("KPI & Weekly Dashboard", "Each agent's weekly KPIs against target with Red, Amber and Green status."),
  component: DashboardPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Values = Record<MetricKey, string>;
const emptyValues = (): Values => ({ aht: "", qa: "", csat: "", tht: "" });
const ALL = "all";
const average = (nums: number[]) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);

function DashboardPage() {
  const { access } = Route.useRouteContext();
  const isSuperadmin = access.role === "superadmin";
  const isAgent = access.role === "agent";
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const week = resolveWeek(search.week);
  const queryClient = useQueryClient();
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: targetRows } = useSuspenseQuery(targetsQuery);
  const { data: kpis } = useSuspenseQuery(kpisQuery(week, week));
  const targets = resolveTargets(targetRows);

  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [values, setValues] = useState<Values>(emptyValues);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [targetValues, setTargetValues] = useState<Values>(emptyValues);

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
      await queryClient.invalidateQueries();
      const added = result.agentsAdded ? ` ${result.agentsAdded} new agents added.` : "";
      const skipped = result.skipped ? ` ${result.skipped} rows skipped (agent not on the roster).` : "";
      toast.success(`Synced ${result.kpiRows} KPI entries across ${result.weeks.length} week(s).${added}${skipped}`);
      if (kpis.length === 0 && result.latestWeek && result.latestWeek !== week) {
        void navigate({ to: ".", search: (prev) => ({ ...prev, week: result.latestWeek ?? undefined }) });
      }
    },
    onError: (e) => toast.error(e.message),
  });

  const saveKpis = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const parsed = {} as Record<MetricKey, number | null>;
      for (const m of METRICS) {
        const raw = values[m.key].trim();
        if (raw === "") {
          parsed[m.key] = null;
          continue;
        }
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > 100000) throw new Error(`${m.short} must be a number.`);
        parsed[m.key] = n;
      }
      const { error } = await supabase
        .from("weekly_kpis")
        .upsert({ agent_id: editing.id, week_start: week, ...parsed }, { onConflict: "agent_id,week_start" });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("KPIs saved.");
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["weekly_kpis"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const saveTargets = useMutation({
    mutationFn: async () => {
      const payload = METRICS.map((m) => {
        const n = Number(targetValues[m.key]);
        if (!Number.isFinite(n) || n <= 0) throw new Error(`${m.short} target must be above zero.`);
        return { metric: m.key, target: n };
      });
      const { error } = await supabase.from("kpi_targets").upsert(payload, { onConflict: "metric" });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Targets updated.");
      setTargetsOpen(false);
      void queryClient.invalidateQueries({ queryKey: targetsQuery.queryKey });
    },
    onError: (e) => toast.error(e.message),
  });

  function openEdit(agent: { id: string; name: string }) {
    const kpi = kpis.find((k) => k.agent_id === agent.id);
    const next = emptyValues();
    for (const m of METRICS) {
      const v = kpi?.[m.key];
      next[m.key] = v === null || v === undefined ? "" : String(v);
    }
    setValues(next);
    setEditing(agent);
  }

  function openTargets(t: Targets) {
    const next = emptyValues();
    for (const m of METRICS) next[m.key] = String(t[m.key]);
    setTargetValues(next);
    setTargetsOpen(true);
  }

  return (
    <div>
      <PageHeader
        title={isAgent ? "My KPIs" : "KPI & Weekly Dashboard"}
        description={
          isAgent
            ? "Your weekly KPIs against target. Green is 100% or better, Amber is 95–100%, Red is below 95%."
            : "Score vs target per agent. Green is 100% or better, Amber is 95–100%, Red is below 95% and needs coaching."
        }
      >
        {isSuperadmin ? (
          <>
            <Button variant="outline" onClick={() => openTargets(targets)}>
              <Target className="size-4" /> Edit targets
            </Button>
            <Button onClick={() => syncSheet.mutate()} disabled={syncSheet.isPending}>
              <RefreshCw className={syncSheet.isPending ? "size-4 animate-spin" : "size-4"} />
              {syncSheet.isPending ? "Syncing…" : "Sync from Google Sheet"}
            </Button>
          </>
        ) : null}
      </PageHeader>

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
        <Button asChild variant="ghost">
          <Link to="/dashboard" search={leader === ALL ? {} : { tl: leader }}>
            This week
          </Link>
        </Button>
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
          description="Sync from your Google Sheet or add agents in the Agent Directory."
        >
          <Button asChild>
            <Link to="/agents">Go to Agent Directory</Link>
          </Button>
        </EmptyState>
      ) : (
        <>
          {scored.length === 0 ? (
            <p className="mb-4 rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
              No KPIs for this week yet. Sync from your Google Sheet, go back a week, or use the pencil to enter
              numbers by hand.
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
                  {isSuperadmin ? <TableHead className="w-12" /> : null}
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
                    {isSuperadmin ? (
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Enter KPIs for ${agent.name}`}
                          onClick={() => openEdit(agent)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                      </TableCell>
                    ) : null}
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

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.name}</DialogTitle>
            <DialogDescription>
              KPIs for the week of {formatDate(week)}. The next sheet sync replaces these with the sheet's numbers.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveKpis.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              {METRICS.map((m) => (
                <div key={m.key}>
                  <Label htmlFor={`kpi-${m.key}`}>
                    {m.short} ({m.unit})
                  </Label>
                  <Input
                    id={`kpi-${m.key}`}
                    inputMode="decimal"
                    value={values[m.key]}
                    onChange={(e) => setValues((v) => ({ ...v, [m.key]: e.target.value }))}
                    placeholder={`Target ${targets[m.key]}`}
                    className="mt-1.5"
                  />
                </div>
              ))}
            </div>
            <DialogFooter className="mt-6">
              <Button type="submit" disabled={saveKpis.isPending}>
                Save KPIs
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={targetsOpen} onOpenChange={setTargetsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>KPI targets</DialogTitle>
            <DialogDescription>
              These apply to every agent and week. A sheet sync resets them to the sheet's targets.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveTargets.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              {METRICS.map((m) => (
                <div key={m.key}>
                  <Label htmlFor={`target-${m.key}`}>
                    {m.short} ({m.unit}) — {m.higherIsBetter ? "at least" : "at most"}
                  </Label>
                  <Input
                    id={`target-${m.key}`}
                    inputMode="decimal"
                    value={targetValues[m.key]}
                    onChange={(e) => setTargetValues((v) => ({ ...v, [m.key]: e.target.value }))}
                    className="mt-1.5"
                  />
                </div>
              ))}
            </div>
            <DialogFooter className="mt-6">
              <Button type="submit" disabled={saveTargets.isPending}>
                Save targets
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
