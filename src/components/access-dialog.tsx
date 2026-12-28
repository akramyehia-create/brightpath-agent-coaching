import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { allowedLeadsQuery } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const emailSchema = z.string().trim().toLowerCase().email().max(255);

export function AccessDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const leads = useQuery({ ...allowedLeadsQuery, enabled: open });

  const add = useMutation({
    mutationFn: async (value: string) => {
      const parsed = emailSchema.safeParse(value);
      if (!parsed.success) throw new Error("Enter a valid email address.");
      const { error } = await supabase.from("allowed_leads").insert({ email: parsed.data });
      if (error) throw new Error(error.code === "23505" ? "That email is already invited." : error.message);
    },
    onSuccess: () => {
      setEmail("");
      toast.success("Team lead invited. They can now create an account with that email.");
      void queryClient.invalidateQueries({ queryKey: allowedLeadsQuery.queryKey });
    },
    onError: (e) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await supabase.from("allowed_leads").delete().eq("email", value);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Access removed.");
      void queryClient.invalidateQueries({ queryKey: allowedLeadsQuery.queryKey });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Team lead access</DialogTitle>
          <DialogDescription>
            Invite another team lead by email. Once they create an account with that address they
            see the same team as you.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(email);
          }}
        >
          <div className="min-w-0 flex-1">
            <Label htmlFor="invite-email">Email address</Label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="lead@company.com"
              className="mt-1.5"
              required
            />
          </div>
          <Button type="submit" disabled={add.isPending}>
            Invite
          </Button>
        </form>
        <div className="mt-2">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Invited leads
          </p>
          {leads.data && leads.data.length > 0 ? (
            <ul className="mt-2 divide-y rounded-lg border">
              {leads.data.map((l) => (
                <li key={l.email} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 truncate text-sm">{l.email}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${l.email}`}
                    onClick={() => remove.mutate(l.email)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {leads.isLoading ? "Loading…" : "Nobody invited yet."}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
