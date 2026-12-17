// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { authenticateMember } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { gameId, roundId, memberId, actorMemberId, gameRoleId, deltaPoints, note } = await req.json();

    const { data: game } = await admin
      .from('games')
      .select('id, room_id, rooms!inner(host_member_id)')
      .eq('id', gameId)
      .single();

    const authCheck = game
      ? await authenticateMember(admin, req, game.room_id, actorMemberId)
      : { error: 'Game not found', status: 404 };

    if (authCheck.error || !game || actorMemberId !== game.rooms.host_member_id) {
      return new Response(JSON.stringify({ error: authCheck.error || 'Only the Host can record score corrections' }), {
        status: authCheck.status ?? 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    await admin.from('score_history').insert({
      game_id: gameId,
      round_id: roundId,
      member_id: memberId,
      game_role_id: gameRoleId,
      base_points: 0,
      awarded_points: Number(deltaPoints),
      is_correction: true,
      correction_note: String(note ?? 'Host correction'),
      created_by_member_id: actorMemberId,
    });

    await admin.from('game_events').insert({
      game_id: gameId,
      round_id: roundId,
      actor_member_id: actorMemberId,
      event_type: 'score_corrected',
      payload: { memberId, deltaPoints, note },
    });

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
