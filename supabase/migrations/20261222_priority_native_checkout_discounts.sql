-- Accept discounts verified by Stripe Checkout; retain validation for legacy orders.
begin;
alter table public.priority_orders add column if not exists checkout_promos boolean not null default false;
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
  -- Existing legacy sessions are migrated by the trusted Checkout API.
 else
  insert into public.priority_orders(request_id,amount_cents,discount,checkout_promos) values(rid,s.priority_price_cents,false,true) returning * into o;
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
 if amount is null or amount<0 or amount>o.amount_cents or (not o.checkout_promos and amount<>(case when o.discount then 0 else o.amount_cents end)) or (amount=0 and not coalesce(zero_verified,false)) or (amount>0 and pi is null) then raise exception 'Payment mismatch'; end if;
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
commit;