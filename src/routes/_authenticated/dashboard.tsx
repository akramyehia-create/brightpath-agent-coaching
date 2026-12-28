import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Pencil, Target } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, kpisQuery, targetsQuery } from "@/lib/queries";
import {
  METRICS,
  formatDate,
  formatMetric,
  ragStatus,
  resolveTargets,
  resolveWeek,
  shiftWeek,
  worstStatus,
  type MetricKey,
  type Rag,
  type Targets,
} from "@/lib/kpi";
import { pageHead } from "@/lib/head";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  validateSearch: z.object({ week: z.string().optional() }),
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
const emptyValues = (): Values => ({ csat: "", aht: "", fcr: "", qa: "", tickets: "", adherence: "" });

function DashboardPage() {
  const search = Route.useSearch();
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

  const rows = agents.map((agent) => {
    const kpi = kpis.find((k) => k.agent_id === agent.id);
    const statuses = METRICS.map((m) => ragStatus(kpi?.[m.key], targets[m.key], m.higherIsBetter));
    return { agent, kpi, statuses, overall: worstStatus(statuses) };
  });
  const count = (s: Rag) => rows.filter((r) => r.overall === s).length;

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
        title="KPI & Weekly Dashboard"
        description="Each agent's week against target. Green is on target, Amber is within 10%, Red is further off."
      >
        <Button variant="outline" onClick={() => openTargets(targets)}>
          <Target className="size-4" /> Edit targets
        </Button>
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="icon" aria-label="Previous week">
          <Link to="/dashboard" search={{ week: shiftWeek(week, -1) }}>
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <div className="rounded-lg border bg-card px-4 py-2 text-sm font-semibold">
          Week of {formatDate(week)}
        </div>
        <Button asChild variant="outline" size="icon" aria-label="Next week">
          <Link to="/dashboard" search={{ week: shiftWeek(week, 1) }}>
            <ChevronRight className="size-4" />
          </Link>
        </Button>
        <Button asChild variant="ghost">
          <Link to="/dashboard">This week</Link>
        </Button>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {(
          [
            ["green", "On target", "All entered KPIs are Green"],
            ["amber", "Needs attention", "At least one KPI is Amber"],
            ["red", "Off target", "At least one KPI is Red"],
          ] as const
        ).map(([status, title, hint]) => (
          <div key={status} className="rounded-xl border bg-card p-5 shadow-card">
            <StatusPill status={status}>{title}</StatusPill>
            <p className="mt-3 text-3xl font-bold tabular-nums">{count(status)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
          </div>
        ))}
      </div>

      {agents.length === 0 ? (
        <EmptyState
          title="No agents yet"
          description="Add your agents in the Agent Directory, then enter their weekly KPIs here."
        >
          <Button asChild>
            <Link to="/agents">Go to Agent Directory</Link>
          </Button>
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agent</TableHead>
                {METRICS.map((m) => (
                  <TableHead key={m.key} title={m.label}>
                    <div>{m.short}</div>
                    <div className="text-xs font-normal text-muted-foreground">
                      {m.higherIsBetter ? "≥" : "≤"} {formatMetric(targets[m.key], m)}
                    </div>
                  </TableHead>
                ))}
                <TableHead>Overall</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ agent, kpi, statuses, overall }) => (
                <TableRow key={agent.id}>
                  <TableCell className="font-medium whitespace-nowrap">{agent.name}</TableCell>
                  {METRICS.map((m, i) => (
                    <TableCell key={m.key}>
                      <StatusPill status={statuses[i] ?? "none"}>{formatMetric(kpi?.[m.key], m)}</StatusPill>
                    </TableCell>
                  ))}
                  <TableCell>
                    <StatusPill status={overall} />
                  </TableCell>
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
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.name}</DialogTitle>
            <DialogDescription>KPIs for the week of {formatDate(week)}.</DialogDescription>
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
                    {m.short}
                    {m.unit ? ` (${m.unit})` : ""}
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
            <DialogDescription>These targets apply to every agent and every week.</DialogDescription>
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
                    {m.short}
                    {m.unit ? ` (${m.unit})` : ""} — {m.higherIsBetter ? "at least" : "at most"}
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
