// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roomCode, roundId, memberId, forceAll } = await req.json();

    const { roomId, round } = await resolveRoomContext(admin, { roomCode, roundId });
    if (!roomId || !round || round.phase !== 'public_reveal') {
      return new Response(JSON.stringify({ error: 'Round is not in public_reveal phase' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!forceAll) {
      const authCheck = await authenticateMember(admin, req, roomId, memberId);
      if (authCheck.error) {
        return new Response(JSON.stringify({ error: authCheck.error }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const nowIso = new Date().toISOString();
    if (forceAll) {
      await admin
        .from('player_role_assignments')
        .update({ revealed_at: nowIso })
        .eq('round_id', round.id)
        .is('revealed_at', null);
    } else {
      await admin
        .from('player_role_assignments')
        .update({ revealed_at: nowIso })
        .eq('round_id', round.id)
        .eq('member_id', memberId);
    }

    const { count: unrevealed } = await admin
      .from('player_role_assignments')
      .select('*', { count: 'exact', head: true })
      .eq('round_id', round.id)
      .is('revealed_at', null);

    if ((unrevealed ?? 0) === 0) {
      // Execute scoring + round completion inside a single PostgreSQL transaction
      const { error: rpcErr } = await admin.rpc('rpc_complete_round_and_score', {
        p_round_id: round.id,
      });

      if (rpcErr) {
        // Fallback if RPC migration 0008 is not yet applied
        const { data: completedRound } = await admin
          .from('rounds')
          .update({ phase: 'completed', completed_at: nowIso })
          .eq('id', round.id)
          .eq('phase', 'public_reveal')
          .select('id')
          .maybeSingle();

        if (completedRound) {
          const { data: assignments } = await admin
            .from('player_role_assignments')
            .select('member_id, game_role_id, game_roles!inner(points, is_police, is_thief)')
            .eq('round_id', round.id);

          const outcome = round.guess_outcome ?? 'no_guess';
          const rows = (assignments ?? []).map((a) => {
            let awarded = a.game_roles.points;
            if (a.game_roles.is_police) awarded = outcome === 'correct' ? 100 : 0;
            else if (a.game_roles.is_thief) awarded = outcome === 'correct' ? 0 : 100;

            return {
              game_id: round.game_id,
              round_id: round.id,
              member_id: a.member_id,
              game_role_id: a.game_role_id,
              base_points: a.game_roles.points,
              awarded_points: awarded,
            };
          });

          await admin.from('score_history').insert(rows);
        }
      }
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
