CREATE TYPE public.app_role AS ENUM ('lead');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read their own roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE TABLE public.allowed_leads (
  email text PRIMARY KEY CHECK (email = lower(email)),
  added_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.allowed_leads TO authenticated;
GRANT ALL ON public.allowed_leads TO service_role;
ALTER TABLE public.allowed_leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Leads manage invited leads" ON public.allowed_leads FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'lead')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'lead')));

CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles)
     OR EXISTS (SELECT 1 FROM public.allowed_leads WHERE email = lower(NEW.email)) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'lead')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_role() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created_assign_role
  AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_role();

CREATE OR REPLACE FUNCTION public.handle_allowed_lead_added()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  SELECT u.id, 'lead' FROM auth.users u WHERE lower(u.email) = NEW.email
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_allowed_lead_added() FROM public, anon, authenticated;
CREATE TRIGGER on_allowed_lead_added
  AFTER INSERT ON public.allowed_leads FOR EACH ROW EXECUTE FUNCTION public.handle_allowed_lead_added();

CREATE OR REPLACE FUNCTION public.handle_allowed_lead_removed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.user_roles r USING auth.users u
  WHERE r.user_id = u.id AND lower(u.email) = OLD.email AND r.role = 'lead';
  RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_allowed_lead_removed() FROM public, anon, authenticated;
CREATE TRIGGER on_allowed_lead_removed
  AFTER DELETE ON public.allowed_leads FOR EACH ROW EXECUTE FUNCTION public.handle_allowed_lead_removed();

DROP POLICY "Owners manage their agents" ON public.agents;
DROP POLICY "Owners manage their weekly KPIs" ON public.weekly_kpis;
DROP POLICY "Owners manage their KPI targets" ON public.kpi_targets;
DROP POLICY "Owners manage their reviews" ON public.reviews;
DROP POLICY "Owners manage their review action items" ON public.review_action_items;
DROP POLICY "Owners manage their one on ones" ON public.one_on_ones;

ALTER TABLE public.kpi_targets DROP CONSTRAINT kpi_targets_pkey;
ALTER TABLE public.kpi_targets ADD PRIMARY KEY (metric);
COMMENT ON COLUMN public.kpi_targets.owner_id IS 'Who last set this target; targets are shared by all leads';

ALTER TABLE public.reviews DROP CONSTRAINT reviews_owner_id_review_type_period_start_key;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_type_period_key UNIQUE (review_type, period_start);

CREATE INDEX weekly_kpis_week_idx ON public.weekly_kpis (week_start);
CREATE INDEX one_on_ones_date_idx ON public.one_on_ones (meeting_date DESC);

CREATE POLICY "Leads manage agents" ON public.agents FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'lead')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'lead')));
CREATE POLICY "Leads manage weekly KPIs" ON public.weekly_kpis FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'lead')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'lead')));
CREATE POLICY "Leads manage KPI targets" ON public.kpi_targets FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'lead')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'lead')));
CREATE POLICY "Leads manage reviews" ON public.reviews FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'lead')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'lead')));
CREATE POLICY "Leads manage review action items" ON public.review_action_items FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'lead')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'lead')));
CREATE POLICY "Leads manage one on ones" ON public.one_on_ones FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'lead')))
  WITH CHECK ((select public.has_role((select auth.uid()), 'lead')));