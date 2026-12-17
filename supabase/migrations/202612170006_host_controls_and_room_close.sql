-- Host room closure & server-enforced host mute controls

alter table public.rooms
  add column if not exists is_closed boolean not null default false,
  add column if not exists closed_at timestamptz null;

alter table public.room_members
  add column if not exists is_host_muted boolean not null default false;
