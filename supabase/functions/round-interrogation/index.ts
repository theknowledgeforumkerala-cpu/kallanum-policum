// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { action, roomCode, roundId, memberId, question, responseText } = await req.json();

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

    if (round.phase !== 'interrogation') {
      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'ask') {
      if (round.police_member_id !== memberId) {
        return new Response(JSON.stringify({ error: 'Only the Police can ask the interrogation question.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (round.interrogation_question) {
        return new Response(JSON.stringify({ error: 'Interrogation question already submitted for this round.' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const cleanQ = String(question ?? '').trim().slice(0, 120);
      if (!cleanQ) {
        return new Response(JSON.stringify({ error: 'Question cannot be empty.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await admin
        .from('rounds')
        .update({
          interrogation_question: cleanQ,
          interrogation_asked_by: memberId,
          interrogation_asked_at: new Date().toISOString(),
        })
        .eq('id', round.id)
        .is('interrogation_question', null);
    } else if (action === 'respond') {
      if (round.police_member_id === memberId) {
        return new Response(JSON.stringify({ error: 'Police cannot respond to their own interrogation.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (round.phase_deadline_at && Date.now() >= Date.parse(round.phase_deadline_at)) {
        return new Response(JSON.stringify({ error: 'Interrogation timer has expired.' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const cleanR = String(responseText ?? '').trim().slice(0, 120);
      if (!cleanR) {
        return new Response(JSON.stringify({ error: 'Response cannot be empty.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: respErr } = await admin.from('round_interrogation_responses').insert({
        round_id: round.id,
        member_id: memberId,
        response_text: cleanR,
      });
      if (respErr && respErr.code === '23505') {
        return new Response(JSON.stringify({ error: 'You have already submitted a response this round.' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (respErr) throw respErr;
    } else if (action === 'advance') {
      const isPolice = round.police_member_id === memberId;
      const timerExpired = round.phase_deadline_at && Date.now() >= Date.parse(round.phase_deadline_at);
      if (!isPolice && !timerExpired) {
        return new Response(JSON.stringify({ error: 'Only the Police can proceed early.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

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
        .eq('id', round.id)
        .eq('phase', 'interrogation');
    } else {
      return new Response(JSON.stringify({ error: 'Unsupported action' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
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
