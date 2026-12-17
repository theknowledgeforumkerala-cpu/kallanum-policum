-- Connection Monitoring, Reconnection Grace Period & Automatic Removal

CREATE TYPE public.connection_status AS ENUM (
  'connected',
  'unstable',
  'disconnected',
  'reconnecting',
  'removed_due_to_disconnect'
);

ALTER TABLE public.game_settings
  ADD COLUMN IF NOT EXISTS heartbeat_timeout_sec integer NOT NULL DEFAULT 12 CHECK (heartbeat_timeout_sec BETWEEN 5 AND 60),
  ADD COLUMN IF NOT EXISTS reconnect_grace_sec integer NOT NULL DEFAULT 60 CHECK (reconnect_grace_sec BETWEEN 15 AND 300);

ALTER TABLE public.room_members
  ADD COLUMN IF NOT EXISTS connection_status public.connection_status NOT NULL DEFAULT 'connected',
  ADD COLUMN IF NOT EXISTS last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS missed_heartbeats integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS disconnected_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS grace_expires_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS removed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS removal_reason text NULL;

ALTER TABLE public.game_players
  ADD COLUMN IF NOT EXISTS is_removed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS removed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS removal_reason text NULL;

ALTER TABLE public.rounds
  ADD COLUMN IF NOT EXISTS is_paused_for_disconnect boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS paused_reason text NULL;

CREATE INDEX IF NOT EXISTS idx_room_members_grace
  ON public.room_members(room_id, connection_status, grace_expires_at)
  WHERE grace_expires_at IS NOT NULL;
