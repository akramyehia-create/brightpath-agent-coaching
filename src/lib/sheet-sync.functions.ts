import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getStoredSyncStatus, performSheetSync } from "./sheet-sync.server";

/** Pulls the roster, targets and weekly KPIs from the team's Google Sheet. Superadmin only. */
export const syncFromSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: isSuperadmin, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "superadmin",
    });
    if (roleError || !isSuperadmin) {
      throw new Error("Only Superadmins can trigger a manual spreadsheet sync.");
    }
    return performSheetSync(supabase);
  });

/** Returns the server's last sync timestamp and any sync error warning. */
export const getSyncStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => getStoredSyncStatus());
