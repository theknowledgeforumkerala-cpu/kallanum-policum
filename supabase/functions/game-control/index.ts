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
    const admin = createAdminClient();
    const body = await req.json();
    const { action, roomCode, gameId, actorMemberId, memberId, roles, totalCycles, maxPlayers, settings, isReady } = body;
    const effectiveMemberId = actorMemberId ?? memberId;

    const { roomId, game } = await resolveRoomContext(admin, { roomCode, gameId });
    if (!roomId || !game) {
      return new Response(JSON.stringify({ error: 'Game not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authCheck = await authenticateMember(
      admin,
      req,
      roomId,
      action === 'tick_countdown' ? null : effectiveMemberId
    );
    if (authCheck.error) {
      return new Response(JSON.stringify({ error: authCheck.error }), {
        status: authCheck.status ?? 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: room } = await admin
      .from('rooms')
      .select('host_member_id, max_players')
      .eq('id', roomId)
      .single();

    if (action === 'configure') {
      if (effectiveMemberId !== room?.host_member_id) {
        return new Response(JSON.stringify({ error: 'Host permission required' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: activeMembers } = await admin
        .from('room_members')
        .select('id')
        .eq('room_id', roomId)
        .eq('is_spectator', false)
        .neq('connection_status', 'removed_due_to_disconnect');

      const playerCount = activeMembers?.length ?? 0;
      if (typeof maxPlayers === 'number') {
        const clampedMax = Math.min(15, Math.max(Math.max(4, playerCount), Math.floor(maxPlayers)));
        await admin.from('rooms').update({ max_players: clampedMax }).eq('id', roomId);
      }

      if (Array.isArray(roles) && roles.length > 0) {
        const hasPolice = roles.some((r) => r.isPolice);
        const hasThief = roles.some((r) => r.isThief);
        if (!hasPolice || !hasThief) {
          return new Response(
            JSON.stringify({ error: 'Police and Thief are mandatory roles.' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        await admin.from('game_roles').delete().eq('game_id', game.id);
        await admin.from('game_roles').insert(
          roles.map((r, idx) => ({
            game_id: game.id,
            name_ml: r.nameMl,
            points: r.points,
            is_police: Boolean(r.isPolice),
            is_thief: Boolean(r.isThief),
            slot_index: idx,
          }))
        );
      }

      const cycles = Math.max(1, Math.min(10, Number(totalCycles ?? game.total_cycles ?? 1)));
      await admin
        .from('games')
        .update({
          total_cycles: cycles,
          active_player_count: Math.max(4, playerCount),
          total_rounds: Math.max(4, playerCount) * cycles,
        })
        .eq('id', game.id);

      if (settings) {
        const baseSettings = {
          reveal_timer_sec: Math.max(5, Math.min(120, Number(settings.revealTimerSec ?? 20))),
          police_guess_timer_sec: Math.max(10, Math.min(120, Number(settings.policeGuessTimerSec ?? 30))),
          discussion_timer_sec: Math.max(0, Math.min(180, Number(settings.discussionTimerSec ?? 0))),
          auto_reveal: settings.autoReveal ?? true,
          heartbeat_timeout_sec: settings.heartbeatTimeoutSec ?? 12,
          reconnect_grace_sec: settings.reconnectGraceSec ?? 60,
          video_mode: 'voice_only',
        };
        const { error: sfxErr } = await admin
          .from('game_settings')
          .update({
            ...baseSettings,
            sound_effects_enabled: settings.soundEffectsEnabled ?? true,
          })
          .eq('game_id', game.id);
        if (sfxErr) {
          await admin.from('game_settings').update(baseSettings).eq('game_id', game.id);
        }
      }

      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'set_ready') {
      const now = Date.now();
      if (!isReady) {
        if (
          game.is_join_locked ||
          (game.countdown_lock_at && now >= Date.parse(game.countdown_lock_at))
        ) {
          return new Response(
            JSON.stringify({ error: 'Cannot cancel readiness after the 4-second lock.' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        await admin.from('room_members').update({ is_ready: false }).eq('id', effectiveMemberId);
        await admin
          .from('games')
          .update({
            status: 'lobby',
            countdown_started_at: null,
            countdown_lock_at: null,
            countdown_ends_at: null,
            is_join_locked: false,
          })
          .eq('id', game.id);

        const snapshot = await buildRoomSnapshot(admin, roomId);
        return new Response(JSON.stringify(snapshot), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await admin.from('room_members').update({ is_ready: true }).eq('id', effectiveMemberId);

      const { data: members } = await admin
        .from('room_members')
        .select('id, is_ready')
        .eq('room_id', roomId)
        .eq('is_spectator', false)
        .neq('connection_status', 'removed_due_to_disconnect');

      const { count: roleCount } = await admin
        .from('game_roles')
        .select('*', { count: 'exact', head: true })
        .eq('game_id', game.id);

      const allReady =
        (members?.length ?? 0) >= 4 &&
        members.every((m) => m.is_ready) &&
        (roleCount ?? 0) === (members?.length ?? 0);

      if (allReady && game.status === 'lobby') {
        await admin
          .from('games')
          .update({
            status: 'start_countdown',
            countdown_started_at: new Date(now).toISOString(),
            countdown_lock_at: new Date(now + 4000).toISOString(),
            countdown_ends_at: new Date(now + 8000).toISOString(),
            is_join_locked: false,
          })
          .eq('id', game.id);
      }

      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'tick_countdown') {
      const now = Date.now();
      if (game.status === 'start_countdown' && game.countdown_lock_at && now >= Date.parse(game.countdown_lock_at)) {
        await admin
          .from('games')
          .update({ status: 'ready_locked', is_join_locked: true })
          .eq('id', game.id);
      }

      if (
        (game.status === 'start_countdown' || game.status === 'ready_locked') &&
        game.countdown_ends_at &&
        now >= Date.parse(game.countdown_ends_at)
      ) {
        const { error: launchRpcErr } = await admin.rpc('rpc_launch_game_round_one', {
          p_game_id: game.id,
          p_room_id: roomId,
        });

        if (launchRpcErr) {
          const { data: active } = await admin
            .from('room_members')
            .select('id, turn_order, profile_id, player_profiles!inner(display_name)')
            .eq('room_id', roomId)
            .eq('is_spectator', false)
            .neq('connection_status', 'removed_due_to_disconnect')
            .order('turn_order', { ascending: true });

          if (!active || active.length < 4) {
            await admin
              .from('games')
              .update({
                status: 'lobby',
                countdown_started_at: null,
                countdown_lock_at: null,
                countdown_ends_at: null,
                is_join_locked: false,
              })
              .eq('id', game.id)
              .in('status', ['start_countdown', 'ready_locked']);
          } else {
            const { data: launchedGame } = await admin
              .from('games')
              .update({
                status: 'in_progress',
                is_join_locked: true,
                current_round_number: 1,
                active_player_count: active.length,
                total_rounds: active.length * game.total_cycles,
                started_at: new Date(now).toISOString(),
              })
              .eq('id', game.id)
              .in('status', ['start_countdown', 'ready_locked'])
              .select('id')
              .maybeSingle();

            if (launchedGame) {
              await admin.from('game_players').upsert(
                active.map((m, idx) => ({
                  game_id: game.id,
                  member_id: m.id,
                  turn_order: idx,
                  display_name: m.player_profiles.display_name,
                })),
                { onConflict: 'game_id,member_id' }
              );

              await admin.from('rounds').insert({
                game_id: game.id,
                round_number: 1,
                cycle_number: 1,
                folder_member_id: active[0].id,
                phase: 'fold_shake_drop',
                fold_state: 'idle',
              });
            }
          }
        }
      }

      const snapshot = await buildRoomSnapshot(admin, roomId);
      return new Response(JSON.stringify(snapshot), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'play_again') {
      const { actorMemberId } = body;
      const { data: room } = await admin.from('rooms').select('*').eq('id', roomId).single();
      if (!room || room.is_closed) {
        return new Response(JSON.stringify({ error: 'Room is closed.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (room.host_member_id !== actorMemberId) {
        return new Response(JSON.stringify({ error: 'Only the Host can start a new game.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: members } = await admin
        .from('room_members')
        .select('*')
        .eq('room_id', roomId)
        .neq('connection_status', 'removed_due_to_disconnect')
        .eq('is_spectator', false);

      const eligible = members ?? [];
      if (eligible.length < 4) {
        return new Response(
          JSON.stringify({ error: 'Waiting for more players (minimum 4 eligible players required).' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await admin
        .from('room_members')
        .update({ is_ready: false })
        .eq('room_id', roomId)
        .neq('connection_status', 'removed_due_to_disconnect');

      const { data: newGame, error: newGameErr } = await admin
        .from('games')
        .insert({
          room_id: roomId,
          status: 'lobby',
          total_cycles: 1,
          total_rounds: eligible.length,
          current_round_number: 0,
          current_cycle: 1,
        })
        .select('*')
        .single();
      if (newGameErr) throw newGameErr;

      await admin.from('game_settings').insert({
        game_id: newGame.id,
        video_mode: 'voice_only',
      });

      const defaultRoles = [
        { name_ml: 'പോലീസ്', points: 100, is_police: true, is_thief: false },
        { name_ml: 'കള്ളൻ', points: 0, is_police: false, is_thief: true },
        { name_ml: 'രാജാവ്', points: 2000, is_police: false, is_thief: false },
        { name_ml: 'രാജ്ഞി', points: 1500, is_police: false, is_thief: false },
        { name_ml: 'മന്ത്രി', points: 1000, is_police: false, is_thief: false },
        { name_ml: 'രാജകുമാരൻ', points: 800, is_police: false, is_thief: false },
        { name_ml: 'സൈനികൻ', points: 500, is_police: false, is_thief: false },
        { name_ml: 'കാവൽക്കാരൻ', points: 400, is_police: false, is_thief: false },
        { name_ml: 'ജാസൂസ്', points: 600, is_police: false, is_thief: false },
        { name_ml: 'അധ്യാപകൻ', points: 350, is_police: false, is_thief: false },
        { name_ml: 'വ്യാപാരി', points: 300, is_police: false, is_thief: false },
        { name_ml: 'കർഷകൻ', points: 250, is_police: false, is_thief: false },
        { name_ml: 'മുനി', points: 450, is_police: false, is_thief: false },
      ];
      const rolesToInsert = Array.from({ length: eligible.length }, (_, idx) => {
        const r = defaultRoles[idx] ?? {
          name_ml: `കഥാപാത്രം-${idx + 1}`,
          points: 200,
          is_police: false,
          is_thief: false,
        };
        return { game_id: newGame.id, ...r, slot_index: idx };
      });
      await admin.from('game_roles').insert(rolesToInsert);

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
