// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { buildRoomSnapshot } from '../_shared/snapshot.ts';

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

    if (!profile) {
      const { data: created, error: profErr } = await admin
        .from('player_profiles')
        .insert({
          auth_user_id: userData.user.id,
          display_name: body.displayName?.trim() || 'Player',
        })
        .select('*')
        .single();
      if (profErr) throw profErr;
      profile = created;
    } else if (body.displayName?.trim()) {
      await admin
        .from('player_profiles')
        .update({ display_name: body.displayName.trim(), updated_at: new Date().toISOString() })
        .eq('id', profile.id);
    }

    if (action === 'create') {
      const roomCode = generateRoomCode();
      const maxPlayers = Math.min(15, Math.max(4, Number(body.maxPlayers ?? 15)));

      const { data: room, error: roomErr } = await admin
        .from('rooms')
        .insert({
          code: roomCode,
          name: body.roomName?.trim() || 'കുടുംബ റൂം',
          privacy: body.privacy === 'family' ? 'family' : 'private',
          max_players: maxPlayers,
        })
        .select('*')
        .single();
      if (roomErr) throw roomErr;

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
        return new Response(JSON.stringify({ error: 'Room not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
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
          return new Response(
            JSON.stringify({ error: 'Removed player cannot rejoin the current game.' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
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

      // Update video_mode if 11th player joined
      if (activeGame && (count ?? 0) + 1 > 10) {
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
