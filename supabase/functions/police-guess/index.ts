// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roomCode, roundId, policeMemberId, guessedMemberId } = await req.json();

    const { roomId, round } = await resolveRoomContext(admin, { roomCode, roundId });
    if (!roomId || !round) {
      return new Response(JSON.stringify({ error: 'Round not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Idempotent ack recovery if this exact police guess was already saved
    if (
      round.phase === 'public_reveal' &&
      round.police_member_id === policeMemberId &&
      round.police_guess_member_id === guessedMemberId
    ) {
      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (round.phase !== 'police_guess') {
      return new Response(JSON.stringify({ error: 'Round is not in police_guess phase' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authCheck = await authenticateMember(admin, req, roomId, policeMemberId);
    if (authCheck.error) {
      return new Response(JSON.stringify({ error: authCheck.error }), {
        status: authCheck.status ?? 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (round.police_member_id !== policeMemberId || guessedMemberId === policeMemberId) {
      return new Response(JSON.stringify({ error: 'Invalid police guess' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: guessedAssignment } = await admin
      .from('player_role_assignments')
      .select('game_roles!inner(is_thief)')
      .eq('round_id', round.id)
      .eq('member_id', guessedMemberId)
      .single();

    const isCorrect = Boolean(guessedAssignment?.game_roles?.is_thief);
    const outcome = isCorrect ? 'correct' : 'wrong';

    await admin.from('police_guesses').insert({
      round_id: round.id,
      police_member_id: policeMemberId,
      guessed_member_id: guessedMemberId,
      is_correct: isCorrect,
    });

    const { data: settings } = await admin
      .from('game_settings')
      .select('reveal_timer_sec')
      .eq('game_id', round.game_id)
      .single();

    await admin
      .from('rounds')
      .update({
        police_guess_member_id: guessedMemberId,
        guess_outcome: outcome,
        phase: 'public_reveal',
        phase_deadline_at: new Date(
          Date.now() + (settings?.reveal_timer_sec ?? 20) * 1000
        ).toISOString(),
      })
      .eq('id', round.id);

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
