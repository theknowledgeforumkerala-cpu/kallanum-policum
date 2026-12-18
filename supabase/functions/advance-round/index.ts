// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roomCode, gameId, actorMemberId } = await req.json();

    const { roomId, game } = await resolveRoomContext(admin, { roomCode, gameId });
    if (!roomId || !game) {
      return new Response(JSON.stringify({ error: 'Game not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authCheck = await authenticateMember(admin, req, roomId, actorMemberId);
    if (authCheck.error) {
      return new Response(JSON.stringify({ error: authCheck.error }), {
        status: authCheck.status ?? 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { error: rpcErr } = await admin.rpc('rpc_advance_round_or_complete', {
      p_game_id: game.id,
      p_room_id: roomId,
    });

    if (!rpcErr) {
      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: activePlayers } = await admin
      .from('game_players')
      .select('member_id, turn_order')
      .eq('game_id', game.id)
      .eq('is_removed', false)
      .order('turn_order', { ascending: true });

    const playerCount = activePlayers?.length ?? 0;
    const nextRoundNumber = game.current_round_number + 1;
    const totalRounds = playerCount * game.total_cycles;

    if (nextRoundNumber > totalRounds || playerCount < 2) {
      const { data: scores } = await admin
        .from('score_history')
        .select('member_id, awarded_points')
        .eq('game_id', game.id);

      const totals = new Map<string, number>();
      for (const s of scores ?? []) {
        totals.set(s.member_id, (totals.get(s.member_id) ?? 0) + s.awarded_points);
      }
      const maxScore = Math.max(0, ...totals.values());
      const winners = Array.from(totals.entries())
        .filter(([, total]) => total === maxScore)
        .map(([id]) => id);

      // Atomic guard: only complete and update leaderboard once
      const { data: completedGame } = await admin
        .from('games')
        .update({
          status: 'completed',
          winner_member_ids: winners,
          completed_at: new Date().toISOString(),
        })
        .eq('id', game.id)
        .neq('status', 'completed')
        .select('id')
        .maybeSingle();

      if (!completedGame) {
        const snapshot = await buildRoomSnapshot(admin, roomId);
        return new Response(JSON.stringify(snapshot), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Update persistent room_leaderboard statistics from actual saved game results
      const { data: roundsInGame } = await admin.from('rounds').select('id').eq('game_id', game.id);
      const roundIds = (roundsInGame ?? []).map((r) => r.id);
      const { data: guessesInGame } =
        roundIds.length > 0
          ? await admin
              .from('police_guesses')
              .select('police_member_id, is_correct')
              .in('round_id', roundIds)
          : { data: [] };

      const policeStats = new Map<string, { attempts: number; correct: number }>();
      for (const g of guessesInGame ?? []) {
        const cur = policeStats.get(g.police_member_id) ?? { attempts: 0, correct: 0 };
        cur.attempts += 1;
        if (g.is_correct) cur.correct += 1;
        policeStats.set(g.police_member_id, cur);
      }

      const participantIds = Array.from(new Set([...totals.keys(), ...activePlayers.map((p) => p.member_id)]));
      for (const mId of participantIds) {
        const gameTotal = totals.get(mId) ?? 0;
        const isWinner = winners.includes(mId);
        const pStat = policeStats.get(mId) ?? { attempts: 0, correct: 0 };

        const { data: existingLb } = await admin
          .from('room_leaderboard')
          .select('*')
          .eq('room_id', roomId)
          .eq('member_id', mId)
          .maybeSingle();

        const nextStreak = isWinner ? (existingLb?.current_win_streak ?? 0) + 1 : 0;
        const bestStreak = Math.max(existingLb?.best_win_streak ?? 0, nextStreak);
        const highestSingle = Math.max(existingLb?.highest_single_game_score ?? 0, gameTotal);

        await admin.from('room_leaderboard').upsert(
          {
            room_id: roomId,
            member_id: mId,
            games_played: (existingLb?.games_played ?? 0) + 1,
            wins: (existingLb?.wins ?? 0) + (isWinner ? 1 : 0),
            total_points: (existingLb?.total_points ?? 0) + gameTotal,
            highest_single_game_score: highestSingle,
            police_attempts: (existingLb?.police_attempts ?? 0) + pStat.attempts,
            police_correct: (existingLb?.police_correct ?? 0) + pStat.correct,
            current_win_streak: nextStreak,
            best_win_streak: bestStreak,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'room_id,member_id' }
        );
      }

      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const zeroIdx = nextRoundNumber - 1;
    const nextCycle = Math.floor(zeroIdx / playerCount) + 1;
    const nextFolder = activePlayers[zeroIdx % playerCount].member_id;

    // Atomic guard: prevent duplicate round creation on double-tap
    const { data: advancedGame } = await admin
      .from('games')
      .update({ current_round_number: nextRoundNumber, current_cycle: nextCycle })
      .eq('id', game.id)
      .eq('current_round_number', game.current_round_number)
      .select('id')
      .maybeSingle();

    if (advancedGame) {
      await admin.from('rounds').insert({
        game_id: game.id,
        round_number: nextRoundNumber,
        cycle_number: nextCycle,
        folder_member_id: nextFolder,
        phase: 'fold_shake_drop',
        fold_state: 'idle',
      });
    }

    const snapshot = await buildRoomSnapshot(admin, roomId);
    return new Response(JSON.stringify(snapshot), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
