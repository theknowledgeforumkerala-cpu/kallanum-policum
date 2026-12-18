// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roomCode, roundId, memberId, paperIndex } = await req.json();

    const { roomId, round } = await resolveRoomContext(admin, { roomCode, roundId });
    if (!roomId || !round || round.phase !== 'picking') {
      return new Response(JSON.stringify({ error: 'Round is not in picking phase' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authCheck = await authenticateMember(admin, req, roomId, memberId);
    if (authCheck.error) {
      return new Response(JSON.stringify({ error: authCheck.error }), {
        status: authCheck.status ?? 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: existingPick } = await admin
      .from('round_papers')
      .select('id, paper_index')
      .eq('round_id', round.id)
      .eq('picked_by_member_id', memberId)
      .maybeSingle();

    if (existingPick) {
      if (existingPick.paper_index === paperIndex) {
        // Idempotent retry after lost acknowledgement: return already-assigned secret role + snapshot
        const { data: secret } = await admin
          .from('round_paper_secrets')
          .select('game_role_id, game_roles!inner(id, name_ml, points, is_police, is_thief, slot_index)')
          .eq('round_id', round.id)
          .eq('paper_index', paperIndex)
          .single();
        const snapshot = await buildRoomSnapshot(admin, roomId);
        return new Response(
          JSON.stringify({
            snapshot,
            mySecretRole: {
              id: secret.game_roles.id,
              nameMl: secret.game_roles.name_ml,
              points: secret.game_roles.points,
              isPolice: secret.game_roles.is_police,
              isThief: secret.game_roles.is_thief,
              slotIndex: secret.game_roles.slot_index,
            },
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: 'You already picked a paper' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: claimed, error: claimErr } = await admin
      .from('round_papers')
      .update({ picked_by_member_id: memberId, picked_at: new Date().toISOString() })
      .eq('round_id', round.id)
      .eq('paper_index', paperIndex)
      .is('picked_by_member_id', null)
      .select('*')
      .maybeSingle();

    if (claimErr || !claimed) {
      return new Response(JSON.stringify({ error: 'Paper already picked by another player' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: secret } = await admin
      .from('round_paper_secrets')
      .select('game_role_id, game_roles!inner(id, name_ml, points, is_police, is_thief, slot_index)')
      .eq('round_id', round.id)
      .eq('paper_index', paperIndex)
      .single();

    await admin.from('player_role_assignments').insert({
      round_id: round.id,
      member_id: memberId,
      game_role_id: secret.game_role_id,
    });

    if (secret.game_roles.is_police) {
      await admin.from('rounds').update({ police_member_id: memberId }).eq('id', round.id);
    }

    const { count: remaining } = await admin
      .from('round_papers')
      .select('*', { count: 'exact', head: true })
      .eq('round_id', round.id)
      .is('picked_by_member_id', null);

    if ((remaining ?? 0) === 0) {
      await admin
        .from('rounds')
        .update({
          phase: 'interrogation',
          phase_deadline_at: new Date(Date.now() + 25 * 1000).toISOString(),
        })
        .eq('id', round.id);
    }

    const snapshot = await buildRoomSnapshot(admin, roomId);
    return new Response(
      JSON.stringify({
        snapshot,
        mySecretRole: {
          id: secret.game_roles.id,
          nameMl: secret.game_roles.name_ml,
          points: secret.game_roles.points,
          isPolice: secret.game_roles.is_police,
          isThief: secret.game_roles.is_thief,
          slotIndex: secret.game_roles.slot_index,
        },
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
