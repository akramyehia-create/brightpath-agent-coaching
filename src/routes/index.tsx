import { createFileRoute, redirect } from "@tanstack/react-router";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/")({
  head: () => pageHead("Home", "KPIs, business reviews and 1-on-1 coaching for support team leads."),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
