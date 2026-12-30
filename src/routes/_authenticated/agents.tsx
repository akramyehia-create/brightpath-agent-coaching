import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, oneOnOnesQuery } from "@/lib/queries";
import { formatDate, formatTime } from "@/lib/kpi";
import { pageHead } from "@/lib/head";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { OneOnOneSummary } from "@/components/one-on-one-summary";
import { Badge } from "@/components/ui/badge";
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
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/agents")({
  beforeLoad: ({ context }) => {
    if (context.access.role === "agent") {
      throw redirect({ to: "/dashboard" });
    }
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(agentsQuery),
      context.queryClient.ensureQueryData(oneOnOnesQuery),
    ]);
  },
  head: () => pageHead("Agent Directory", "Your agents, their email addresses and their past 1-on-1s."),
  component: AgentsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const agentSchema = z.object({
  name: z.string().trim().min(1, "Enter the agent's name.").max(100),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email address.").max(255)]),
  job_title: z.string().trim().max(100),
  emp_id: z
    .string()
    .trim()
    .max(30)
    .transform((v) => (v === "" ? null : v)),
  team_leader: z.string().trim().max(100),
});

type FormState = {
  id: string | null;
  name: string;
  email: string;
  job_title: string;
  emp_id: string | null;
  team_leader: string;
};

function AgentsPage() {
  const { access } = Route.useRouteContext();
  const isSuperadmin = access.role === "superadmin";
  const queryClient = useQueryClient();
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: meetings } = useSuspenseQuery(oneOnOnesQuery);
  const [form, setForm] = useState<FormState | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: agentsQuery.queryKey });
    void queryClient.invalidateQueries({ queryKey: oneOnOnesQuery.queryKey });
    void queryClient.invalidateQueries({ queryKey: ["weekly_kpis"] });
  };

  const save = useMutation({
    mutationFn: async (f: FormState) => {
      const parsed = agentSchema.safeParse({ ...f, emp_id: f.emp_id ?? "" });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const { error } = f.id
        ? await supabase.from("agents").update(parsed.data).eq("id", f.id)
        : await supabase.from("agents").insert(parsed.data);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Agent saved.");
      setForm(null);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("agents").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Agent removed.");
      setOpenId(null);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const selected = agents.find((a) => a.id === openId) ?? null;
  const historyFor = (id: string) => meetings.filter((m) => m.agent_id === id);
  const selectedHistory = selected ? historyFor(selected.id) : [];

  return (
    <div>
      <PageHeader title="Agent Directory" description="Everyone on your team, with their email and 1-on-1 history.">
        {isSuperadmin ? (
          <Button onClick={() => setForm({ id: null, name: "", email: "", job_title: "", emp_id: null, team_leader: "" })}>
            <Plus className="size-4" /> Add agent
          </Button>
        ) : null}
      </PageHeader>

      {agents.length === 0 ? (
        <EmptyState title="No agents yet" description="Add your first agent to start tracking KPIs and 1-on-1s." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Emp ID</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Team leader</TableHead>
                <TableHead>1-on-1s</TableHead>
                <TableHead>Last 1-on-1</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {agents.map((a) => {
                const done = historyFor(a.id).filter((m) => m.status === "completed");
                return (
                  <TableRow key={a.id} className="cursor-pointer" onClick={() => setOpenId(a.id)}>
                    <TableCell className="text-muted-foreground tabular-nums">{a.emp_id ?? "—"}</TableCell>
                    <TableCell className="font-medium whitespace-nowrap">{a.name}</TableCell>
                    <TableCell>
                      {a.email ? (
                        <a
                          href={`mailto:${a.email}`}
                          className="text-primary hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {a.email}
                        </a>
                      ) : isSuperadmin ? (
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-primary hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setForm({ ...a });
                          }}
                        >
                          Add email
                        </button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap">{a.team_leader || "—"}</TableCell>
                    <TableCell className="tabular-nums">{done.length}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(done[0]?.meeting_date)}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" aria-label={`Open ${a.name}`}>
                        <ChevronRight className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Sheet open={selected !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {selected ? (
            <>
              <SheetHeader>
                <SheetTitle>{selected.name}</SheetTitle>
                <SheetDescription>
                  {selected.email || "No email yet"}
                  {selected.emp_id ? ` · ${selected.emp_id}` : ""}
                  {selected.team_leader ? ` · Team leader: ${selected.team_leader}` : ""}
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6">
                {isSuperadmin ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setForm({ ...selected })}>
                      Edit details
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Remove ${selected.name}? Their KPIs and 1-on-1 history will be deleted too.`,
                          )
                        )
                          remove.mutate(selected.id);
                      }}
                    >
                      Remove agent
                    </Button>
                  </div>
                ) : null}
                <h3 className="mt-6 text-sm font-semibold">1-on-1 history</h3>
                {selectedHistory.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">No 1-on-1s yet.</p>
                ) : (
                  <ul className="mt-3 space-y-4">
                    {selectedHistory.map((m) => (
                      <li key={m.id} className="rounded-xl border p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">
                            {formatDate(m.meeting_date)} at {formatTime(m.meeting_time)}
                          </p>
                          <Badge variant={m.status === "completed" ? "secondary" : "outline"}>
                            {m.status === "completed" ? "Completed" : "Scheduled"}
                          </Badge>
                        </div>
                        {m.status === "completed" ? (
                          <OneOnOneSummary meeting={m} />
                        ) : (
                          <p className="text-sm text-muted-foreground">Coaching form not filled in yet.</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit agent" : "Add agent"}</DialogTitle>
            <DialogDescription>The email is where 1-on-1 summaries are sent.</DialogDescription>
          </DialogHeader>
          {form ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate(form);
              }}
            >
              <div>
                <Label htmlFor="a-name">Name</Label>
                <Input
                  id="a-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="a-email">Email</Label>
                <Input
                  id="a-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="a-emp">Emp ID</Label>
                  <Input
                    id="a-emp"
                    value={form.emp_id ?? ""}
                    onChange={(e) => setForm({ ...form, emp_id: e.target.value })}
                    placeholder="EG123"
                    className="mt-1.5"
                  />
                </div>
                <div>
                  <Label htmlFor="a-tl">Team leader</Label>
                  <Input
                    id="a-tl"
                    value={form.team_leader}
                    onChange={(e) => setForm({ ...form, team_leader: e.target.value })}
                    className="mt-1.5"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={save.isPending}>
                  Save agent
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
