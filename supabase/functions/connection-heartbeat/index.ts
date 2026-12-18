// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot, resolveRoomContext } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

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
    const { action, roomCode, roomId: rawRoomId, memberId, isBackgrounded } = await req.json();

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
      const authCheck = await authenticateMember(admin, req, roomId, memberId);
      if (authCheck.error) {
        return new Response(JSON.stringify({ error: authCheck.error }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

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

      const nowIso = new Date().toISOString();
      await admin
        .from('room_members')
        .update({
          connection_status: 'connected',
          is_connected: true,
          is_backgrounded: Boolean(isBackgrounded),
          backgrounded_at: isBackgrounded ? nowIso : null,
          last_heartbeat_at: nowIso,
          missed_heartbeats: 0,
          disconnected_at: null,
          grace_expires_at: null,
        })
        .eq('id', memberId);

      await admin
        .from('rooms')
        .update({ last_activity_at: nowIso, empty_since: null })
        .eq('id', roomId);

      if (wasDisconnected) {
        const { data: activeGame } = await admin
          .from('games')
          .select('id, current_round_number')
          .eq('room_id', roomId)
          .in('status', ['start_countdown', 'ready_locked', 'in_progress'])
          .maybeSingle();

        if (activeGame) {
          await admin
            .from('rounds')
            .update({ is_paused_for_disconnect: false, paused_reason: null })
            .eq('game_id', activeGame.id)
            .eq('round_number', activeGame.current_round_number)
            .eq('folder_member_id', memberId)
            .eq('is_paused_for_disconnect', true);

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

    if (action === 'disconnect') {
      const authCheck = await authenticateMember(admin, req, roomId, memberId);
      if (authCheck.error) {
        return new Response(JSON.stringify({ error: authCheck.error }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const graceExpires = new Date(now + 60_000).toISOString();

      await admin
        .from('room_members')
        .update({
          connection_status: 'disconnected',
          is_connected: false,
          disconnected_at: nowIso,
          grace_expires_at: graceExpires,
        })
        .eq('id', memberId)
        .eq('room_id', roomId)
        .neq('connection_status', 'removed_due_to_disconnect');

      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'tick') {
      const { error: rpcErr } = await admin.rpc('rpc_tick_connections', {
        p_room_id: roomId,
        p_timeout_sec: 15,
        p_grace_sec: 60,
        p_lobby_background_timeout_sec: 600,
      });
      if (!rpcErr) {
        const snapshot = await buildRoomSnapshot(admin, roomId);
        return new Response(JSON.stringify(snapshot), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const timeoutMs = 15_000;
      const graceMs = 60_000;

      const { data: members } = await admin
        .from('room_members')
        .select('id, role, connection_status, last_heartbeat_at, grace_expires_at, turn_order')
        .eq('room_id', roomId)
        .neq('connection_status', 'removed_due_to_disconnect')
        .order('turn_order', { ascending: true });

      const { data: room } = await admin.from('rooms').select('host_member_id').eq('id', roomId).single();
      const { data: activeGame } = await admin
        .from('games')
        .select('id, status')
        .eq('room_id', roomId)
        .in('status', ['lobby', 'start_countdown', 'ready_locked', 'in_progress', 'paused'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      let removedHost = false;

      for (const m of members ?? []) {
        const lastHb = m.last_heartbeat_at ? Date.parse(m.last_heartbeat_at) : now;
        const elapsed = now - lastHb;

        if (elapsed > timeoutMs && m.connection_status === 'connected') {
          const graceExpires = new Date(now + graceMs).toISOString();
          await admin
            .from('room_members')
            .update({
              connection_status: 'reconnecting',
              is_connected: false,
              disconnected_at: nowIso,
              grace_expires_at: graceExpires,
            })
            .eq('id', m.id)
            .eq('connection_status', 'connected');
        } else if (
          (m.connection_status === 'reconnecting' || m.connection_status === 'disconnected') &&
          m.grace_expires_at &&
          now >= Date.parse(m.grace_expires_at)
        ) {
          const { data: removed } = await admin
            .from('room_members')
            .update({
              connection_status: 'removed_due_to_disconnect',
              is_connected: false,
              is_ready: false,
              removed_at: nowIso,
              removal_reason: 'grace_expired',
            })
            .eq('id', m.id)
            .neq('connection_status', 'removed_due_to_disconnect')
            .select('id')
            .maybeSingle();

          if (removed) {
            if (room?.host_member_id === m.id) {
              removedHost = true;
            }
            if (activeGame) {
              await admin
                .from('game_players')
                .update({ is_removed: true })
                .eq('game_id', activeGame.id)
                .eq('member_id', m.id);
              await admin.from('game_events').insert({
                game_id: activeGame.id,
                actor_member_id: m.id,
                event_type: 'player_removed_disconnect',
                payload: { memberId: m.id },
              });
            }
          }
        }
      }

      // Auto-transfer Host if current Host timed out and was removed
      if (removedHost) {
        const nextHost = (members ?? []).find(
          (m) => m.id !== room?.host_member_id && m.connection_status === 'connected'
        );
        if (nextHost) {
          await admin.from('rooms').update({ host_member_id: nextHost.id }).eq('id', roomId);
          await admin.from('room_members').update({ role: 'host' }).eq('id', nextHost.id);
        }
      }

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
