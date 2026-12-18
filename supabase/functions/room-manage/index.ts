// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot } from '../_shared/snapshot.ts';
import { authenticateMember } from '../_shared/auth.ts';

async function enforceLiveKitParticipantMute(roomId: string, identity: string, muted: boolean) {
  const livekitUrl = Deno.env.get('LIVEKIT_URL') ?? '';
  const apiKey = Deno.env.get('LIVEKIT_API_KEY') ?? '';
  const apiSecret = Deno.env.get('LIVEKIT_API_SECRET') ?? '';
  if (!livekitUrl || !apiKey || !apiSecret) return;

  try {
    const httpBase = livekitUrl.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
    const enc = new TextEncoder();
    const b64 = (obj: unknown) =>
      btoa(JSON.stringify(obj)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    const now = Math.floor(Date.now() / 1000);
    const data = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      iss: apiKey,
      nbf: now,
      exp: now + 120,
      video: { room: roomId, roomAdmin: true },
    })}`;
    const key = await crypto.subtle.importKey('raw', enc.encode(apiSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
    const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

    await fetch(`${httpBase}/twirp/livekit.RoomService/UpdateParticipant`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${data}.${sigB64}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        room: roomId,
        identity,
        permission: {
          can_subscribe: true,
          can_publish: !muted,
          can_publish_data: true,
        },
      }),
    });
  } catch {
    // Non-fatal if participant is not currently connected to LiveKit
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const admin = createAdminClient();
    const token = authHeader.replace('Bearer ', '');
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid auth token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'snapshot') {
      const code = String(body.roomCode ?? '').trim().toUpperCase();
      const { data: room } = await admin.from('rooms').select('id').eq('code', code).single();
      if (!room) {
        return new Response(JSON.stringify({ error: 'Room not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      try {
        const { error: expireErr } = await admin.rpc('rpc_expire_stale_rooms', { p_room_id: room.id });
        if (expireErr) {
          // Non-fatal if lifecycle migration is not yet applied
        }
      } catch {
        // Ignore unexpected RPC errors so snapshot still returns
      }
      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Ensure player_profile exists for auth.uid()
    let { data: profile } = await admin
      .from('player_profiles')
      .select('*')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();

    const avatarUrl =
      typeof body.avatarUrl === 'string' && body.avatarUrl.startsWith('data:image/')
        ? body.avatarUrl.slice(0, 60000)
        : null;

    if (!profile) {
      const { data: created, error: profErr } = await admin
        .from('player_profiles')
        .insert({
          auth_user_id: userData.user.id,
          display_name: body.displayName?.trim() || 'Player',
          avatar_config: avatarUrl ? { avatarUrl } : {},
        })
        .select('*')
        .single();
      if (profErr) throw profErr;
      profile = created;
    } else if (body.displayName?.trim() || avatarUrl) {
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.displayName?.trim()) updates.display_name = body.displayName.trim();
      if (avatarUrl) updates.avatar_config = { ...(profile.avatar_config || {}), avatarUrl };
      await admin.from('player_profiles').update(updates).eq('id', profile.id);
    }

    if (action === 'create') {
      const maxPlayers = Math.min(15, Math.max(4, Number(body.maxPlayers ?? 15)));
      let roomCode = '';
      let room: any = null;
      let roomErr: any = null;

      for (let attempt = 0; attempt < 5; attempt++) {
        roomCode = generateRoomCode();
        const res = await admin
          .from('rooms')
          .insert({
            code: roomCode,
            name: body.roomName?.trim() || 'കുടുംബ റൂം',
            privacy: body.privacy === 'family' ? 'family' : 'private',
            max_players: maxPlayers,
          })
          .select('*')
          .single();
        if (!res.error && res.data) {
          room = res.data;
          roomErr = null;
          break;
        }
        roomErr = res.error;
        if (res.error?.code !== '23505') break;
      }
      if (roomErr || !room) throw roomErr ?? new Error('Failed to generate unique room code');

      const { data: hostMember, error: memErr } = await admin
        .from('room_members')
        .insert({
          room_id: room.id,
          profile_id: profile.id,
          role: 'host',
          turn_order: 0,
          is_ready: false,
        })
        .select('*')
        .single();
      if (memErr) throw memErr;

      await admin.from('rooms').update({ host_member_id: hostMember.id }).eq('id', room.id);

      const { data: game, error: gameErr } = await admin
        .from('games')
        .insert({ room_id: room.id, status: 'lobby', total_cycles: 1 })
        .select('*')
        .single();
      if (gameErr) throw gameErr;

      await admin.from('game_settings').insert({ game_id: game.id });

      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(
        JSON.stringify({ roomCode, roomId: room.id, memberId: hostMember.id, gameId: game.id, snapshot }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'join') {
      const code = String(body.roomCode ?? '').trim().toUpperCase();
      const { data: room, error: roomErr } = await admin
        .from('rooms')
        .select('*')
        .eq('code', code)
        .single();
      if (roomErr || !room) {
        return new Response(
          JSON.stringify({ error: 'Room not found. Check the code or create a new room.' }),
          {
            status: 404,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }
      if (room.is_closed) {
        return new Response(
          JSON.stringify({ error: 'This room has been closed by the Host. Please create a new room.' }),
          {
            status: 403,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      // Atomic server-side join via PostgreSQL RPC (handles expiry, lock, and last-slot race conditions)
      const { data: rpcJoin, error: rpcJoinErr } = await admin.rpc('rpc_join_room', {
        p_room_id: room.id,
        p_profile_id: profile.id,
      });
      if (!rpcJoinErr && Array.isArray(rpcJoin) && rpcJoin[0]) {
        const res = rpcJoin[0];
        if (!res.ok) {
          const statusMap: Record<string, number> = {
            NOT_FOUND: 404,
            ROOM_CLOSED: 403,
            REMOVED: 403,
            JOIN_LOCKED: 403,
            ROOM_FULL: 409,
          };
          return new Response(JSON.stringify({ error: res.error_message || 'Unable to join room.' }), {
            status: statusMap[res.error_code] ?? 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        const snapshot = await buildRoomSnapshot(admin, room.id);
        return new Response(
          JSON.stringify({
            roomCode: room.code,
            roomId: room.id,
            memberId: res.member_id,
            gameId: res.game_id,
            snapshot,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { data: activeGame } = await admin
        .from('games')
        .select('*')
        .eq('room_id', room.id)
        .in('status', ['lobby', 'start_countdown', 'ready_locked', 'in_progress', 'paused'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      // Check existing member (returning family member)
      const { data: existingMember } = await admin
        .from('room_members')
        .select('*')
        .eq('room_id', room.id)
        .eq('profile_id', profile.id)
        .maybeSingle();

      if (existingMember) {
        if (existingMember.connection_status === 'removed_due_to_disconnect') {
          const canRejoinLobby =
            activeGame?.status === 'lobby' &&
            (existingMember.removal_reason === 'player_left' ||
              existingMember.removal_reason === 'host_transferred_and_left');
          if (!canRejoinLobby) {
            return new Response(
              JSON.stringify({ error: 'Removed player cannot rejoin the current game.' }),
              { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
          await admin
            .from('room_members')
            .update({
              connection_status: 'connected',
              is_connected: true,
              is_ready: false,
              removed_at: null,
              removal_reason: null,
            })
            .eq('id', existingMember.id);
        }
        const snapshot = await buildRoomSnapshot(admin, room.id);
        return new Response(
          JSON.stringify({ roomCode: room.code, roomId: room.id, memberId: existingMember.id, gameId: activeGame?.id, snapshot }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Server-side lock check (after 4s mark or during active game)
      if (
        activeGame &&
        (activeGame.is_join_locked ||
          ['ready_locked', 'in_progress', 'paused'].includes(activeGame.status) ||
          (activeGame.countdown_lock_at && Date.now() >= Date.parse(activeGame.countdown_lock_at)))
      ) {
        return new Response(
          JSON.stringify({ error: 'Room joining is locked for the current game session.' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { count } = await admin
        .from('room_members')
        .select('*', { count: 'exact', head: true })
        .eq('room_id', room.id)
        .eq('is_spectator', false);

      if ((count ?? 0) >= room.max_players) {
        return new Response(JSON.stringify({ error: 'Room is full (maximum 15 players).' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: newMember, error: joinErr } = await admin
        .from('room_members')
        .insert({
          room_id: room.id,
          profile_id: profile.id,
          role: 'player',
          turn_order: count ?? 0,
        })
        .select('*')
        .single();
      if (joinErr) throw joinErr;

      // Enforce permanent audio-only mode
      if (activeGame) {
        await admin
          .from('game_settings')
          .update({ video_mode: 'voice_only' })
          .eq('game_id', activeGame.id);
      }

      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(
        JSON.stringify({ roomCode: room.code, roomId: room.id, memberId: newMember.id, gameId: activeGame?.id, snapshot }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'close_room') {
      const code = String(body.roomCode ?? '').trim().toUpperCase();
      const { actorMemberId } = body;
      const { data: room } = await admin.from('rooms').select('*').eq('code', code).single();
      const authCheck = room ? await authenticateMember(admin, req, room.id, actorMemberId) : { error: 'Room not found', status: 404 };
      if (authCheck.error || !room || room.host_member_id !== actorMemberId) {
        return new Response(JSON.stringify({ error: authCheck.error || 'Only the Host can close the room.' }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const nowIso = new Date().toISOString();
      await admin.from('rooms').update({ is_closed: true, closed_at: nowIso }).eq('id', room.id);
      await admin
        .from('room_members')
        .update({
          connection_status: 'removed_due_to_disconnect',
          is_connected: false,
          removed_at: nowIso,
          removal_reason: 'host_closed_room',
        })
        .eq('room_id', room.id)
        .neq('connection_status', 'removed_due_to_disconnect');

      const { data: latestGame } = await admin
        .from('games')
        .select('id, status')
        .eq('room_id', room.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestGame) {
        if (latestGame.status !== 'completed') {
          await admin.from('games').update({ status: 'completed', completed_at: nowIso }).eq('id', latestGame.id);
        }
        await admin.from('game_events').insert({
          game_id: latestGame.id,
          actor_member_id: actorMemberId,
          event_type: 'room_closed',
          payload: { reason: 'Host closed the room' },
        });
      }

      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'mute_member') {
      const code = String(body.roomCode ?? '').trim().toUpperCase();
      const { actorMemberId, targetMemberId, muted } = body;
      const { data: room } = await admin.from('rooms').select('*').eq('code', code).single();
      const authCheck = room ? await authenticateMember(admin, req, room.id, actorMemberId) : { error: 'Room not found', status: 404 };
      if (authCheck.error || !room || room.host_member_id !== actorMemberId) {
        return new Response(JSON.stringify({ error: authCheck.error || 'Only the Host can mute players.' }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      await admin
        .from('room_members')
        .update({ is_host_muted: Boolean(muted) })
        .eq('room_id', room.id)
        .eq('id', targetMemberId);

      // Immediately revoke/restore LiveKit publish permission for already-connected participants
      await enforceLiveKitParticipantMute(room.id, targetMemberId, Boolean(muted));

      const { data: latestGame } = await admin
        .from('games')
        .select('id')
        .eq('room_id', room.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestGame) {
        await admin.from('game_events').insert({
          game_id: latestGame.id,
          actor_member_id: actorMemberId,
          event_type: muted ? 'member_muted' : 'member_unmuted',
          payload: { targetMemberId, muted: Boolean(muted) },
        });
      }

      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'kick_member') {
      const code = String(body.roomCode ?? '').trim().toUpperCase();
      const { actorMemberId, targetMemberId, reason } = body;
      const cleanReason = String(reason ?? '').trim();
      if (!cleanReason) {
        return new Response(JSON.stringify({ error: 'A kick reason is required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { data: room } = await admin.from('rooms').select('*').eq('code', code).single();
      const authCheck = room ? await authenticateMember(admin, req, room.id, actorMemberId) : { error: 'Room not found', status: 404 };
      if (authCheck.error || !room || room.host_member_id !== actorMemberId) {
        return new Response(JSON.stringify({ error: authCheck.error || 'Only the Host can kick players.' }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (targetMemberId === actorMemberId) {
        return new Response(JSON.stringify({ error: 'Host cannot kick themselves.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const nowIso = new Date().toISOString();
      await admin
        .from('room_members')
        .update({
          connection_status: 'removed_due_to_disconnect',
          is_connected: false,
          removed_at: nowIso,
          removal_reason: `kicked:${cleanReason}`,
        })
        .eq('room_id', room.id)
        .eq('id', targetMemberId);

      const { data: latestGame } = await admin
        .from('games')
        .select('id')
        .eq('room_id', room.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestGame) {
        await admin
          .from('game_players')
          .update({ is_removed: true })
          .eq('game_id', latestGame.id)
          .eq('member_id', targetMemberId);
        await admin.from('game_events').insert({
          game_id: latestGame.id,
          actor_member_id: actorMemberId,
          event_type: 'member_kicked',
          payload: { targetMemberId, reason: cleanReason },
        });
      }

      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'leave_room') {
      const code = String(body.roomCode ?? '').trim().toUpperCase();
      const { memberId } = body;
      const { data: room } = await admin.from('rooms').select('*').eq('code', code).single();
      if (!room) {
        return new Response(JSON.stringify({ error: 'Room not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const authCheck = await authenticateMember(admin, req, room.id, memberId);
      if (authCheck.error) {
        return new Response(JSON.stringify({ error: authCheck.error }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const nowIso = new Date().toISOString();
      await admin
        .from('room_members')
        .update({
          connection_status: 'removed_due_to_disconnect',
          is_connected: false,
          is_ready: false,
          removed_at: nowIso,
          removal_reason: 'player_left',
        })
        .eq('room_id', room.id)
        .eq('id', memberId);

      const { data: latestGame } = await admin
        .from('games')
        .select('id')
        .eq('room_id', room.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestGame) {
        await admin.from('game_events').insert({
          game_id: latestGame.id,
          actor_member_id: memberId,
          event_type: 'member_left',
          payload: { memberId },
        });
      }

      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'transfer_host') {
      const code = String(body.roomCode ?? '').trim().toUpperCase();
      const { actorMemberId, targetMemberId } = body;
      const { data: room } = await admin.from('rooms').select('*').eq('code', code).single();
      const authCheck = room ? await authenticateMember(admin, req, room.id, actorMemberId) : { error: 'Room not found', status: 404 };
      if (authCheck.error || !room || room.host_member_id !== actorMemberId) {
        return new Response(JSON.stringify({ error: authCheck.error || 'Only the Host can transfer host privileges.' }), {
          status: authCheck.status ?? 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!targetMemberId || targetMemberId === actorMemberId) {
        return new Response(JSON.stringify({ error: 'Select another eligible player as the new Host.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { data: target } = await admin
        .from('room_members')
        .select('*')
        .eq('room_id', room.id)
        .eq('id', targetMemberId)
        .neq('connection_status', 'removed_due_to_disconnect')
        .maybeSingle();
      if (!target) {
        return new Response(JSON.stringify({ error: 'Selected player is not eligible.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const nowIso = new Date().toISOString();
      await admin.from('rooms').update({ host_member_id: targetMemberId }).eq('id', room.id);
      await admin.from('room_members').update({ role: 'host' }).eq('id', targetMemberId);
      await admin
        .from('room_members')
        .update({
          role: 'player',
          connection_status: 'removed_due_to_disconnect',
          is_connected: false,
          is_ready: false,
          removed_at: nowIso,
          removal_reason: 'host_transferred_and_left',
        })
        .eq('id', actorMemberId);

      const { data: latestGame } = await admin
        .from('games')
        .select('id')
        .eq('room_id', room.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestGame) {
        await admin.from('game_events').insert({
          game_id: latestGame.id,
          actor_member_id: actorMemberId,
          event_type: 'host_transferred',
          payload: { previousHostId: actorMemberId, newHostId: targetMemberId },
        });
      }

      const snapshot = await buildRoomSnapshot(admin, room.id);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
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
