-- Carlo.Mes Music Station
-- Migrazione: dedica sul proiettore, visibile dall'inizio della lettura a fine canzone.
-- Da eseguire una volta nel Supabase SQL Editor del progetto Music Station.
-- Non modifica le richieste e non elimina alcuna canzone.
alter table public.playback
  add column if not exists dedication_text text,
  add column if not exists dedication_visible boolean not null default false;

-- In caso di riavvio, non lasciare visibile una vecchia dedica.
update public.playback
set dedication_text = null, dedication_visible = false
where id = 1;

comment on column public.playback.dedication_text is 'Dedica del brano corrente, visualizzabile solo dopo avvio dello speaker.';
comment on column public.playback.dedication_visible is 'Attivato allo start della voce, resta true fino al prossimo brano.';
