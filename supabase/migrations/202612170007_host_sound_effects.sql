-- Host-controlled room-wide sound effects toggle

alter table public.game_settings
  add column if not exists sound_effects_enabled boolean not null default true;
