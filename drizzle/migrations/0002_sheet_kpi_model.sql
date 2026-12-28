ALTER TABLE public.agents ADD COLUMN emp_id text;
ALTER TABLE public.agents ADD COLUMN team_leader text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX agents_emp_id_key ON public.agents (emp_id) WHERE emp_id IS NOT NULL;

ALTER TABLE public.weekly_kpis ADD COLUMN tht numeric;
ALTER TABLE public.weekly_kpis ADD COLUMN coaching_notes text NOT NULL DEFAULT '';
COMMENT ON COLUMN public.weekly_kpis.fcr IS 'DEPRECATED: not tracked; KPIs are aht (seconds), qa (%), csat (/5), tht (hours)';
COMMENT ON COLUMN public.weekly_kpis.tickets IS 'DEPRECATED: not tracked; KPIs are aht (seconds), qa (%), csat (/5), tht (hours)';
COMMENT ON COLUMN public.weekly_kpis.adherence IS 'DEPRECATED: not tracked; KPIs are aht (seconds), qa (%), csat (/5), tht (hours)';