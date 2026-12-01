-- Run once in Supabase SQL Editor. No changes to existing request permissions.
alter table public.playback add column if not exists eta_announcement_count integer not null default 0;
alter table public.playback add column if not exists eta_announcement_every integer not null default 5;
alter table public.playback add column if not exists eta_announcement_ms integer not null default 23000;
alter table public.playback add column if not exists eta_request_id text;
create or replace view public.public_queue_eta as
select id,title,requester,position,duration_ms from public.requests where status='pending';
revoke all on public.public_queue_eta from public, anon, authenticated;
grant select on public.public_queue_eta to anon, authenticated;
notify pgrst, 'reload schema';
