// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { action, roomCode, roundId, memberId, suspectedMemberId } = await req.json();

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

    if (action === 'get') {
      const { data: row } = await admin
        .from('round_suspicions')
        .select('suspected_member_id')
        .eq('round_id', round.id)
        .eq('voter_member_id', memberId)
        .maybeSingle();

      return new Response(
        JSON.stringify({ suspectedMemberId: row?.suspected_member_id ?? null }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'submit') {
      if (round.phase !== 'interrogation') {
        return new Response(JSON.stringify({ error: 'Suspicion board is locked.' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (round.phase_deadline_at && Date.now() >= Date.parse(round.phase_deadline_at)) {
        return new Response(JSON.stringify({ error: 'Suspicion timer has expired.' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (round.police_member_id === memberId) {
        return new Response(JSON.stringify({ error: 'Police uses the formal guess instead.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!suspectedMemberId || suspectedMemberId === memberId) {
        return new Response(JSON.stringify({ error: 'Select another player as your suspect.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: upsertErr } = await admin.from('round_suspicions').upsert(
        {
          round_id: round.id,
          voter_member_id: memberId,
          suspected_member_id: suspectedMemberId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'round_id,voter_member_id' }
      );
      if (upsertErr) throw upsertErr;

      return new Response(
        JSON.stringify({ suspectedMemberId }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ error: 'Unsupported action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
