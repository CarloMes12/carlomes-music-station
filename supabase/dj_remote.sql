-- Run once in Supabase SQL Editor.
create table if not exists public.dj_remote_commands (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 action text not null check(action in ('toggle','skip','stop','start','play')),
 request_id text,
 status text not null default 'pending' check(status in ('pending','running','done','error')),
 message text
);
alter table public.dj_remote_commands enable row level security;
revoke all on public.dj_remote_commands from anon, authenticated;
grant select,insert,update on public.dj_remote_commands to authenticated;
grant usage,select on sequence public.dj_remote_commands_id_seq to authenticated;
drop policy if exists dj_remote_only on public.dj_remote_commands;
create policy dj_remote_only on public.dj_remote_commands for all to authenticated using (public.is_dj()) with check (public.is_dj());
