// @ts-nocheck — Deno Edge Function runtime
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export async function authenticateMember(
  admin: SupabaseClient,
  req: Request,
  roomId?: string,
  claimedMemberId?: string | null
): Promise<{ userId: string; memberId?: string; error?: string; status?: number }> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return { userId: '', error: 'Unauthorized: missing token', status: 401 };
  }
  const token = authHeader.replace(/^Bearer\s+/i, '');
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { userId: '', error: 'Unauthorized: invalid session token', status: 401 };
  }

  const userId = userData.user.id;
  if (!roomId || !claimedMemberId) {
    return { userId };
  }

  const { data: member } = await admin
    .from('room_members')
    .select('id, connection_status, player_profiles!inner(auth_user_id)')
    .eq('id', claimedMemberId)
    .eq('room_id', roomId)
    .maybeSingle();

  if (!member || member.player_profiles?.auth_user_id !== userId) {
    return { userId, error: 'Forbidden: member identity does not match authenticated user', status: 403 };
  }
  if (member.connection_status === 'removed_due_to_disconnect') {
    return { userId, error: 'Forbidden: removed player cannot perform actions', status: 403 };
  }

  return { userId, memberId: member.id };
}
