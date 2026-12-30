import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { endOfMonth, format, parseISO } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, canManageTeam, kpisQuery, reviewsQuery, targetsQuery, type Review } from "@/lib/queries";
import { METRICS, formatDate, formatMetric, ragStatus, resolveTargets, resolveWeek } from "@/lib/kpi";
import { pageHead } from "@/lib/head";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { StatusPill } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ReviewType = "weekly" | "monthly";
const toType = (v: string | undefined): ReviewType => (v === "monthly" ? "monthly" : "weekly");

export const Route = createFileRoute("/_authenticated/reviews")({
  beforeLoad: ({ context }) => {
    if (context.access.role === "agent") {
      throw redirect({ to: "/dashboard" });
    }
  },
  validateSearch: z.object({ type: z.string().optional() }),
  loaderDeps: ({ search }) => ({ type: search.type }),
  loader: async ({ context, deps }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(reviewsQuery(toType(deps.type))),
      context.queryClient.ensureQueryData(targetsQuery),
      context.queryClient.ensureQueryData(agentsQuery),
    ]);
  },
  head: () =>
    pageHead("WBR & MBR Reviews", "Weekly and monthly business reviews with root-cause commentary and action items."),
  component: ReviewsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function periodLabel(type: ReviewType, start: string) {
  return type === "weekly" ? `Week of ${formatDate(start)}` : formatDate(start, "MMMM yyyy");
}

