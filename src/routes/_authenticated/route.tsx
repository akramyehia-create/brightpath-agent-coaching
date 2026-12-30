import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AccessContext, UserRole, UserStatus } from "@/lib/queries";
import { AppSidebar } from "@/components/app-sidebar";
import { Button } from "@/components/ui/button";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    const [profileRes, rolesRes] = await Promise.all([
      supabase
        .from("user_profiles")
        .select("status, team, agent_id")
        .eq("user_id", data.user.id)
        .maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", data.user.id),
    ]);
    const rawRoles = (rolesRes.data ?? []).map((r) => r.role as UserRole);
    const role: UserRole | null = rawRoles.includes("superadmin")
      ? "superadmin"
      : rawRoles.includes("lead")
        ? "lead"
        : rawRoles.includes("agent")
          ? "agent"
          : null;
    const access: AccessContext = {
      role,
      status: (profileRes.data?.status as UserStatus | undefined) ?? "pending",
      team: profileRes.data?.team ?? "",
      agentId: profileRes.data?.agent_id ?? null,
    };
    return {
      user: { id: data.user.id, email: data.user.email ?? "" },
      access,
    };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user, access } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const isApproved = access.status === "active" && access.role !== null;

  if (!isApproved) {
    const isDeactivated = access.status === "deactivated";
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-2xl border bg-card p-8 text-center shadow-card">
          <h1 className="text-xl font-bold">
            {isDeactivated ? "Account deactivated" : "Pending approval"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {isDeactivated
              ? `Your account (${user.email}) has been deactivated. Contact a Superadmin if you need access restored.`
              : `You're signed in as ${user.email}, and your account is pending approval. A Superadmin needs to approve your account and assign your role before you can view any data.`}
          </p>
          <Button
            variant="outline"
            className="mt-6"
            onClick={async () => {
              await queryClient.cancelQueries();
              queryClient.clear();
              await supabase.auth.signOut();
              void navigate({ to: "/auth", replace: true });
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar email={user.email} access={access} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 flex h-12 items-center border-b bg-background/90 px-3 backdrop-blur-sm">
            <SidebarTrigger />
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
