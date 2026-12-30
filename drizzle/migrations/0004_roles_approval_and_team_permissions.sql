CREATE TABLE public.user_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','deactivated')),
  team text NOT NULL DEFAULT '',
  agent_id uuid REFERENCES public.agents(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz
);
CREATE UNIQUE INDEX user_profiles_agent_id_key ON public.user_profiles (agent_id) WHERE agent_id IS NOT NULL;
GRANT SELECT ON public.user_profiles TO authenticated;
GRANT ALL ON public.user_profiles TO service_role;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

INSERT INTO public.user_profiles (user_id, email, status, created_at, approved_at)
SELECT id, coalesce(email, ''), 'active', created_at, now() FROM auth.users;

ALTER TABLE public.one_on_ones ADD COLUMN shared_at timestamptz;
ALTER TABLE public.reviews ADD COLUMN team text NOT NULL DEFAULT '';
ALTER TABLE public.reviews DROP CONSTRAINT reviews_type_period_key;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_type_period_team_key UNIQUE (review_type, period_start, team);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    JOIN public.user_profiles p ON p.user_id = r.user_id
    WHERE r.user_id = _user_id AND r.role = _role AND p.status = 'active'
  )
$$;

CREATE FUNCTION public.is_superadmin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'superadmin')
$$;

CREATE FUNCTION public.is_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'superadmin') OR public.has_role(auth.uid(), 'lead')
$$;

CREATE FUNCTION public.my_agent_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.agent_id FROM public.user_profiles p
  WHERE p.user_id = auth.uid() AND public.has_role(auth.uid(), 'agent')
$$;

CREATE FUNCTION public.manages_team(_team text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'superadmin')
    OR (
      coalesce(_team, '') <> ''
      AND public.has_role(auth.uid(), 'lead')
      AND EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.user_id = auth.uid() AND p.team = _team)
    )
$$;

CREATE FUNCTION public.manages_agent(_agent_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.manages_team(coalesce((SELECT a.team_leader FROM public.agents a WHERE a.id = _agent_id), ''))
$$;

CREATE FUNCTION public.admin_update_user(
  _user_id uuid, _status text, _role public.app_role, _team text, _agent_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  others integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'superadmin') THEN
    RAISE EXCEPTION 'Only a Superadmin can manage users.' USING ERRCODE = '42501';
  END IF;
  IF _status NOT IN ('pending', 'active', 'deactivated') THEN
    RAISE EXCEPTION 'Unknown status.';
  END IF;
  IF _status = 'active' AND _role IS NULL THEN
    RAISE EXCEPTION 'Choose a role before approving this account.';
  END IF;
  IF _role = 'agent' AND _agent_id IS NULL THEN
    RAISE EXCEPTION 'Link this account to an agent record.';
  END IF;

  LOCK TABLE public.user_roles IN SHARE ROW EXCLUSIVE MODE;

  IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id = _user_id) THEN
    RAISE EXCEPTION 'Account not found.';
  END IF;

  IF public.has_role(_user_id, 'superadmin')
     AND (_role IS DISTINCT FROM 'superadmin'::public.app_role OR _status <> 'active') THEN
    SELECT count(*) INTO others
    FROM public.user_roles r
    JOIN public.user_profiles p ON p.user_id = r.user_id
    WHERE r.role = 'superadmin' AND p.status = 'active' AND r.user_id <> _user_id;
    IF others = 0 THEN
      RAISE EXCEPTION 'This is the last Superadmin. Make someone else a Superadmin first.';
    END IF;
  END IF;

  DELETE FROM public.user_roles WHERE user_id = _user_id AND (_role IS NULL OR role <> _role);
  IF _role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role) ON CONFLICT DO NOTHING;
  END IF;

  UPDATE public.user_profiles SET
    status = _status,
    team = CASE WHEN _role = 'lead' THEN coalesce(_team, '') ELSE '' END,
    agent_id = CASE WHEN _role = 'agent' THEN _agent_id ELSE NULL END,
    approved_at = CASE WHEN _status = 'active' THEN coalesce(approved_at, now()) ELSE approved_at END
  WHERE user_id = _user_id;
END $$;

