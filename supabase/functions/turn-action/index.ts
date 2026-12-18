// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

function secureShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  const rand = new Uint32Array(arr.length);
  crypto.getRandomValues(rand);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand[i] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const NEXT_FOLD: Record<string, { action: string; next: string }> = {
  idle: { action: 'fold', next: 'folded' },
  folded: { action: 'shake', next: 'shaken' },
  shaken: { action: 'drop', next: 'dropped' },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roomCode, roundId, memberId, action } = await req.json();

    const { roomId, round } = await resolveRoomContext(admin, { roomCode, roundId });
    if (!roomId || !round) {
      return new Response(JSON.stringify({ error: 'Round not found' }), {
        status: 404,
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

    if (round.folder_member_id !== memberId || round.is_paused_for_disconnect) {
      return new Response(JSON.stringify({ error: 'Unauthorized or invalid turn phase' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Idempotent ack recovery if action already transitioned
    const alreadyApplied =
      (action === 'fold' && round.fold_state === 'folded') ||
      (action === 'shake' && round.fold_state === 'shaken') ||
      (action === 'drop' && round.phase === 'picking');
    if (alreadyApplied) {
      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (round.phase !== 'fold_shake_drop') {
      return new Response(JSON.stringify({ error: 'Unauthorized or invalid turn phase' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const expected = NEXT_FOLD[round.fold_state];
    if (!expected || expected.action !== action) {
      return new Response(JSON.stringify({ error: `Invalid action '${action}' from '${round.fold_state}'` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action !== 'drop') {
      const { data: updatedRound } = await admin
        .from('rounds')
        .update({ fold_state: expected.next })
        .eq('id', round.id)
        .eq('fold_state', round.fold_state)
        .select('id')
        .maybeSingle();

      if (!updatedRound) {
        return new Response(JSON.stringify({ error: 'Action already processed' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await admin.from('game_events').insert({
        game_id: round.game_id,
        round_id: round.id,
        actor_member_id: memberId,
        event_type: `turn_${action}`,
        payload: { foldState: expected.next },
      });
      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Atomic transition from shaken -> picking so double-tap DROP never inserts duplicate papers
    const { data: claimedDrop } = await admin
      .from('rounds')
      .update({ fold_state: 'dropped', phase: 'picking' })
      .eq('id', round.id)
      .eq('fold_state', 'shaken')
      .eq('phase', 'fold_shake_drop')
      .select('id')
      .maybeSingle();

    if (!claimedDrop) {
      return new Response(JSON.stringify({ error: 'Drop already processed' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: roles } = await admin
      .from('game_roles')
      .select('id')
      .eq('game_id', round.game_id)
      .order('slot_index', { ascending: true });

    const { data: activePlayers } = await admin
      .from('game_players')
      .select('member_id')
      .eq('game_id', round.game_id)
      .eq('is_removed', false);

    const activeCount = activePlayers?.length ?? 0;
    const shuffled = secureShuffle((roles ?? []).slice(0, activeCount));

    await admin.from('round_paper_secrets').insert(
      shuffled.map((r, idx) => ({
        round_id: round.id,
        paper_index: idx,
        game_role_id: r.id,
      }))
    );

    await admin.from('round_papers').insert(
      shuffled.map((_, idx) => ({
        round_id: round.id,
        paper_index: idx,
      }))
    );

    await admin.from('game_events').insert({
      game_id: round.game_id,
      round_id: round.id,
      actor_member_id: memberId,
      event_type: 'turn_drop',
      payload: { paperCount: shuffled.length },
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
