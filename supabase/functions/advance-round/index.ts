// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roomCode, gameId } = await req.json();

    const { roomId, game } = await resolveRoomContext(admin, { roomCode, gameId });
    if (!roomId || !game) {
      return new Response(JSON.stringify({ error: 'Game not found' }), {
        status: 404,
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

      await admin
        .from('games')
        .update({
          status: 'completed',
          winner_member_ids: winners,
          completed_at: new Date().toISOString(),
        })
        .eq('id', game.id);

      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const zeroIdx = nextRoundNumber - 1;
    const nextCycle = Math.floor(zeroIdx / playerCount) + 1;
    const nextFolder = activePlayers[zeroIdx % playerCount].member_id;

    await admin
      .from('games')
      .update({ current_round_number: nextRoundNumber, current_cycle: nextCycle })
      .eq('id', game.id);

    await admin.from('rounds').insert({
      game_id: game.id,
      round_number: nextRoundNumber,
      cycle_number: nextCycle,
      folder_member_id: nextFolder,
      phase: 'fold_shake_drop',
      fold_state: 'idle',
    });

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
