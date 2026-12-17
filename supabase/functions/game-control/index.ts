// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';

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
    const { action, gameId, memberId, roles, totalCycles, settings, isReady } = await req.json();

    const { data: game, error: gameErr } = await admin
      .from('games')
      .select('*, rooms!inner(host_member_id)')
      .eq('id', gameId)
      .single();

    if (gameErr || !game) {
      return new Response(JSON.stringify({ error: 'Game not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'configure') {
      if (memberId !== game.rooms.host_member_id) {
        return new Response(JSON.stringify({ error: 'Host permission required' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: activeMembers } = await admin
        .from('room_members')
        .select('id')
        .eq('room_id', game.room_id)
        .eq('is_spectator', false)
        .neq('connection_status', 'removed_due_to_disconnect');

      const playerCount = activeMembers?.length ?? 0;
      if (playerCount < 4 || playerCount > 15 || !Array.isArray(roles) || roles.length !== playerCount) {
        return new Response(
          JSON.stringify({ error: 'Role count must equal active players (4–15).' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await admin.from('game_roles').delete().eq('game_id', gameId);
      await admin.from('game_roles').insert(
        roles.map((r, idx) => ({
          game_id: gameId,
          name_ml: r.nameMl,
          points: r.points,
          is_police: Boolean(r.isPolice),
          is_thief: Boolean(r.isThief),
          slot_index: idx,
        }))
      );

      const cycles = Math.max(1, Number(totalCycles ?? 1));
      await admin
        .from('games')
        .update({
          total_cycles: cycles,
          active_player_count: playerCount,
          total_rounds: playerCount * cycles,
        })
        .eq('id', gameId);

      if (settings) {
        await admin
          .from('game_settings')
          .update({
            reveal_timer_sec: settings.revealTimerSec ?? 20,
            police_guess_timer_sec: settings.policeGuessTimerSec ?? 30,
            discussion_timer_sec: settings.discussionTimerSec ?? 0,
            auto_reveal: settings.autoReveal ?? true,
            heartbeat_timeout_sec: settings.heartbeatTimeoutSec ?? 12,
            reconnect_grace_sec: settings.reconnectGraceSec ?? 60,
            video_mode: playerCount <= 10 ? 'video_voice' : 'voice_only',
          })
          .eq('game_id', gameId);
      }

      return new Response(JSON.stringify({ ok: true }), {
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

        await admin.from('room_members').update({ is_ready: false }).eq('id', memberId);
        await admin
          .from('games')
          .update({
            status: 'lobby',
            countdown_started_at: null,
            countdown_lock_at: null,
            countdown_ends_at: null,
            is_join_locked: false,
          })
          .eq('id', gameId);

        return new Response(JSON.stringify({ ok: true, status: 'lobby' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await admin.from('room_members').update({ is_ready: true }).eq('id', memberId);

      const { data: members } = await admin
        .from('room_members')
        .select('id, is_ready')
        .eq('room_id', game.room_id)
        .eq('is_spectator', false)
        .neq('connection_status', 'removed_due_to_disconnect');

      const allReady = (members?.length ?? 0) >= 4 && members.every((m) => m.is_ready);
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
          .eq('id', gameId);
      }

      return new Response(JSON.stringify({ ok: true, allReady }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'tick_countdown') {
      const now = Date.now();
      if (game.status === 'start_countdown' && game.countdown_lock_at && now >= Date.parse(game.countdown_lock_at)) {
        await admin
          .from('games')
          .update({ status: 'ready_locked', is_join_locked: true })
          .eq('id', gameId);
      }

      if (
        (game.status === 'start_countdown' || game.status === 'ready_locked') &&
        game.countdown_ends_at &&
        now >= Date.parse(game.countdown_ends_at)
      ) {
        const { data: active } = await admin
          .from('room_members')
          .select('id, turn_order, profile_id, player_profiles!inner(display_name)')
          .eq('room_id', game.room_id)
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
            .eq('id', gameId);
          return new Response(JSON.stringify({ ok: true, aborted: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        await admin.from('game_players').insert(
          active.map((m, idx) => ({
            game_id: gameId,
            member_id: m.id,
            turn_order: idx,
            display_name: m.player_profiles.display_name,
          }))
        );

        await admin
          .from('games')
          .update({
            status: 'in_progress',
            is_join_locked: true,
            current_round_number: 1,
            active_player_count: active.length,
            total_rounds: active.length * game.total_cycles,
            started_at: new Date(now).toISOString(),
          })
          .eq('id', gameId);

        await admin.from('rounds').insert({
          game_id: gameId,
          round_number: 1,
          cycle_number: 1,
          folder_member_id: active[0].id,
          phase: 'fold_shake_drop',
          fold_state: 'idle',
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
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
