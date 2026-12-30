import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarPlus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, canManageTeam, oneOnOnesQuery, type OneOnOne } from "@/lib/queries";
import { formatDate, formatTime } from "@/lib/kpi";
import { EMAIL_READY } from "@/lib/email-config";
import { pageHead } from "@/lib/head";
import { EmptyState, PageHeader } from "@/components/page-header";
import { OneOnOneSummary } from "@/components/one-on-one-summary";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/one-on-ones")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(agentsQuery),
      context.queryClient.ensureQueryData(oneOnOnesQuery),
    ]);
  },
  head: () =>
    pageHead("1-on-1 Scheduler & Coaching", "Schedule 1-on-1s, fill in coaching forms and keep each agent's history."),
  component: OneOnOnesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const emailSchema = z.string().trim().toLowerCase().email().max(255);

function sendCopy(meeting: OneOnOne) {
  const to = meeting.agents?.email || "the agent";
  if (!EMAIL_READY) {
    toast.info("Email sending isn't switched on yet", {
      description: `Once your sender email address is set up, this button will email the summary to ${to}.`,
    });
  }
}

function OneOnOnesPage() {
  const { access } = Route.useRouteContext();
  const isAgent = access.role === "agent";
  const queryClient = useQueryClient();
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: meetings } = useSuspenseQuery(oneOnOnesQuery);

  const [agentId, setAgentId] = useState("");
  const [email, setEmail] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [active, setActive] = useState<{ meeting: OneOnOne; editable: boolean } | null>(null);

  const manageableAgents = agents.filter((a) => canManageTeam(access, a.team_leader));

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: oneOnOnesQuery.queryKey });
    void queryClient.invalidateQueries({ queryKey: agentsQuery.queryKey });
  };

  const schedule = useMutation({
    mutationFn: async () => {
      const agent = manageableAgents.find((a) => a.id === agentId);
      if (!agent) throw new Error("Choose an agent you manage.");
      const parsedEmail = emailSchema.safeParse(email);
      if (!parsedEmail.success) throw new Error("Enter a valid email address for the agent.");
      if (!date || !time) throw new Error("Choose a date and time.");
      if (access.role === "superadmin" && parsedEmail.data !== agent.email) {
        const { error } = await supabase.from("agents").update({ email: parsedEmail.data }).eq("id", agent.id);
        if (error) throw new Error(error.message);
      }
      const { error } = await supabase
        .from("one_on_ones")
        .insert({ agent_id: agent.id, meeting_date: date, meeting_time: time });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("1-on-1 scheduled.");
      setAgentId("");
      setEmail("");
      setDate("");
      setTime("");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("one_on_ones").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("1-on-1 removed.");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const upcoming = meetings
    .filter((m) => m.status === "scheduled")
    .sort((a, b) => `${a.meeting_date}${a.meeting_time}`.localeCompare(`${b.meeting_date}${b.meeting_time}`));
  const completed = meetings.filter((m) => m.status === "completed");

  if (isAgent) {
    return (
      <div>
        <PageHeader
          title="My 1-on-1 Summaries"
          description="Shared coaching summaries from your 1-on-1 sessions."
        />
        {completed.length === 0 ? (
          <EmptyState
            title="No shared 1-on-1 summaries yet"
            description="When your team lead shares a completed 1-on-1 summary with you, it will appear here."
          />
        ) : (
          <ul className="space-y-4">
            {completed.map((m) => (
              <li key={m.id} className="rounded-xl border bg-card p-5 shadow-card">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {formatDate(m.meeting_date, "EEEE d MMMM yyyy")} at {formatTime(m.meeting_time)}
                  </p>
                  {m.next_checkin ? (
                    <Badge variant="secondary">Next check-in {formatDate(m.next_checkin)}</Badge>
                  ) : null}
                </div>
                <OneOnOneSummary meeting={m} />
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="1-on-1 Scheduler & Coaching"
        description="Book a 1-on-1, fill in the coaching form afterwards and keep it in the agent's history."
      />

      <section className="rounded-xl border bg-card p-5 shadow-card sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <CalendarPlus className="size-5 text-primary" /> Schedule a 1-on-1
        </h2>
        {manageableAgents.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {agents.length === 0 ? (
              <>
                Add your agents in the{" "}
                <Link to="/agents" className="font-medium text-primary hover:underline">
                  Agent Directory
                </Link>{" "}
                first.
              </>
            ) : (
              "No agents assigned to your team yet."
            )}
          </p>
        ) : (
          <form
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_auto_auto_auto] lg:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              schedule.mutate();
            }}
          >
            <div>
              <Label htmlFor="agent">Agent</Label>
              <Select
                value={agentId}
                onValueChange={(id) => {
                  setAgentId(id);
                  setEmail(manageableAgents.find((a) => a.id === id)?.email ?? "");
                }}
              >
                <SelectTrigger id="agent" className="mt-1.5 w-full">
                  <SelectValue placeholder="Choose an agent" />
                </SelectTrigger>
                <SelectContent>
                  {manageableAgents.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="agent-email">Agent email</Label>
              <Input
                id="agent-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="agent@company.com"
                required
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="meeting-date">Date</Label>
              <Input
                id="meeting-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="meeting-time">Time</Label>
              <Input
                id="meeting-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
                className="mt-1.5"
              />
            </div>
            <Button type="submit" disabled={schedule.isPending}>
              Schedule
            </Button>
          </form>
        )}
      </section>

      <h2 className="mt-8 mb-3 text-lg font-bold">Upcoming</h2>
      {upcoming.length === 0 ? (
        <EmptyState title="Nothing scheduled" description="Scheduled 1-on-1s appear here until you complete their coaching form." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card shadow-card">
          {upcoming.map((m) => {
            const editable = canManageTeam(access, m.agents?.team_leader ?? "");
            return (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{m.agents?.name ?? "Agent"}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {formatDate(m.meeting_date, "EEE d MMM yyyy")} at {formatTime(m.meeting_time)} · {m.agents?.email}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {editable ? (
                    <>
                      <Button size="sm" onClick={() => setActive({ meeting: m, editable: true })}>
                        Fill coaching form
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Cancel 1-on-1"
                        onClick={() => {
                          if (window.confirm("Cancel this 1-on-1?")) remove.mutate(m.id);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </>
                  ) : (
                    <Badge variant="outline">Other team</Badge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-8 mb-3 text-lg font-bold">Completed</h2>
      {completed.length === 0 ? (
        <EmptyState title="No completed 1-on-1s yet" description="Saved coaching forms appear here and in each agent's history." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card shadow-card">
          {completed.map((m) => {
            const editable = canManageTeam(access, m.agents?.team_leader ?? "");
            return (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{m.agents?.name ?? "Agent"}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {formatDate(m.meeting_date)} · Next check-in {formatDate(m.next_checkin)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                  {m.shared_at ? <Badge variant="secondary">Shared</Badge> : null}
                  {m.sent_at ? <Badge variant="secondary">Sent {formatDate(m.sent_at.slice(0, 10))}</Badge> : null}
                  <Button size="sm" variant="outline" onClick={() => setActive({ meeting: m, editable })}>
                    {editable ? "View / edit" : "View"}
                  </Button>
                  {editable ? (
                    <Button size="sm" onClick={() => sendCopy(m)}>
                      <Send className="size-4" /> Send Copy to Agent
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {active ? (
        <CoachingDialog
          key={active.meeting.id}
          meeting={active.meeting}
          editable={active.editable}
          onClose={() => setActive(null)}
          onSaved={refresh}
        />
      ) : null}
    </div>
  );
}

function CoachingDialog({
  meeting,
  editable,
  onClose,
  onSaved,
}: {
  meeting: OneOnOne;
  editable: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    kpi_recap: meeting.kpi_recap,
    strengths: meeting.strengths,
    improvements: meeting.improvements,
    action_items: meeting.action_items,
    next_checkin: meeting.next_checkin ?? "",
  });
  const [shareWithAgent, setShareWithAgent] = useState(Boolean(meeting.shared_at));
  const [saved, setSaved] = useState(meeting.status === "completed");

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("one_on_ones")
        .update({
          kpi_recap: form.kpi_recap.slice(0, 5000),
          strengths: form.strengths.slice(0, 5000),
          improvements: form.improvements.slice(0, 5000),
          action_items: form.action_items.slice(0, 5000),
          next_checkin: form.next_checkin || null,
          status: "completed",
          completed_at: meeting.completed_at ?? new Date().toISOString(),
          shared_at: shareWithAgent ? (meeting.shared_at ?? new Date().toISOString()) : null,
        })
        .eq("id", meeting.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(`Saved to ${meeting.agents?.name ?? "the agent"}'s history.`);
      setSaved(true);
      onSaved();
    },
    onError: (e) => toast.error(e.message),
  });

  const fields = [
    ["kpi_recap", "KPI recap", "How the agent's numbers looked against target."],
    ["strengths", "Strengths", "What they're doing well."],
    ["improvements", "Areas to improve", "Where coaching is needed."],
    ["action_items", "Action items", "One per line: what, who, by when."],
  ] as const;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>1-on-1 with {meeting.agents?.name ?? "agent"}</DialogTitle>
          <DialogDescription>
            {formatDate(meeting.meeting_date, "EEEE d MMMM yyyy")} at {formatTime(meeting.meeting_time)} ·{" "}
            {meeting.agents?.email}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
          className="space-y-4"
        >
          {fields.map(([key, label, hint]) => (
            <div key={key}>
              <Label htmlFor={`f-${key}`}>{label}</Label>
              <Textarea
                id={`f-${key}`}
                rows={3}
                value={form[key]}
                disabled={!editable}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                placeholder={hint}
                className="mt-1.5"
              />
            </div>
          ))}
          <div className="max-w-xs">
            <Label htmlFor="f-next">Next check-in date</Label>
            <Input
              id="f-next"
              type="date"
              disabled={!editable}
              value={form.next_checkin}
              onChange={(e) => setForm((f) => ({ ...f, next_checkin: e.target.value }))}
              className="mt-1.5"
            />
          </div>
          {editable ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={shareWithAgent}
                onCheckedChange={(v) => setShareWithAgent(Boolean(v))}
              />
              <span>Share summary with agent in the portal</span>
            </label>
          ) : null}
          {editable ? (
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!saved}
                title={saved ? undefined : "Save the form first"}
                onClick={() => sendCopy(meeting)}
              >
                <Send className="size-4" /> Send Copy to Agent
              </Button>
              <Button type="submit" disabled={save.isPending}>
                Save to history
              </Button>
            </DialogFooter>
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
