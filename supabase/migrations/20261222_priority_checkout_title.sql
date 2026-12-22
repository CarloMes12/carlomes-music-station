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
 return to_jsonb(o)||jsonb_build_object('track_title',r.title);
end $$;
