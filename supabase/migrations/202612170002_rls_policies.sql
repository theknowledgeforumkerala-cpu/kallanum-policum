-- Row-Level Security Policies for കള്ളനും പോലീസും
-- Enforces strict secret-role isolation and server-authoritative mutations

-- Helper functions
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.player_profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_room_member(target_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.room_members rm
    JOIN public.player_profiles pp ON pp.id = rm.profile_id
    WHERE rm.room_id = target_room_id
      AND pp.auth_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.current_member_id(target_room_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rm.id
  FROM public.room_members rm
  JOIN public.player_profiles pp ON pp.id = rm.profile_id
  WHERE rm.room_id = target_room_id
    AND pp.auth_user_id = auth.uid()
  LIMIT 1;
$$;

-- Enable RLS on ALL tables
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.round_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.round_paper_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.police_guesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_leaderboard ENABLE ROW LEVEL SECURITY;

-- 1. player_profiles: own profile read/write; room members can read display info
CREATE POLICY "profiles_select_own_or_shared_room" ON public.player_profiles
  FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.room_members rm1
      JOIN public.room_members rm2 ON rm1.room_id = rm2.room_id
      WHERE rm1.profile_id = player_profiles.id
        AND rm2.profile_id = public.current_profile_id()
    )
  );

CREATE POLICY "profiles_insert_own" ON public.player_profiles
  FOR INSERT TO authenticated
  WITH CHECK (auth_user_id = auth.uid());

CREATE POLICY "profiles_update_own" ON public.player_profiles
  FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

-- 2. rooms: members can read their rooms
CREATE POLICY "rooms_select_member" ON public.rooms
  FOR SELECT TO authenticated
  USING (public.is_room_member(id));

-- 3. room_members: members can read their room roster
CREATE POLICY "room_members_select_member" ON public.room_members
  FOR SELECT TO authenticated
  USING (public.is_room_member(room_id));

-- 4. role_categories & role_library: system roles or own room roles
CREATE POLICY "role_categories_select" ON public.role_categories
  FOR SELECT TO authenticated
  USING (is_system = true OR public.is_room_member(room_id));

CREATE POLICY "role_library_select" ON public.role_library
  FOR SELECT TO authenticated
  USING (room_id IS NULL OR public.is_room_member(room_id));

-- 5. games, game_players, game_settings, game_roles: room members read-only (mutations via Edge Functions)
CREATE POLICY "games_select_member" ON public.games
  FOR SELECT TO authenticated
  USING (public.is_room_member(room_id));

CREATE POLICY "game_players_select_member" ON public.game_players
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND public.is_room_member(g.room_id))
  );

CREATE POLICY "game_settings_select_member" ON public.game_settings
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND public.is_room_member(g.room_id))
  );

CREATE POLICY "game_roles_select_member" ON public.game_roles
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND public.is_room_member(g.room_id))
  );

-- 6. rounds & round_papers: room members read-only
CREATE POLICY "rounds_select_member" ON public.rounds
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND public.is_room_member(g.room_id))
  );

CREATE POLICY "round_papers_select_member" ON public.round_papers
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rounds r
      JOIN public.games g ON g.id = r.game_id
      WHERE r.id = round_id AND public.is_room_member(g.room_id)
    )
  );

-- 7. round_paper_secrets: STRICTLY NO CLIENT ACCESS (zero policies; service_role only)

-- 8. player_role_assignments: own role OR after public_reveal
CREATE POLICY "assignments_select_own_or_revealed" ON public.player_role_assignments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rounds r
      JOIN public.games g ON g.id = r.game_id
      WHERE r.id = round_id
        AND public.is_room_member(g.room_id)
        AND (
          member_id = public.current_member_id(g.room_id)
          OR r.phase IN ('public_reveal', 'scoring', 'completed')
        )
    )
  );

-- 9. game_events, police_guesses, score_history, room_leaderboard: room members read-only
CREATE POLICY "game_events_select_member" ON public.game_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND public.is_room_member(g.room_id))
  );

CREATE POLICY "police_guesses_select_member" ON public.police_guesses
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rounds r
      JOIN public.games g ON g.id = r.game_id
      WHERE r.id = round_id AND public.is_room_member(g.room_id)
    )
  );

CREATE POLICY "score_history_select_member" ON public.score_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND public.is_room_member(g.room_id))
  );

CREATE POLICY "room_leaderboard_select_member" ON public.room_leaderboard
  FOR SELECT TO authenticated
  USING (public.is_room_member(room_id));