function ReviewsPage() {
  const { access } = Route.useRouteContext();
  const type = toType(Route.useSearch().type);
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data: reviews } = useSuspenseQuery(reviewsQuery(type));
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const teams = [...new Set(agents.map((a) => a.team_leader).filter(Boolean))].sort();
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState("");
  const [team, setTeam] = useState(access.role === "lead" ? access.team : "");

  const canCreate = access.role === "superadmin" || (access.role === "lead" && Boolean(access.team));

  const create = useMutation({
    mutationFn: async () => {
      if (!period) throw new Error("Choose a period.");
      const targetTeam = access.role === "lead" ? access.team : team;
      const period_start = type === "weekly" ? resolveWeek(period) : `${period}-01`;
      const { error } = await supabase
        .from("reviews")
        .insert({ review_type: type, period_start, team: targetTeam });
      if (error)
        throw new Error(error.code === "23505" ? "A review for that period and team already exists." : error.message);
    },
    onSuccess: () => {
      toast.success("Review created.");
      setOpen(false);
      setPeriod("");
      void queryClient.invalidateQueries({ queryKey: ["reviews"] });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader
        title="WBR & MBR Reviews"
        description="Write up each week and month: what happened, why, and what you'll do about it."
      >
        {canCreate ? (
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" /> New {type === "weekly" ? "weekly" : "monthly"} review
          </Button>
        ) : null}
      </PageHeader>

      <Tabs
        value={type}
        onValueChange={(v) => void navigate({ to: ".", search: { type: v } })}
        className="mb-6"
      >
        <TabsList>
          <TabsTrigger value="weekly">Weekly (WBR)</TabsTrigger>
          <TabsTrigger value="monthly">Monthly (MBR)</TabsTrigger>
        </TabsList>
      </Tabs>

      {reviews.length === 0 ? (
        <EmptyState
          title={`No ${type} reviews yet`}
          description="Create your first review to capture root causes and action items for the period."
        />
      ) : (
        <div className="space-y-6">
          {reviews.map((r) => (
            <ReviewCard key={r.id} review={r} type={type} editable={canManageTeam(access, r.team)} />
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New {type} review</DialogTitle>
            <DialogDescription>
              {type === "weekly" ? "Pick any day in the week you're reviewing." : "Pick the month you're reviewing."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <div>
              <Label htmlFor="period">{type === "weekly" ? "Week" : "Month"}</Label>
              <Input
                id="period"
                type={type === "weekly" ? "date" : "month"}
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                required
                className="mt-1.5"
              />
            </div>
            {access.role === "superadmin" && teams.length > 0 ? (
              <div>
                <Label htmlFor="review-team">Team</Label>
                <Select value={team || "__all"} onValueChange={(v) => setTeam(v === "__all" ? "" : v)}>
                  <SelectTrigger id="review-team" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all">All teams</SelectItem>
                    {teams.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <DialogFooter className="mt-6">
              <Button type="submit" disabled={create.isPending}>
                Create review
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TeamSnapshot({ type, start }: { type: ReviewType; start: string }) {
  const to = type === "weekly" ? start : format(endOfMonth(parseISO(start)), "yyyy-MM-dd");
  const { data: targetRows } = useSuspenseQuery(targetsQuery);
  const kpis = useQuery(kpisQuery(start, to));
  const targets = resolveTargets(targetRows);
  const rows = kpis.data ?? [];

  return (
    <div>
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Team average vs target
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {METRICS.map((m) => {
          const vals = rows.map((r) => r[m.key]).filter((v): v is number => v !== null);
          const avg = vals.length ? vals.reduce((a, b) => a + Number(b), 0) / vals.length : null;
          return (
            <StatusPill key={m.key} status={ragStatus(avg, targets[m.key], m.higherIsBetter)}>
              {m.short} {formatMetric(avg, m)}
            </StatusPill>
          );
        })}
      </div>
    </div>
  );
}

function ReviewCard({ review, type, editable }: { review: Review; type: ReviewType; editable: boolean }) {
  const queryClient = useQueryClient();
  const [highlights, setHighlights] = useState(review.highlights);
  const [rootCause, setRootCause] = useState(review.root_cause);
  const [desc, setDesc] = useState("");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["reviews"] });
  const dirty = highlights !== review.highlights || rootCause !== review.root_cause;

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("reviews")
        .update({ highlights: highlights.slice(0, 5000), root_cause: rootCause.slice(0, 5000) })
        .eq("id", review.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Review saved.");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const addItem = useMutation({
    mutationFn: async () => {
      const description = desc.trim();
      if (!description) throw new Error("Describe the action.");
      const { error } = await supabase.from("review_action_items").insert({
        review_id: review.id,
        description: description.slice(0, 500),
        assignee: assignee.trim().slice(0, 100),
        due_date: due || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setDesc("");
      setAssignee("");
      setDue("");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const toggleItem = useMutation({
    mutationFn: async (item: { id: string; done: boolean }) => {
      const { error } = await supabase.from("review_action_items").update({ done: !item.done }).eq("id", item.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });

  const removeItem = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("review_action_items").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });

  const removeReview = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("reviews").delete().eq("id", review.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Review deleted.");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const items = [...review.review_action_items].sort((a, b) => a.created_at.localeCompare(b.created_at));

  return (
    <section className="rounded-xl border bg-card p-5 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{periodLabel(type, review.period_start)}</h2>
          {review.team ? <Badge variant="outline">{review.team}</Badge> : null}
        </div>
        {editable ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete review"
            onClick={() => {
              if (window.confirm("Delete this review and its action items?")) removeReview.mutate();
            }}
          >
            <Trash2 className="size-4" />
          </Button>
        ) : null}
      </div>

      <div className="mt-3">
        <TeamSnapshot type={type} start={review.period_start} />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <Label htmlFor={`hl-${review.id}`}>Highlights & results</Label>
          <Textarea
            id={`hl-${review.id}`}
            rows={5}
            value={highlights}
            onChange={(e) => setHighlights(e.target.value)}
            disabled={!editable}
            placeholder="What went well, what missed target, notable volumes or incidents."
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor={`rc-${review.id}`}>Root-cause commentary</Label>
          <Textarea
            id={`rc-${review.id}`}
            rows={5}
            value={rootCause}
            onChange={(e) => setRootCause(e.target.value)}
            disabled={!editable}
            placeholder="Why did the misses happen? Process, tooling, staffing, knowledge gaps…"
            className="mt-1.5"
          />
        </div>
      </div>
      {editable ? (
        <div className="mt-3 flex justify-end">
          <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
            Save commentary
          </Button>
        </div>
      ) : null}

      <div className="mt-5 border-t pt-5">
        <p className="text-sm font-semibold">Action items</p>
        {items.length > 0 ? (
          <ul className="mt-3 divide-y rounded-lg border">
            {items.map((item) => (
              <li key={item.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5">
                <Checkbox
                  checked={item.done}
                  disabled={!editable}
                  onCheckedChange={() => toggleItem.mutate(item)}
                  aria-label={`Mark "${item.description}" done`}
                />
                <div className="min-w-0">
                  <p className={item.done ? "text-sm text-muted-foreground line-through" : "text-sm"}>
                    {item.description}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[item.assignee || null, item.due_date ? `Due ${formatDate(item.due_date)}` : null]
                      .filter(Boolean)
                      .join(" · ") || "No owner or due date"}
                  </p>
                </div>
                {editable ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove action item"
                    onClick={() => removeItem.mutate(item.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No action items yet.</p>
        )}
        {editable ? (
          <form
            className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              addItem.mutate();
            }}
          >
            <Input
              aria-label="Action"
              placeholder="Action to take"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              required
            />
            <Input
              aria-label="Owner"
              placeholder="Owner"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            />
            <Input aria-label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={addItem.isPending}>
              Add
            </Button>
          </form>
        ) : null}
      </div>
    </section>
  );
}
