CREATE TABLE public.agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  email text NOT NULL,
  job_title text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agents_owner_idx ON public.agents (owner_id, name);

CREATE TABLE public.weekly_kpis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  csat numeric,
  aht numeric,
  fcr numeric,
  qa numeric,
  tickets numeric,
  adherence numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, week_start)
);
CREATE INDEX weekly_kpis_owner_week_idx ON public.weekly_kpis (owner_id, week_start);

CREATE TABLE public.kpi_targets (
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  metric text NOT NULL,
  target numeric NOT NULL,
  PRIMARY KEY (owner_id, metric)
);

CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  review_type text NOT NULL CHECK (review_type IN ('weekly', 'monthly')),
  period_start date NOT NULL,
  highlights text NOT NULL DEFAULT '',
  root_cause text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, review_type, period_start)
);

CREATE TABLE public.review_action_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  review_id uuid NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  description text NOT NULL,
  assignee text NOT NULL DEFAULT '',
  due_date date,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX review_action_items_review_idx ON public.review_action_items (review_id);
CREATE INDEX review_action_items_owner_idx ON public.review_action_items (owner_id);

CREATE TABLE public.one_on_ones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  meeting_date date NOT NULL,
  meeting_time time NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed')),
  kpi_recap text NOT NULL DEFAULT '',
  strengths text NOT NULL DEFAULT '',
  improvements text NOT NULL DEFAULT '',
  action_items text NOT NULL DEFAULT '',
  next_checkin date,
  completed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX one_on_ones_owner_idx ON public.one_on_ones (owner_id, meeting_date DESC);
CREATE INDEX one_on_ones_agent_idx ON public.one_on_ones (agent_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agents, public.weekly_kpis, public.kpi_targets, public.reviews, public.review_action_items, public.one_on_ones TO authenticated;
GRANT ALL ON public.agents, public.weekly_kpis, public.kpi_targets, public.reviews, public.review_action_items, public.one_on_ones TO service_role;

ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_action_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.one_on_ones ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their agents" ON public.agents FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners manage their weekly KPIs" ON public.weekly_kpis FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners manage their KPI targets" ON public.kpi_targets FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners manage their reviews" ON public.reviews FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners manage their review action items" ON public.review_action_items FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners manage their one on ones" ON public.one_on_ones FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));