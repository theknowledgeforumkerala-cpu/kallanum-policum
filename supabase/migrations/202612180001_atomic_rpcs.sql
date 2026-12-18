-- Transactional PostgreSQL RPCs for atomic round launch, scoring, leaderboard updates, and host promotion

-- 1. Atomically complete a round and insert all score_history rows in one transaction
create or replace function public.rpc_complete_round_and_score(p_round_id uuid)
returns boolean
language plpgsql
security definer
as $$
declare
  v_round record;
  v_unrevealed integer;
  v_outcome text;
begin
  select * into v_round
  from public.rounds
  where id = p_round_id
  for update;

  if not found or v_round.phase <> 'public_reveal' then
    return false;
  end if;

  select count(*) into v_unrevealed
  from public.player_role_assignments
  where round_id = p_round_id and revealed_at is null;

  if v_unrevealed > 0 then
    return false;
  end if;

  v_outcome := coalesce(v_round.guess_outcome, 'no_guess');

  insert into public.score_history (
    game_id,
    round_id,
    member_id,
    game_role_id,
    base_points,
    awarded_points
  )
  select
    v_round.game_id,
    v_round.id,
    pra.member_id,
    pra.game_role_id,
    gr.points,
    case
      when gr.is_police then case when v_outcome = 'correct' then 100 else 0 end
      when gr.is_thief then case when v_outcome = 'correct' then 0 else 100 end
      else gr.points
    end
  from public.player_role_assignments pra
  join public.game_roles gr on gr.id = pra.game_role_id
  where pra.round_id = p_round_id;

  update public.rounds
  set phase = 'completed',
      completed_at = now()
  where id = p_round_id;

  return true;
end;
$$;

-- 2. Atomically launch Game Round 1 from countdown in one transaction
create or replace function public.rpc_launch_game_round_one(p_game_id uuid, p_room_id uuid)
returns boolean
language plpgsql
security definer
as $$
declare
  v_game record;
  v_active_count integer;
  v_first_folder uuid;
begin
  select * into v_game
  from public.games
  where id = p_game_id and room_id = p_room_id
  for update;

  if not found or v_game.status not in ('start_countdown', 'ready_locked') then
    return false;
  end if;

  if v_game.countdown_ends_at is null or now() < v_game.countdown_ends_at then
    return false;
  end if;

  select count(*) into v_active_count
  from public.room_members
  where room_id = p_room_id
    and is_spectator = false
    and connection_status <> 'removed_due_to_disconnect';

  if v_active_count < 4 then
    update public.games
    set status = 'lobby',
        countdown_started_at = null,
        countdown_lock_at = null,
        countdown_ends_at = null,
        is_join_locked = false
    where id = p_game_id;
    return false;
  end if;

  insert into public.game_players (game_id, member_id, turn_order, display_name)
  select
    p_game_id,
    rm.id,
    row_number() over (order by rm.turn_order asc) - 1,
    pp.display_name
  from public.room_members rm
  join public.player_profiles pp on pp.id = rm.profile_id
  where rm.room_id = p_room_id
    and rm.is_spectator = false
    and rm.connection_status <> 'removed_due_to_disconnect'
  on conflict (game_id, member_id) do nothing;

  select member_id into v_first_folder
  from public.game_players
  where game_id = p_game_id and is_removed = false
  order by turn_order asc
  limit 1;

  update public.games
  set status = 'in_progress',
      is_join_locked = true,
      current_round_number = 1,
      active_player_count = v_active_count,
      total_rounds = v_active_count * v_game.total_cycles,
      started_at = now()
  where id = p_game_id;

  insert into public.rounds (game_id, round_number, cycle_number, folder_member_id, phase, fold_state)
  values (p_game_id, 1, 1, v_first_folder, 'fold_shake_drop', 'idle');

  return true;
end;
$$;

-- 3. Atomically advance to next round OR complete game + update room_leaderboard in one transaction
create or replace function public.rpc_advance_round_or_complete(p_game_id uuid, p_room_id uuid)
returns text
language plpgsql
security definer
as $$
declare
  v_game record;
  v_player_count integer;
  v_next_round integer;
  v_total_rounds integer;
  v_next_cycle integer;
  v_next_folder uuid;
  v_max_score integer;
  v_winners uuid[];
  v_player record;
  v_game_total integer;
  v_is_winner boolean;
  v_attempts integer;
  v_correct integer;
  v_existing record;
  v_next_streak integer;
