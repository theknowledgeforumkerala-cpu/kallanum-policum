// @ts-nocheck — Deno Edge Function runtime
import { corsHeaders } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { authenticateMember } from '../_shared/auth.ts';

async function signJwtHS256(payload: Record<string, unknown>, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64(payload);
  const data = `${header}.${body}`;

  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${data}.${sigB64}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const admin = createAdminClient();
    const { roomId, memberId } = await req.json();

    const authCheck = await authenticateMember(admin, req, roomId, memberId);
    if (authCheck.error) {
      return new Response(JSON.stringify({ error: authCheck.error }), {
        status: authCheck.status ?? 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: memberInfo } = await admin
      .from('room_members')
      .select('is_host_muted')
      .eq('id', memberId)
      .single();

    const { count } = await admin
      .from('room_members')
      .select('*', { count: 'exact', head: true })
      .eq('room_id', roomId)
      .neq('connection_status', 'removed_due_to_disconnect');

    const totalPlayers = count ?? 1;
    const audioMode = 'voice_only';

    const apiKey = Deno.env.get('LIVEKIT_API_KEY') ?? '';
    const apiSecret = Deno.env.get('LIVEKIT_API_SECRET') ?? '';
    if (!apiKey || !apiSecret) {
      return new Response(
        JSON.stringify({ error: 'LiveKit credentials not configured on server', audioMode }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const now = Math.floor(Date.now() / 1000);
    const token = await signJwtHS256(
      {
        iss: apiKey,
        sub: memberId,
        nbf: now,
        exp: now + 3600,
        video: {
          room: roomId,
          roomJoin: true,
          canPublish: !memberInfo?.is_host_muted,
          canSubscribe: true,
          canPublishSources: memberInfo?.is_host_muted ? [] : ['microphone'],
        },
      },
      apiSecret
    );

    return new Response(JSON.stringify({ token, audioMode, totalPlayers }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
