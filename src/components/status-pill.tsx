import type { Rag } from "@/lib/kpi";
import { cn } from "@/lib/utils";

const STYLES: Record<Rag, string> = {
  green: "bg-status-green-soft text-status-green-ink",
  amber: "bg-status-amber-soft text-status-amber-ink",
  red: "bg-status-red-soft text-status-red-ink",
  none: "bg-muted text-muted-foreground",
};
const DOTS: Record<Rag, string> = {
  green: "bg-status-green",
  amber: "bg-status-amber",
  red: "bg-status-red",
  none: "bg-muted-foreground/40",
};
export const RAG_LABEL: Record<Rag, string> = {
  green: "Green",
  amber: "Amber",
  red: "Red",
  none: "No data",
};

export function StatusPill({
  status,
  children,
  className,
}: {
  status: Rag;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      title={RAG_LABEL[status]}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums whitespace-nowrap",
        STYLES[status],
        className,
      )}
    >
      <span className={cn("size-2 shrink-0 rounded-full", DOTS[status])} aria-hidden />
      {children ?? RAG_LABEL[status]}
      <span className="sr-only"> ({RAG_LABEL[status]})</span>
    </span>
  );
}
