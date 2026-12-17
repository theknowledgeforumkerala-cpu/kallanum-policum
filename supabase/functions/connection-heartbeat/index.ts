// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const admin = createAdminClient();
    const { action, roomCode, roomId: rawRoomId, memberId } = await req.json();

    let roomId = rawRoomId;
    if (!roomId && roomCode) {
      const ctx = await resolveRoomContext(admin, { roomCode });
      roomId = ctx.roomId;
    }
    if (!roomId) {
      return new Response(JSON.stringify({ error: 'Room not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'heartbeat') {
      const { data: member, error: fetchErr } = await admin
        .from('room_members')
        .select('id, connection_status')
        .eq('id', memberId)
        .eq('room_id', roomId)
        .single();

      if (fetchErr || !member) {
        return new Response(JSON.stringify({ error: 'Member not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (member.connection_status === 'removed_due_to_disconnect') {
        return new Response(
          JSON.stringify({ error: 'Removed player cannot reconnect to current game.' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const wasDisconnected =
        member.connection_status === 'disconnected' ||
        member.connection_status === 'reconnecting';

      await admin
        .from('room_members')
        .update({
          connection_status: 'connected',
          is_connected: true,
          last_heartbeat_at: new Date().toISOString(),
          missed_heartbeats: 0,
          disconnected_at: null,
          grace_expires_at: null,
        })
        .eq('id', memberId);

      if (wasDisconnected) {
        const { data: activeGame } = await admin
          .from('games')
          .select('id')
          .eq('room_id', roomId)
          .in('status', ['start_countdown', 'ready_locked', 'in_progress'])
          .maybeSingle();

        if (activeGame) {
          await admin.from('game_events').insert({
            game_id: activeGame.id,
            actor_member_id: memberId,
            event_type: 'player_reconnected',
            payload: {},
          });
        }
      }

      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'tick') {
      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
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
