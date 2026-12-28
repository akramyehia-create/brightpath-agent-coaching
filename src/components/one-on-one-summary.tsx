import type { OneOnOne } from "@/lib/queries";
import { formatDate } from "@/lib/kpi";

function Block({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-sm whitespace-pre-wrap text-foreground">{text.trim() || "—"}</p>
    </div>
  );
}

export function OneOnOneSummary({ meeting }: { meeting: OneOnOne }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Block label="KPI recap" text={meeting.kpi_recap} />
      <Block label="Strengths" text={meeting.strengths} />
      <Block label="Areas to improve" text={meeting.improvements} />
      <Block label="Action items" text={meeting.action_items} />
      <Block label="Next check-in" text={meeting.next_checkin ? formatDate(meeting.next_checkin) : ""} />
    </div>
  );
}
