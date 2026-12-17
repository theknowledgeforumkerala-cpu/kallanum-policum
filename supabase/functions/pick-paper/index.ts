// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roundId, memberId, paperIndex } = await req.json();

    const { data: round } = await admin.from('rounds').select('*').eq('id', roundId).single();
    if (!round || round.phase !== 'picking') {
      return new Response(JSON.stringify({ error: 'Round is not in picking phase' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Prevent picking twice
    const { data: existingPick } = await admin
      .from('round_papers')
      .select('id')
      .eq('round_id', roundId)
      .eq('picked_by_member_id', memberId)
      .maybeSingle();

    if (existingPick) {
      return new Response(JSON.stringify({ error: 'You already picked a paper' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Atomic claim: only succeeds if picked_by_member_id IS NULL
    const { data: claimed, error: claimErr } = await admin
      .from('round_papers')
      .update({ picked_by_member_id: memberId, picked_at: new Date().toISOString() })
      .eq('round_id', roundId)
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

    // Read server-only secret role for this paper
    const { data: secret } = await admin
      .from('round_paper_secrets')
      .select('game_role_id, game_roles!inner(id, name_ml, points, is_police, is_thief, slot_index)')
      .eq('round_id', roundId)
      .eq('paper_index', paperIndex)
      .single();

    await admin.from('player_role_assignments').insert({
      round_id: roundId,
      member_id: memberId,
      game_role_id: secret.game_role_id,
    });

    if (secret.game_roles.is_police) {
      await admin.from('rounds').update({ police_member_id: memberId }).eq('id', roundId);
    }

    // Check if all papers have been picked
    const { count: remaining } = await admin
      .from('round_papers')
      .select('*', { count: 'exact', head: true })
      .eq('round_id', roundId)
      .is('picked_by_member_id', null);

    if ((remaining ?? 0) === 0) {
      const { data: settings } = await admin
        .from('game_settings')
        .select('police_guess_timer_sec, discussion_timer_sec')
        .eq('game_id', round.game_id)
        .single();

      const totalSec = (settings?.discussion_timer_sec ?? 0) + (settings?.police_guess_timer_sec ?? 30);
      await admin
        .from('rounds')
        .update({
          phase: 'police_guess',
          phase_deadline_at: new Date(Date.now() + totalSec * 1000).toISOString(),
        })
        .eq('id', roundId);
    }

    // Return secret role ONLY to the authenticated picker
    return new Response(
      JSON.stringify({
        ok: true,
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