begin
  select * into v_game
  from public.games
  where id = p_game_id and room_id = p_room_id
  for update;

  if not found or v_game.status = 'completed' then
    return 'already_completed';
  end if;

  select count(*) into v_player_count
  from public.game_players
  where game_id = p_game_id and is_removed = false;

  v_next_round := v_game.current_round_number + 1;
  v_total_rounds := v_player_count * v_game.total_cycles;

  if v_next_round > v_total_rounds or v_player_count < 2 then
    with totals as (
      select member_id, coalesce(sum(awarded_points), 0)::integer as pts
      from public.score_history
      where game_id = p_game_id
      group by member_id
    )
    select coalesce(max(pts), 0) into v_max_score from totals;

    select coalesce(array_agg(member_id), '{}'::uuid[]) into v_winners
    from (
      select member_id, coalesce(sum(awarded_points), 0)::integer as pts
      from public.score_history
      where game_id = p_game_id
      group by member_id
    ) t
    where t.pts = v_max_score;

    update public.games
    set status = 'completed',
        winner_member_ids = v_winners,
        completed_at = now()
    where id = p_game_id;

    for v_player in
      select member_id from public.game_players where game_id = p_game_id
    loop
      select coalesce(sum(awarded_points), 0)::integer into v_game_total
      from public.score_history
      where game_id = p_game_id and member_id = v_player.member_id;

      v_is_winner := v_player.member_id = any(v_winners);

      select
        count(*)::integer,
        coalesce(sum(case when pg.is_correct then 1 else 0 end), 0)::integer
      into v_attempts, v_correct
      from public.police_guesses pg
      join public.rounds r on r.id = pg.round_id
      where r.game_id = p_game_id and pg.police_member_id = v_player.member_id;

      select * into v_existing
      from public.room_leaderboard
      where room_id = p_room_id and member_id = v_player.member_id
      for update;

      v_next_streak := case when v_is_winner then coalesce(v_existing.current_win_streak, 0) + 1 else 0 end;

      insert into public.room_leaderboard (
        room_id, member_id, games_played, wins, total_points,
        highest_single_game_score, police_attempts, police_correct,
        current_win_streak, best_win_streak, updated_at
      ) values (
        p_room_id, v_player.member_id, 1, case when v_is_winner then 1 else 0 end, v_game_total,
        v_game_total, v_attempts, v_correct,
        v_next_streak, v_next_streak, now()
      )
      on conflict (room_id, member_id) do update set
        games_played = public.room_leaderboard.games_played + 1,
        wins = public.room_leaderboard.wins + (case when v_is_winner then 1 else 0 end),
        total_points = public.room_leaderboard.total_points + v_game_total,
        highest_single_game_score = greatest(public.room_leaderboard.highest_single_game_score, v_game_total),
        police_attempts = public.room_leaderboard.police_attempts + v_attempts,
        police_correct = public.room_leaderboard.police_correct + v_correct,
        current_win_streak = v_next_streak,
        best_win_streak = greatest(public.room_leaderboard.best_win_streak, v_next_streak),
        updated_at = now();
    end loop;

    return 'completed';
  end if;

  v_next_cycle := ((v_next_round - 1) / v_player_count) + 1;

  select member_id into v_next_folder
  from public.game_players
  where game_id = p_game_id and is_removed = false
  order by turn_order asc
  offset ((v_next_round - 1) % v_player_count)
  limit 1;

  update public.games
  set current_round_number = v_next_round,
      current_cycle = v_next_cycle
  where id = p_game_id;

  insert into public.rounds (game_id, round_number, cycle_number, folder_member_id, phase, fold_state)
  values (p_game_id, v_next_round, v_next_cycle, v_next_folder, 'fold_shake_drop', 'idle');

  return 'advanced';
end;
$$;

-- 4. Atomically tick heartbeats, expire grace periods, and promote at most ONE new Host
create or replace function public.rpc_tick_connections(
  p_room_id uuid,
  p_timeout_sec integer default 15,
  p_grace_sec integer default 60
)
returns void
language plpgsql
security definer
as $$
declare
  v_room record;
  v_active_game_id uuid;
  v_removed_host boolean := false;
  v_next_host_id uuid;
  v_m record;
begin
  -- Serialize concurrent heartbeat workers per room
  perform pg_advisory_xact_lock(hashtext(p_room_id::text));

  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then
    return;
  end if;

  select id into v_active_game_id
  from public.games
  where room_id = p_room_id
    and status in ('lobby', 'start_countdown', 'ready_locked', 'in_progress', 'paused')
  order by created_at desc
  limit 1;

  -- Mark stale connected players as reconnecting
  update public.room_members
  set connection_status = 'reconnecting',
      is_connected = false,
      disconnected_at = now(),
      grace_expires_at = now() + make_interval(secs => p_grace_sec)
  where room_id = p_room_id
    and connection_status = 'connected'
    and last_heartbeat_at < now() - make_interval(secs => p_timeout_sec);

  -- Remove expired reconnecting players
  for v_m in
    select id
    from public.room_members
    where room_id = p_room_id
      and connection_status in ('reconnecting', 'disconnected')
      and grace_expires_at is not null
      and now() >= grace_expires_at
    for update
  loop
    update public.room_members
    set connection_status = 'removed_due_to_disconnect',
        is_connected = false,
        is_ready = false,
        removed_at = now(),
        removal_reason = 'grace_expired'
    where id = v_m.id;

    if v_m.id = v_room.host_member_id then
      v_removed_host := true;
    end if;

    if v_active_game_id is not null then
      update public.game_players
      set is_removed = true
      where game_id = v_active_game_id and member_id = v_m.id;

      insert into public.game_events (game_id, actor_member_id, event_type, payload)
      values (v_active_game_id, v_m.id, 'player_removed_disconnect', jsonb_build_object('memberId', v_m.id));
    end if;
  end loop;

  if v_removed_host then
    select id into v_next_host_id
    from public.room_members
    where room_id = p_room_id
      and id <> v_room.host_member_id
      and connection_status = 'connected'
    order by turn_order asc
    limit 1;

    if v_next_host_id is not null then
      update public.rooms set host_member_id = v_next_host_id where id = p_room_id;
      update public.room_members set role = 'host' where id = v_next_host_id;
    end if;
  end if;
end;
$$;
