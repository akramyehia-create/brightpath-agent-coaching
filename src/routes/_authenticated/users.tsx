import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  agentsQuery,
  userProfilesQuery,
  type ManagedUser,
  type UserRole,
  type UserStatus,
} from "@/lib/queries";
import { formatDate } from "@/lib/kpi";
import { pageHead } from "@/lib/head";
import { EmptyState, PageHeader } from "@/components/page-header";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Badge } from "@/components/ui/badge";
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

export const Route = createFileRoute("/_authenticated/users")({
  beforeLoad: ({ context }) => {
    if (context.access.role !== "superadmin") {
      throw redirect({ to: "/dashboard" });
    }
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(userProfilesQuery),
      context.queryClient.ensureQueryData(agentsQuery),
    ]);
  },
  head: () => pageHead("User Management", "Approve new accounts, assign roles and teams, or deactivate users."),
  component: UsersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const ROLE_LABEL: Record<UserRole, string> = {
  superadmin: "Superadmin",
  lead: "Team Lead",
  agent: "Agent",
};

const STATUS_LABEL: Record<UserStatus, string> = {
  pending: "Pending",
  active: "Active",
  deactivated: "Deactivated",
};

function UsersPage() {
  const queryClient = useQueryClient();
  const { data: users } = useSuspenseQuery(userProfilesQuery);
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const [editing, setEditing] = useState<ManagedUser | null>(null);

  const activeSuperadminCount = users.filter(
    (u) => u.status === "active" && u.role === "superadmin",
  ).length;

  const teams = [...new Set(agents.map((a) => a.team_leader).filter(Boolean))].sort();
  const agentNameById = new Map(agents.map((a) => [a.id, a.name]));

  const sortedUsers = [...users].sort((a, b) => {
    const order: Record<UserStatus, number> = { pending: 0, active: 1, deactivated: 2 };
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    return a.email.localeCompare(b.email);
  });

  return (
    <div>
      <PageHeader
        title="User Management"
        description="Approve pending sign-ups, assign Superadmin, Team Lead, or Agent roles, and deactivate accounts."
      />

      {sortedUsers.length === 0 ? (
        <EmptyState title="No users found" description="Signed-up accounts will appear here for approval." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Team / Linked Agent</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-28 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedUsers.map((u) => {
                const detail =
                  u.role === "lead"
                    ? u.team || "No team assigned"
                    : u.role === "agent"
                      ? (u.agent_id ? agentNameById.get(u.agent_id) ?? "Linked agent" : "Unlinked")
                      : "All teams";
                return (
                  <TableRow key={u.user_id}>
                    <TableCell className="font-medium">{u.email}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          u.status === "active"
                            ? "secondary"
                            : u.status === "pending"
                              ? "default"
                              : "outline"
                        }
                      >
                        {STATUS_LABEL[u.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>{u.role ? ROLE_LABEL[u.role] : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{detail}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(u.created_at.slice(0, 10))}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setEditing(u)}>
                        {u.status === "pending" ? "Review" : "Manage"}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {editing ? (
        <EditUserDialog
          key={editing.user_id}
          user={editing}
          teams={teams}
          agents={agents}
          isLastSuperadmin={
            editing.status === "active" && editing.role === "superadmin" && activeSuperadminCount <= 1
          }
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void queryClient.invalidateQueries({ queryKey: userProfilesQuery.queryKey });
          }}
        />
      ) : null}
    </div>
  );
}

function EditUserDialog({
  user,
  teams,
  agents,
  isLastSuperadmin,
  onClose,
  onSaved,
}: {
  user: ManagedUser;
  teams: string[];
  agents: { id: string; name: string; email: string; team_leader: string }[];
  isLastSuperadmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<UserStatus>(user.status === "pending" ? "active" : user.status);
  const [role, setRole] = useState<UserRole | "">(user.role ?? "");
  const [team, setTeam] = useState(user.team);
  const [agentId, setAgentId] = useState(user.agent_id ?? "");

  const save = useMutation({
    mutationFn: async () => {
      if (status === "active" && !role) {
        throw new Error("Choose a role before approving this account.");
      }
      if (role === "agent" && !agentId) {
        throw new Error("Link this account to an agent record.");
      }
      if (isLastSuperadmin && (role !== "superadmin" || status !== "active")) {
        throw new Error("This is the last Superadmin. Make someone else a Superadmin first.");
      }
      const { error } = await supabase.rpc("admin_update_user", {
        _user_id: user.user_id,
        _status: status,
        _role: (role || null) as UserRole,
        _team: role === "lead" ? team.trim() : "",
        _agent_id: role === "agent" ? agentId : (null as unknown as string),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(`Updated ${user.email}.`);
      onSaved();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manage user</DialogTitle>
          <DialogDescription>{user.email}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div>
            <Label htmlFor="u-status">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as UserStatus)}>
              <SelectTrigger id="u-status" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="deactivated">Deactivated</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="u-role">Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as UserRole)}>
              <SelectTrigger id="u-role" className="mt-1.5">
                <SelectValue placeholder="Choose a role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="superadmin">Superadmin</SelectItem>
                <SelectItem value="lead">Team Lead</SelectItem>
                <SelectItem value="agent">Agent</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {role === "lead" ? (
            <div>
              <Label htmlFor="u-team">Team</Label>
              {teams.length > 0 ? (
                <Select value={team} onValueChange={setTeam}>
                  <SelectTrigger id="u-team" className="mt-1.5">
                    <SelectValue placeholder="Choose a team" />
                  </SelectTrigger>
                  <SelectContent>
                    {teams.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="u-team"
                  value={team}
                  onChange={(e) => setTeam(e.target.value)}
                  placeholder="Team leader name"
                  className="mt-1.5"
                />
              )}
            </div>
          ) : null}

          {role === "agent" ? (
            <div>
              <Label htmlFor="u-agent">Linked agent record</Label>
              <Select value={agentId} onValueChange={setAgentId}>
                <SelectTrigger id="u-agent" className="mt-1.5">
                  <SelectValue placeholder="Choose an agent" />
                </SelectTrigger>
                <SelectContent>
                  {agents.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} {a.email ? `(${a.email})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {isLastSuperadmin ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              This is the only active Superadmin. You cannot change their role or deactivate them until another Superadmin is active.
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
