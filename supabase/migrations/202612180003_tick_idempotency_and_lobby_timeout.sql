-- Refine rpc_tick_connections for:
-- 1. True idempotency + 2s per-room tick throttle under 15 simultaneous callers
-- 2. Lobby 10-min timeout independent of unreliable Android visibilitychange events
-- 3. Consistent picking -> police_guess -> public_reveal transitions without premature reveal

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS last_tick_at timestamptz NULL;

CREATE OR REPLACE FUNCTION public.rpc_tick_connections(
  p_room_id uuid,
  p_timeout_sec integer DEFAULT 15,
  p_grace_sec integer DEFAULT 60,
  p_lobby_background_timeout_sec integer DEFAULT 600
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_room record;
  v_active_game record;
  v_round record;
  v_settings record;
  v_removed_host boolean := false;
  v_next_host_id uuid;
  v_m record;
  v_next_folder uuid;
  v_unpicked_paper record;
  v_remaining_papers integer;
  v_unrevealed integer;
  v_total_guess_sec integer;
  v_is_lobby boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_room_id::text));

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.is_closed THEN
    RETURN;
  END IF;

  -- Coalesce simultaneous ticks from up to 15 clients within a 2-second window
  IF v_room.last_tick_at IS NOT NULL AND now() < v_room.last_tick_at + interval '2 seconds' THEN
    RETURN;
  END IF;

  UPDATE public.rooms SET last_tick_at = now() WHERE id = p_room_id;

  PERFORM public.rpc_expire_stale_rooms(p_room_id);

  -- Re-check closed state after expiration
  SELECT is_closed INTO v_room.is_closed FROM public.rooms WHERE id = p_room_id;
  IF v_room.is_closed THEN
    RETURN;
  END IF;

  SELECT * INTO v_active_game
  FROM public.games
  WHERE room_id = p_room_id
    AND status IN ('lobby', 'start_countdown', 'ready_locked', 'in_progress', 'paused')
  ORDER BY created_at DESC
  LIMIT 1;

  v_is_lobby := (v_active_game IS NULL OR v_active_game.status = 'lobby');

  -- In lobby, use p_lobby_background_timeout_sec (10 min) even if Android suspended JS without
  -- delivering visibilitychange. Explicit pagehide sets connection_status = 'disconnected' directly.
  -- In active gameplay, use p_timeout_sec (15s).
  UPDATE public.room_members
  SET connection_status = 'reconnecting',
      is_connected = false,
      disconnected_at = now(),
      grace_expires_at = now() + make_interval(secs => p_grace_sec)
  WHERE room_id = p_room_id
    AND connection_status = 'connected'
    AND last_heartbeat_at < now() - make_interval(
      secs => CASE
        WHEN v_is_lobby THEN p_lobby_background_timeout_sec
        ELSE p_timeout_sec
      END
    );

  -- Remove expired reconnecting/disconnected players
  FOR v_m IN
    SELECT id
    FROM public.room_members
    WHERE room_id = p_room_id
      AND connection_status IN ('reconnecting', 'disconnected')
      AND grace_expires_at IS NOT NULL
      AND now() >= grace_expires_at
    FOR UPDATE
  LOOP
    UPDATE public.room_members
    SET connection_status = 'removed_due_to_disconnect',
        is_connected = false,
        is_ready = false,
        removed_at = now(),
        removal_reason = 'grace_expired'
    WHERE id = v_m.id;

    IF v_m.id = v_room.host_member_id THEN
      v_removed_host := true;
    END IF;

    IF v_active_game IS NOT NULL THEN
      UPDATE public.game_players
      SET is_removed = true,
          removed_at = now(),
          removal_reason = 'grace_expired'
      WHERE game_id = v_active_game.id AND member_id = v_m.id;

      INSERT INTO public.game_events (game_id, actor_member_id, event_type, payload)
      VALUES (v_active_game.id, v_m.id, 'player_removed_disconnect', jsonb_build_object('memberId', v_m.id));
    END IF;
  END LOOP;

  -- Promote at most ONE connected player to Host if Host was removed or is missing
  IF v_removed_host OR v_room.host_member_id IS NULL THEN
    SELECT id INTO v_next_host_id
    FROM public.room_members
    WHERE room_id = p_room_id
      AND (v_room.host_member_id IS NULL OR id <> v_room.host_member_id)
      AND connection_status = 'connected'
    ORDER BY turn_order ASC
    LIMIT 1;

    IF v_next_host_id IS NOT NULL THEN
      UPDATE public.rooms SET host_member_id = v_next_host_id WHERE id = p_room_id;
      UPDATE public.room_members SET role = 'host' WHERE id = v_next_host_id;
      IF v_room.host_member_id IS NOT NULL THEN
        UPDATE public.room_members SET role = 'player' WHERE id = v_room.host_member_id;
      END IF;
    END IF;
  END IF;

  -- Self-heal active round if a player disconnected, was removed, or a server timer expired
  IF v_active_game IS NOT NULL AND v_active_game.status = 'in_progress' THEN
    SELECT * INTO v_round
    FROM public.rounds
    WHERE game_id = v_active_game.id
      AND round_number = v_active_game.current_round_number
    FOR UPDATE;

    SELECT * INTO v_settings
    FROM public.game_settings
    WHERE game_id = v_active_game.id;

    IF FOUND AND v_round.phase <> 'completed' THEN
      -- A. Active folder handling during fold_shake_drop
      IF v_round.phase = 'fold_shake_drop' THEN
        IF EXISTS (
          SELECT 1 FROM public.room_members
          WHERE id = v_round.folder_member_id
            AND connection_status = 'removed_due_to_disconnect'
        ) THEN
          SELECT gp.member_id INTO v_next_folder
          FROM public.game_players gp
          JOIN public.room_members rm ON rm.id = gp.member_id
          WHERE gp.game_id = v_active_game.id
            AND gp.is_removed = false
            AND rm.connection_status = 'connected'
          ORDER BY gp.turn_order ASC
          LIMIT 1;

          IF v_next_folder IS NOT NULL THEN
            UPDATE public.rounds
            SET folder_member_id = v_next_folder,
                is_paused_for_disconnect = false,
                paused_reason = NULL
            WHERE id = v_round.id;
          END IF;
        ELSIF EXISTS (
          SELECT 1 FROM public.room_members
          WHERE id = v_round.folder_member_id
            AND connection_status IN ('reconnecting', 'disconnected')
        ) THEN
          UPDATE public.rounds
          SET is_paused_for_disconnect = true,
              paused_reason = 'Waiting for active folder to reconnect'
          WHERE id = v_round.id AND is_paused_for_disconnect = false;
        ELSE
          UPDATE public.rounds
          SET is_paused_for_disconnect = false,
              paused_reason = NULL
          WHERE id = v_round.id AND is_paused_for_disconnect = true;
        END IF;
      END IF;

      -- B. Auto-pick remaining paper for any removed player during picking phase
      -- Inserts with revealed_at = NULL so no role is ever marked revealed before public_reveal.
      IF v_round.phase = 'picking' THEN
        FOR v_m IN
          SELECT gp.member_id
          FROM public.game_players gp
          WHERE gp.game_id = v_active_game.id
            AND gp.is_removed = true
            AND NOT EXISTS (
              SELECT 1 FROM public.round_papers rp
              WHERE rp.round_id = v_round.id AND rp.picked_by_member_id = gp.member_id
            )
        LOOP
          SELECT rp.id, rp.paper_index INTO v_unpicked_paper
          FROM public.round_papers rp
          WHERE rp.round_id = v_round.id
            AND rp.picked_by_member_id IS NULL
          ORDER BY rp.paper_index ASC
          LIMIT 1
          FOR UPDATE;

          IF FOUND THEN
            UPDATE public.round_papers
            SET picked_by_member_id = v_m.member_id,
                picked_at = now()
            WHERE id = v_unpicked_paper.id;

            INSERT INTO public.player_role_assignments (round_id, member_id, game_role_id, revealed_at)
            SELECT v_round.id, v_m.member_id, rps.game_role_id, NULL
            FROM public.round_paper_secrets rps
            WHERE rps.round_id = v_round.id AND rps.paper_index = v_unpicked_paper.paper_index
            ON CONFLICT DO NOTHING;

            IF EXISTS (
              SELECT 1
              FROM public.round_paper_secrets rps
              JOIN public.game_roles gr ON gr.id = rps.game_role_id
              WHERE rps.round_id = v_round.id
                AND rps.paper_index = v_unpicked_paper.paper_index
                AND gr.is_police = true
            ) THEN
              UPDATE public.rounds SET police_member_id = v_m.member_id WHERE id = v_round.id;
              v_round.police_member_id := v_m.member_id;
            END IF;
          END IF;
        END LOOP;

        SELECT count(*) INTO v_remaining_papers
        FROM public.round_papers
        WHERE round_id = v_round.id AND picked_by_member_id IS NULL;

        IF v_remaining_papers = 0 THEN
          v_total_guess_sec := coalesce(v_settings.discussion_timer_sec, 0) + coalesce(v_settings.police_guess_timer_sec, 30);
          UPDATE public.rounds
          SET phase = 'police_guess',
              phase_deadline_at = now() + make_interval(secs => v_total_guess_sec)
          WHERE id = v_round.id AND phase = 'picking';
          v_round.phase := 'police_guess';
          v_round.phase_deadline_at := now() + make_interval(secs => v_total_guess_sec);
        END IF;
      END IF;

      -- C. Auto-resolve police_guess if Police was removed or guess deadline expired
      IF v_round.phase = 'police_guess' THEN
        IF (
          v_round.police_member_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.room_members
            WHERE id = v_round.police_member_id
              AND connection_status = 'removed_due_to_disconnect'
          )
        ) OR (
          v_round.phase_deadline_at IS NOT NULL AND now() >= v_round.phase_deadline_at
        ) THEN
          UPDATE public.rounds
          SET guess_outcome = 'no_guess',
              phase = 'public_reveal',
              phase_deadline_at = now() + make_interval(secs => coalesce(v_settings.reveal_timer_sec, 20))
          WHERE id = v_round.id AND phase = 'police_guess';
          v_round.phase := 'public_reveal';
          v_round.phase_deadline_at := now() + make_interval(secs => coalesce(v_settings.reveal_timer_sec, 20));
        END IF;
      END IF;

      -- D. Auto-reveal & score only inside public_reveal phase
      IF v_round.phase = 'public_reveal' THEN
        UPDATE public.player_role_assignments pra
        SET revealed_at = now()
        FROM public.room_members rm
        WHERE pra.round_id = v_round.id
          AND pra.member_id = rm.id
          AND pra.revealed_at IS NULL
          AND rm.connection_status = 'removed_due_to_disconnect';

        IF v_round.phase_deadline_at IS NOT NULL
          AND now() >= v_round.phase_deadline_at
          AND coalesce(v_settings.auto_reveal, true) = true
        THEN
          UPDATE public.player_role_assignments
          SET revealed_at = now()
          WHERE round_id = v_round.id AND revealed_at IS NULL;
        END IF;

        SELECT count(*) INTO v_unrevealed
        FROM public.player_role_assignments
        WHERE round_id = v_round.id AND revealed_at IS NULL;

        IF v_unrevealed = 0 THEN
          PERFORM public.rpc_complete_round_and_score(v_round.id);
        END IF;
      END IF;
    END IF;
  END IF;
END;
$$;
