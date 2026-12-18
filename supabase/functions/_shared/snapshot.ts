// @ts-nocheck — Deno Edge Function runtime
export async function resolveRoomContext(admin: any, input: { roomCode?: string; gameId?: string; roundId?: string }) {
  let roomId: string | null = null;
  let game: any = null;
  let round: any = null;

  if (input.roundId) {
    const { data: r } = await admin.from('rounds').select('*').eq('id', input.roundId).single();
    round = r;
    if (r) {
      const { data: g } = await admin.from('games').select('*').eq('id', r.game_id).single();
      game = g;
      roomId = g?.room_id ?? null;
    }
  } else if (input.gameId) {
    const { data: g } = await admin.from('games').select('*').eq('id', input.gameId).single();
    game = g;
    roomId = g?.room_id ?? null;
  } else if (input.roomCode) {
    const { data: room } = await admin
      .from('rooms')
      .select('id')
      .eq('code', String(input.roomCode).trim().toUpperCase())
      .single();
    if (room) {
      roomId = room.id;
      const { data: g } = await admin
        .from('games')
        .select('*')
        .eq('room_id', roomId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      game = g;
    }
  }

  if (game && !round) {
    const { data: r } = await admin
      .from('rounds')
      .select('*')
      .eq('game_id', game.id)
      .order('round_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    round = r;
  }

  return { roomId, game, round };
}

export async function buildRoomSnapshot(admin: any, roomId: string) {
  const [{ data: room }, { data: game }] = await Promise.all([
    admin.from('rooms').select('*').eq('id', roomId).single(),
    admin
      .from('games')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single(),
  ]);

  const [
    { data: settings },
    { data: membersRaw },
    { data: rolesRaw },
    { data: roundRaw },
    { data: scoresRaw },
    { data: leaderboardRaw },
    { data: eventsRaw },
  ] = await Promise.all([
    admin.from('game_settings').select('*').eq('game_id', game.id).maybeSingle(),
    admin
      .from('room_members')
      .select('*, player_profiles!inner(display_name, avatar_config)')
      .eq('room_id', roomId)
      .order('turn_order', { ascending: true }),
    admin
      .from('game_roles')
      .select('*')
      .eq('game_id', game.id)
      .order('slot_index', { ascending: true }),
    admin
      .from('rounds')
      .select('*')
      .eq('game_id', game.id)
      .order('round_number', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from('score_history')
      .select('*, game_roles!inner(name_ml)')
      .eq('game_id', game.id),
    admin.from('room_leaderboard').select('*').eq('room_id', roomId),
    admin
      .from('game_events')
      .select('*')
      .eq('game_id', game.id)
      .order('seq', { ascending: false })
      .limit(15),
  ]);

  let papers: any[] = [];
  let revealedAssignments: any[] = [];
  let interrogationResponses: any[] = [];
  let suspicionSummary: any = null;
  if (roundRaw) {
    const [{ data: papersRaw }, { data: respRaw }] = await Promise.all([
      admin
        .from('round_papers')
        .select('paper_index, picked_by_member_id, picked_at')
        .eq('round_id', roundRaw.id)
        .order('paper_index', { ascending: true }),
      admin
        .from('round_interrogation_responses')
        .select('member_id, response_text, created_at')
        .eq('round_id', roundRaw.id)
        .order('created_at', { ascending: true }),
    ]);
    papers = (papersRaw ?? []).map((p) => ({
      paperIndex: p.paper_index,
      pickedByMemberId: p.picked_by_member_id,
      pickedAt: p.picked_at,
    }));
    interrogationResponses = (respRaw ?? []).map((r) => ({
      memberId: r.member_id,
      responseText: r.response_text,
      createdAt: r.created_at,
    }));

    if (roundRaw.phase === 'public_reveal' || roundRaw.phase === 'completed') {
      const [{ data: revRaw }, { data: suspRaw }, { data: thiefAssignment }] = await Promise.all([
        admin
          .from('player_role_assignments')
          .select('member_id, game_roles!inner(name_ml, points, is_police, is_thief)')
          .eq('round_id', roundRaw.id)
          .not('revealed_at', 'is', null),
        admin
          .from('round_suspicions')
          .select('voter_member_id, suspected_member_id')
          .eq('round_id', roundRaw.id),
        admin
          .from('player_role_assignments')
          .select('member_id, game_roles!inner(is_thief)')
          .eq('round_id', roundRaw.id)
          .eq('game_roles.is_thief', true)
          .maybeSingle(),
      ]);
      revealedAssignments = (revRaw ?? []).map((r) => ({
        memberId: r.member_id,
        roleNameMl: r.game_roles?.name_ml ?? '',
        points: r.game_roles?.points ?? 0,
        isPolice: Boolean(r.game_roles?.is_police),
        isThief: Boolean(r.game_roles?.is_thief),
      }));

      const thiefMemberId = thiefAssignment?.member_id ?? null;
      const predictions = (suspRaw ?? []).map((s) => ({
        voterMemberId: s.voter_member_id,
        suspectedMemberId: s.suspected_member_id,
        isCorrect: Boolean(thiefMemberId && s.suspected_member_id === thiefMemberId),
      }));
      suspicionSummary = {
        totalVotes: predictions.length,
        correctCount: predictions.filter((p) => p.isCorrect).length,
        thiefMemberId,
        predictions,
      };
    }
  }

  return {
    roomId: room.id,
    roomCode: room.code,
    roomName: room.name,
    maxPlayers: room.max_players ?? 15,
    isRoomClosed: Boolean(room.is_closed),
    hostMemberId: room.host_member_id,
    gameId: game.id,
    gameStatus: game.status,
    winnerMemberIds: game.winner_member_ids ?? [],
    totalCycles: game.total_cycles,
    currentRoundNumber: game.current_round_number,
    totalRounds: game.total_rounds,
    countdown: {
      status: game.status,
      countdownStartedAt: game.countdown_started_at,
      countdownLockAt: game.countdown_lock_at,
      countdownEndsAt: game.countdown_ends_at,
      isJoinLocked: game.is_join_locked,
    },
    members: (membersRaw ?? []).map((m) => ({
      id: m.id,
      profileId: m.profile_id,
      displayName: m.player_profiles?.display_name ?? 'Player',
      role: m.role,
      turnOrder: m.turn_order,
      isReady: m.is_ready,
      isConnected: m.is_connected,
      isSpectator: m.is_spectator,
      connectionStatus: m.connection_status,
      lastHeartbeatAt: m.last_heartbeat_at,
      missedHeartbeats: m.missed_heartbeats,
      disconnectedAt: m.disconnected_at,
      graceExpiresAt: m.grace_expires_at,
      removedAt: m.removed_at,
      removalReason: m.removal_reason,
      isHostMuted: Boolean(m.is_host_muted),
      avatarUrl: m.player_profiles?.avatar_config?.avatarUrl ?? null,
    })),
    roles: (rolesRaw ?? []).map((r) => ({
      id: r.id,
      nameMl: r.name_ml,
      points: r.points,
      isPolice: r.is_police,
      isThief: r.is_thief,
      slotIndex: r.slot_index,
    })),
    settings: {
      revealTimerSec: settings?.reveal_timer_sec ?? 20,
      policeGuessTimerSec: settings?.police_guess_timer_sec ?? 30,
      discussionTimerSec: settings?.discussion_timer_sec ?? 0,
      autoReveal: settings?.auto_reveal ?? true,
      soundEffectsEnabled: settings?.sound_effects_enabled ?? true,
      audioMode: 'voice_only' as const,
      heartbeatTimeoutSec: settings?.heartbeat_timeout_sec ?? 12,
      reconnectGraceSec: settings?.reconnect_grace_sec ?? 60,
    },
    currentRound: roundRaw
      ? {
          id: roundRaw.id,
          gameId: roundRaw.game_id,
          roundNumber: roundRaw.round_number,
          cycleNumber: roundRaw.cycle_number,
          folderMemberId: roundRaw.folder_member_id,
          phase: roundRaw.phase,
          foldState: roundRaw.fold_state,
          phaseDeadlineAt: roundRaw.phase_deadline_at,
          policeMemberId: roundRaw.police_member_id,
          policeGuessMemberId: roundRaw.police_guess_member_id,
          guessOutcome: roundRaw.guess_outcome,
          isPausedForDisconnect: roundRaw.is_paused_for_disconnect,
          pausedReason: roundRaw.paused_reason,
          interrogation: {
            question: roundRaw.interrogation_question ?? null,
            askedByMemberId: roundRaw.interrogation_asked_by ?? null,
            askedAt: roundRaw.interrogation_asked_at ?? null,
            responses: interrogationResponses,
          },
        }
      : null,
    papers,
    revealedAssignments,
    suspicionSummary,
    scores: (scoresRaw ?? []).map((s) => ({
      roundId: s.round_id,
      memberId: s.member_id,
      gameRoleId: s.game_role_id,
      roleNameMl: s.game_roles?.name_ml ?? '',
      basePoints: s.base_points,
      awardedPoints: s.awarded_points,
      isCorrection: s.is_correction,
      correctionNote: s.correction_note,
    })),
    events: (eventsRaw ?? []).map((ev) => ({
      id: ev.id,
      seq: ev.seq,
      eventType: ev.event_type,
      actorMemberId: ev.actor_member_id,
      payload: ev.payload ?? {},
      createdAt: ev.created_at,
    })),
    leaderboard: Object.fromEntries(
      (leaderboardRaw ?? []).map((lb) => [
        lb.member_id,
        {
          memberId: lb.member_id,
          gamesPlayed: lb.games_played,
          wins: lb.wins,
          totalPoints: lb.total_points,
          highestSingleGameScore: lb.highest_single_game_score,
          policeAttempts: lb.police_attempts,
          policeCorrect: lb.police_correct,
          currentWinStreak: lb.current_win_streak,
          bestWinStreak: lb.best_win_streak,
        },
      ])
    ),
  };
}
