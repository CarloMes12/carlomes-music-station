-- Run once in Supabase SQL Editor. Existing requests are not changed.
create or replace function public.music_station_offensive(value text)
returns boolean language sql immutable set search_path = pg_catalog as $$
 select regexp_replace(translate(lower(coalesce(value,'')),
 'àáèéìíòóùú013457@','aaeeiioouuoieasta'), '[^a-z0-9]+',' ','g')
 ~ '(^|[^a-z0-9])(cazz[oaie]|cazzat[ae]|vaffanculo|fanculo|merd[ae]|stronz[oaie]|stronzat[ae]|puttan[ae]|troi[ae]|bastard[oaie]|coglion[ei]|cretin[oaie]|idiot[aei]|imbecill[ei]|figlio di puttana|porco dio|dio cane|porca madonna|froci[oaie]|ricchion[ei]|negro|negra|fuck|fucking|shit|bitch|asshole)([^a-z0-9]|$)';
$$;
create or replace function public.music_station_validate_request()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
 if tg_op = 'UPDATE' then
   if new.requester is not distinct from old.requester and new.dedication is not distinct from old.dedication then return new; end if;
 end if;
 if public.music_station_offensive(new.requester) or public.music_station_offensive(new.dedication) then
   raise exception 'Il nome o la dedica contiene parole offensive. Modifica il testo e riprova.' using errcode = '22023';
 end if;
 if char_length(btrim(coalesce(new.dedication,''))) not in (0) and char_length(btrim(coalesce(new.dedication,''))) not between 10 and 100 then
   raise exception 'La dedica deve contenere da 10 a 100 caratteri.' using errcode = '22023';
 end if;
 return new;
end;
$$;
drop trigger if exists music_station_validate_request on public.requests;
create trigger music_station_validate_request before insert or update of requester, dedication on public.requests for each row execute function public.music_station_validate_request();
