-- Salta la coda: additive migration. Disabled until verified.
begin;
alter table public.settings add column if not exists priority_enabled boolean not null default false;
alter table public.settings add column if not exists priority_price_cents integer not null default 200 check (priority_price_cents between 50 and 2000);
alter table public.requests add column if not exists priority_at timestamptz;
alter table public.playback add column if not exists priority boolean not null default false;
create index if not exists requests_priority_pending on public.requests(priority_at asc nulls last, position, created_at, id) where status='pending';
create table if not exists public.priority_orders (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.requests(id),
 amount_cents integer not null check(amount_cents between 50 and 2000),
 discount boolean not null default false,
 state text not null default 'open' check(state in ('open','fulfilled','refund_pending','refunded','not_needed','expired')),
 stripe_session_id text unique, stripe_payment_intent text,
 paid_cents integer check(paid_cents>=0), refund_id text,
 created_at timestamptz not null default now(), completed_at timestamptz,
 check(paid_cents is null or paid_cents<=amount_cents)
);
create unique index if not exists priority_one_active on public.priority_orders(request_id) where state in ('open','fulfilled','refund_pending');
alter table public.priority_orders enable row level security;
revoke all on public.priority_orders from public, anon, authenticated;
grant select on public.priority_orders to authenticated;
grant all on public.priority_orders to service_role;
create policy priority_dj_read on public.priority_orders for select to authenticated using ((select public.is_dj()));
create or replace view public.public_queue as select id,title,requester,position,priority_at,created_at from public.requests where status='pending';
create or replace view public.public_queue_eta as select id,title,requester,position,duration_ms,priority_at,created_at from public.requests where status='pending';
create or replace view public.public_settings as select requests_open,cooldown_seconds,priority_enabled,priority_price_cents from public.settings where id=1;
-- Existing views intentionally publish only the listed fields, never device ids or Stripe records.
-- Checkout uses a high-entropy device UUID already privately issued by the guest site.
create or replace function public.priority_begin(rid uuid,did uuid,use_discount boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.requests%rowtype; o public.priority_orders%rowtype; s public.settings%rowtype;
begin
 perform pg_advisory_xact_lock(81023651);
 select * into s from public.settings where id=1;
 if not coalesce(s.priority_enabled,false) or not coalesce(s.requests_open,false) then raise exception 'Priorità non disponibile'; end if;
 select * into r from public.requests where id=rid and device_id=did for update;
 if not found or r.status<>'pending' or r.priority_at is not null then raise exception 'Richiesta non disponibile'; end if;
 if not exists(select 1 from public.requests q where q.status='pending' and q.priority_at is null and (q.position,q.created_at,q.id)<(r.position,r.created_at,r.id)) then
  raise exception 'Sei già nella prima posizione disponibile';
 end if;
 select * into o from public.priority_orders where request_id=rid and state in ('open','fulfilled','refund_pending') for update;
 if found then
  if o.state <> 'open' then raise exception 'Pagamento già gestito'; end if;
  if o.discount<>use_discount then raise exception 'Esiste già un pagamento aperto: usa la stessa scelta di sconto'; end if;
 else
  insert into public.priority_orders(request_id,amount_cents,discount) values(rid,s.priority_price_cents,use_discount) returning * into o;
 end if;
 return to_jsonb(o);
end $$;
create or replace function public.priority_finalize(oid uuid,sid text,pi text,amount integer,zero_verified boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.priority_orders%rowtype; r public.requests%rowtype;
begin
 perform pg_advisory_xact_lock(81023651);
 select * into o from public.priority_orders where id=oid for update;
 if not found then raise exception 'Order missing'; end if;
 if o.stripe_session_id is not null and o.stripe_session_id<>sid then raise exception 'Session mismatch'; end if;
 if amount<>(case when o.discount then 0 else o.amount_cents end) or (amount=0 and not zero_verified) or (amount>0 and pi is null) then raise exception 'Payment mismatch'; end if;
 if o.state in ('fulfilled','refund_pending','refunded','not_needed') then return to_jsonb(o); end if;
 if o.state<>'open' then raise exception 'Unexpected state'; end if;
 select * into r from public.requests where id=o.request_id for update;
 -- No money is retained if the request has already advanced or there is no benefit.
 if found and r.status='pending' and r.priority_at is null and exists(
   select 1 from public.requests q where q.status='pending' and q.priority_at is null and (q.position,q.created_at,q.id)<(r.position,r.created_at,r.id)
 ) then
  update public.requests set priority_at=clock_timestamp() where id=r.id;
  o.state:='fulfilled';
 else
  o.state:=case when amount=0 then 'not_needed' else 'refund_pending' end;
 end if;
 update public.priority_orders set state=o.state,stripe_session_id=sid,stripe_payment_intent=pi,paid_cents=amount,completed_at=now() where id=oid returning * into o;
 return to_jsonb(o);
end $$;
revoke all on function public.priority_begin(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.priority_finalize(uuid,text,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.priority_begin(uuid,uuid,boolean) to service_role;
grant execute on function public.priority_finalize(uuid,text,text,integer,boolean) to service_role;
create or replace function public.priority_status(rid uuid,did uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.requests%rowtype; o public.priority_orders%rowtype;
begin
 select * into r from public.requests where id=rid and device_id=did;
 if not found then return null; end if;
 select * into o from public.priority_orders where request_id=rid order by created_at desc limit 1;
 return jsonb_build_object('state',coalesce(o.state,'none'),'priority',r.priority_at is not null);
end $$;
revoke all on function public.priority_status(uuid,uuid) from public,anon,authenticated;
grant execute on function public.priority_status(uuid,uuid) to service_role;
-- Both queue selection and fulfillment share the same transaction lock.
create or replace function public.priority_claim_next(chosen uuid default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.requests%rowtype; first_row public.requests%rowtype;
begin
 if not public.is_dj() then raise exception 'Non autorizzato'; end if;
 perform pg_advisory_xact_lock(81023651);
 select * into first_row from public.requests where status='pending' order by priority_at asc nulls last,position,created_at,id limit 1 for update;
 if not found then return null; end if;
 if chosen is null or chosen=first_row.id then r:=first_row;
 else
  if first_row.priority_at is not null then raise exception 'Prima riproduci la richiesta prioritaria'; end if;
  select * into r from public.requests where id=chosen and status='pending' for update;
  if not found then return null; end if;
 end if;
 update public.requests set status='playing' where id=r.id returning * into r;
 return to_jsonb(r);
end $$;
revoke all on function public.priority_claim_next(uuid) from public,anon;
grant execute on function public.priority_claim_next(uuid) to authenticated;
-- Prevent a stale regia from removing a confirmed priority request.
create or replace function public.priority_protect_request() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('anon','authenticated') and new.priority_at is distinct from old.priority_at then raise exception 'Priorità assegnata solo dal server'; end if;
 if old.priority_at is not null and old.status='pending' and new.status='rejected' then raise exception 'Richiesta prioritaria: riprodurla prima di rimuoverla'; end if;
 return new;
end $$;
create trigger priority_protect_request before update on public.requests for each row execute function public.priority_protect_request();
commit;