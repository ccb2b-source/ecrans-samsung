-- À exécuter dans Supabase > SQL Editor.
-- Ensuite : Authentication > Users > créer le compte admin.
-- Puis remplir js/config.js avec l'URL du projet et la clé anon/publishable.

create table if not exists public.signage_state (
  id int primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.signage_screens (
  id int primary key,
  last_seen timestamptz not null default now(),
  current text not null default ''
);

insert into public.signage_state (id, data)
values (1, '{}'::jsonb)
on conflict (id) do nothing;

alter table public.signage_state enable row level security;
alter table public.signage_screens enable row level security;

-- Les écrans lisent l'état sans compte.
drop policy if exists "state public read" on public.signage_state;
create policy "state public read"
on public.signage_state for select
to anon, authenticated
using (true);

-- Seul un utilisateur connecté modifie l'état.
drop policy if exists "state authenticated update" on public.signage_state;
create policy "state authenticated update"
on public.signage_state for update
to authenticated
using (true)
with check (true);

-- Les écrans signalent leur présence sans compte.
drop policy if exists "screens heartbeat insert" on public.signage_screens;
create policy "screens heartbeat insert"
on public.signage_screens for insert
to anon, authenticated
with check (id between 1 and 4);

drop policy if exists "screens heartbeat update" on public.signage_screens;
create policy "screens heartbeat update"
on public.signage_screens for update
to anon, authenticated
using (id between 1 and 4)
with check (id between 1 and 4);

-- Seul l'admin connecté lit le statut des écrans.
drop policy if exists "screens authenticated read" on public.signage_screens;
create policy "screens authenticated read"
on public.signage_screens for select
to authenticated
using (true);

-- Droits de base (sans eux : HTTP 401 PostgREST 42501 sur les TV).
grant usage on schema public to anon, authenticated;
grant select on public.signage_state to anon, authenticated;
grant insert, update on public.signage_state to authenticated;
grant select, insert, update on public.signage_screens to anon, authenticated;

-- last_seen forcé à l'heure serveur à chaque heartbeat.
create or replace function public.signage_screens_touch()
returns trigger language plpgsql as $$
begin new.last_seen := now(); return new; end; $$;
drop trigger if exists signage_screens_touch on public.signage_screens;
create trigger signage_screens_touch
before insert or update on public.signage_screens
for each row execute function public.signage_screens_touch();

-- Écriture réservée au compte admin AVL InfoWall.
drop policy if exists "state authenticated update" on public.signage_state;
create policy "state admin update"
on public.signage_state for update
to authenticated
using ((auth.jwt() ->> 'email') = 'ccb2beordering@gmail.com')
with check ((auth.jwt() ->> 'email') = 'ccb2beordering@gmail.com');
