// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roundId, memberId, forceAll } = await req.json();

    const { data: round } = await admin.from('rounds').select('*').eq('id', roundId).single();
    if (!round || round.phase !== 'public_reveal') {
      return new Response(JSON.stringify({ error: 'Round is not in public_reveal phase' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const nowIso = new Date().toISOString();
    if (forceAll) {
      await admin
        .from('player_role_assignments')
        .update({ revealed_at: nowIso })
        .eq('round_id', roundId)
        .is('revealed_at', null);
    } else {
      await admin
        .from('player_role_assignments')
        .update({ revealed_at: nowIso })
        .eq('round_id', roundId)
        .eq('member_id', memberId);
    }

    const { count: unrevealed } = await admin
      .from('player_role_assignments')
      .select('*', { count: 'exact', head: true })
      .eq('round_id', roundId)
      .is('revealed_at', null);

    if ((unrevealed ?? 0) === 0) {
      const { data: assignments } = await admin
        .from('player_role_assignments')
        .select('member_id, game_role_id, game_roles!inner(points, is_police, is_thief)')
        .eq('round_id', roundId);

      const outcome = round.guess_outcome ?? 'no_guess';
      const rows = (assignments ?? []).map((a) => {
        let awarded = a.game_roles.points;
        if (a.game_roles.is_police) awarded = outcome === 'correct' ? 100 : 0;
        else if (a.game_roles.is_thief) awarded = outcome === 'correct' ? 0 : 100;

        return {
          game_id: round.game_id,
          round_id: roundId,
          member_id: a.member_id,
          game_role_id: a.game_role_id,
          base_points: a.game_roles.points,
          awarded_points: awarded,
        };
      });

      await admin.from('score_history').insert(rows);
      await admin
        .from('rounds')
        .update({ phase: 'completed', completed_at: nowIso })
        .eq('id', roundId);
    }

    return new Response(JSON.stringify({ ok: true, allRevealed: (unrevealed ?? 0) === 0 }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
