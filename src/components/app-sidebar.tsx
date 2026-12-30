import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, CalendarClock, ClipboardList, LogOut, ShieldCheck, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { AccessContext } from "@/lib/queries";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const ROLE_LABELS: Record<NonNullable<AccessContext["role"]>, string> = {
  superadmin: "Superadmin",
  lead: "Team Lead",
  agent: "Agent",
};

export function AppSidebar({ email, access }: { email: string; access: AccessContext }) {
  const currentPath = useRouterState({ select: (s) => s.location.pathname });
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const items =
    access.role === "agent"
      ? [
          { title: "My KPIs", url: "/dashboard", icon: BarChart3 },
          { title: "My 1-on-1s", url: "/one-on-ones", icon: CalendarClock },
        ]
      : [
          { title: "KPI & Weekly Dashboard", url: "/dashboard", icon: BarChart3 },
          { title: "WBR & MBR Reviews", url: "/reviews", icon: ClipboardList },
          { title: "1-on-1 Scheduler & Coaching", url: "/one-on-ones", icon: CalendarClock },
          { title: "Agent Directory", url: "/agents", icon: Users },
          ...(access.role === "superadmin"
            ? [{ title: "User Management", url: "/users", icon: ShieldCheck }]
            : []),
        ];

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2.5 px-1 py-1.5">
          <img src="/favicon.svg" alt="" className="size-8 shrink-0 rounded-lg" />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-bold text-sidebar-foreground">Team Hub</p>
            <p className="truncate text-xs text-sidebar-foreground/60">
              {access.role ? ROLE_LABELS[access.role] : "Pending"}
              {access.role === "lead" && access.team ? ` · ${access.team}` : ""}
            </p>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Menu</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton asChild isActive={currentPath === item.url} tooltip={item.title}>
                    <Link to={item.url}>
                      <item.icon />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <p className="truncate px-2 text-xs text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
          {email}
        </p>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sign out" onClick={() => void handleSignOut()}>
              <LogOut />
              <span>Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
