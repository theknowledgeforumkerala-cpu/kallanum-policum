-- Enforce permanent audio-only mode and add persistent real-time text chat

alter table public.game_settings
  alter column video_mode set default 'voice_only';

update public.game_settings
  set video_mode = 'voice_only'
  where video_mode <> 'voice_only';

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  member_id uuid not null references public.room_members(id) on delete cascade,
  sender_name text not null,
  sender_avatar text not null default '',
  message_text text not null check (char_length(message_text) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_room_created
  on public.chat_messages(room_id, created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "Room members can read chat messages" on public.chat_messages;
create policy "Room members can read chat messages"
  on public.chat_messages for select
  using (
    exists (
      select 1 from public.room_members rm
      where rm.room_id = chat_messages.room_id
        and rm.connection_status <> 'removed_due_to_disconnect'
    )
  );

drop policy if exists "Room members can insert own chat messages" on public.chat_messages;
create policy "Room members can insert own chat messages"
  on public.chat_messages for insert
  with check (
    exists (
      select 1 from public.room_members rm
      where rm.id = chat_messages.member_id
        and rm.room_id = chat_messages.room_id
        and rm.connection_status <> 'removed_due_to_disconnect'
    )
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;