CREATE OR REPLACE FUNCTION public.handle_new_user_role() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_profiles (user_id, email, status)
  VALUES (NEW.id, coalesce(NEW.email, ''), 'pending')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_allowed_lead_added ON public.allowed_leads;
DROP TRIGGER IF EXISTS on_allowed_lead_removed ON public.allowed_leads;
DROP FUNCTION IF EXISTS public.handle_allowed_lead_added();
DROP FUNCTION IF EXISTS public.handle_allowed_lead_removed();
DROP POLICY "Leads manage invited leads" ON public.allowed_leads;
COMMENT ON TABLE public.allowed_leads IS 'DEPRECATED: replaced by user_profiles approval by a Superadmin';

DROP POLICY "Leads manage agents" ON public.agents;
DROP POLICY "Leads manage KPI targets" ON public.kpi_targets;
DROP POLICY "Leads manage one on ones" ON public.one_on_ones;
DROP POLICY "Leads manage review action items" ON public.review_action_items;
DROP POLICY "Leads manage reviews" ON public.reviews;
DROP POLICY "Leads manage weekly KPIs" ON public.weekly_kpis;

CREATE POLICY "Users read own profile, superadmins read all" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_superadmin()));

CREATE POLICY "Superadmins read all roles" ON public.user_roles
  FOR SELECT TO authenticated USING ((SELECT public.is_superadmin()));

CREATE POLICY "Staff read agents, agents read themselves" ON public.agents
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()) OR id = (SELECT public.my_agent_id()));
CREATE POLICY "Superadmins manage agents" ON public.agents
  FOR ALL TO authenticated
  USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));

CREATE POLICY "Staff read KPIs, agents read their own" ON public.weekly_kpis
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()) OR agent_id = (SELECT public.my_agent_id()));
CREATE POLICY "Superadmins manage KPIs" ON public.weekly_kpis
  FOR ALL TO authenticated
  USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));

CREATE POLICY "Approved users read targets" ON public.kpi_targets
  FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()) OR (SELECT public.my_agent_id()) IS NOT NULL);
CREATE POLICY "Superadmins manage targets" ON public.kpi_targets
  FOR ALL TO authenticated
  USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));

CREATE POLICY "Staff read 1-on-1s, agents read shared ones" ON public.one_on_ones
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_staff())
    OR (agent_id = (SELECT public.my_agent_id()) AND shared_at IS NOT NULL AND status = 'completed')
  );
CREATE POLICY "Own team creates 1-on-1s" ON public.one_on_ones
  FOR INSERT TO authenticated WITH CHECK (public.manages_agent(agent_id));
CREATE POLICY "Own team edits 1-on-1s" ON public.one_on_ones
  FOR UPDATE TO authenticated
  USING (public.manages_agent(agent_id)) WITH CHECK (public.manages_agent(agent_id));
CREATE POLICY "Own team deletes 1-on-1s" ON public.one_on_ones
  FOR DELETE TO authenticated USING (public.manages_agent(agent_id));

CREATE POLICY "Staff read reviews" ON public.reviews
  FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Own team creates reviews" ON public.reviews
  FOR INSERT TO authenticated WITH CHECK (public.manages_team(team));
CREATE POLICY "Own team edits reviews" ON public.reviews
  FOR UPDATE TO authenticated
  USING (public.manages_team(team)) WITH CHECK (public.manages_team(team));
CREATE POLICY "Own team deletes reviews" ON public.reviews
  FOR DELETE TO authenticated USING (public.manages_team(team));

CREATE POLICY "Staff read review action items" ON public.review_action_items
  FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Own team creates review action items" ON public.review_action_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.reviews r WHERE r.id = review_id AND public.manages_team(r.team)));
CREATE POLICY "Own team edits review action items" ON public.review_action_items
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.reviews r WHERE r.id = review_id AND public.manages_team(r.team)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.reviews r WHERE r.id = review_id AND public.manages_team(r.team)));
CREATE POLICY "Own team deletes review action items" ON public.review_action_items
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.reviews r WHERE r.id = review_id AND public.manages_team(r.team)));

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_superadmin() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_staff() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.my_agent_id() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.manages_team(text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.manages_agent(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_user(uuid, text, public.app_role, text, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_role() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_superadmin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_agent_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manages_team(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manages_agent(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_user(uuid, text, public.app_role, text, uuid) TO authenticated, service_role;