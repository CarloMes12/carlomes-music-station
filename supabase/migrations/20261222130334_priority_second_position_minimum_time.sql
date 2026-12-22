create or replace function public.priority_begin(rid uuid,did uuid,use_discount boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.requests%rowtype; o public.priority_orders%rowtype; s public.settings%rowtype; p public.playback%rowtype; ahead bigint; current_time_at timestamptz; remaining_ms numeric;
begin
 perform pg_advisory_xact_lock(81023651);
 select * into s from public.settings where id=1;
 if not coalesce(s.priority_enabled,false) or not coalesce(s.requests_open,false) then raise exception 'Priorità non disponibile'; end if;
 select * into r from public.requests where id=rid and device_id=did for update;
 if not found or r.status<>'pending' or r.priority_at is not null then raise exception 'Richiesta non disponibile'; end if;
 if not exists(select 1 from public.requests q where q.status='pending' and q.priority_at is null and (q.position,q.created_at,q.id)<(r.position,r.created_at,r.id)) then
  raise exception 'Sei già nella prima posizione disponibile';
 end if;
 -- Count the full queue using exactly the same ordering as the DJ and projector.
 select count(*) into ahead from public.requests q
 where q.status='pending' and
 (q.priority_at is not null or (q.position,q.created_at,q.id)<(r.position,r.created_at,r.id));
 if ahead=1 then
  select * into p from public.playback where id=1;
  current_time_at:=clock_timestamp();
  if not found or p.track_id is null or btrim(p.track_id)='' or p.title='__CARLOMES_ANNOUNCEMENT__'
     or p.duration_ms is null or p.duration_ms<=0
     or p.updated_at<current_time_at-interval '15 seconds' or p.updated_at>current_time_at+interval '15 seconds' then
   raise exception 'Salta la coda non disponibile: la prossima canzone potrebbe iniziare a breve.';
  end if;
  remaining_ms:=p.duration_ms-greatest(0,p.position_ms)-
   case when p.playing then greatest(0,extract(epoch from (current_time_at-p.updated_at))*1000) else 0 end;
  if remaining_ms<=60000 then
   raise exception 'La tua canzone è quasi la prossima: mancano al massimo 60 secondi. Non serve acquistare la priorità.';
  end if;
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
