begin;

create table public.dbo_posicoes_manuais (
  trip_id text primary key,
  plate text not null,
  location text not null check (char_length(btrim(location)) between 1 and 160),
  observed_at timestamptz not null,
  speed integer check (speed between 0 and 250),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid()
);

alter table public.dbo_posicoes_manuais enable row level security;
revoke all on public.dbo_posicoes_manuais from public, anon, authenticated;
grant select on public.dbo_posicoes_manuais to authenticated;
grant insert (trip_id, plate, location, observed_at, speed) on public.dbo_posicoes_manuais to authenticated;
grant update (trip_id, plate, location, observed_at, speed) on public.dbo_posicoes_manuais to authenticated;

create policy "Equipe Displan consulta posicoes"
on public.dbo_posicoes_manuais for select to authenticated
using (auth.jwt() -> 'app_metadata' ->> 'displan_positions' = 'true');

create policy "Equipe Displan registra posicoes"
on public.dbo_posicoes_manuais for insert to authenticated
with check (auth.jwt() -> 'app_metadata' ->> 'displan_positions' = 'true');

create policy "Equipe Displan atualiza posicoes"
on public.dbo_posicoes_manuais for update to authenticated
using (auth.jwt() -> 'app_metadata' ->> 'displan_positions' = 'true')
with check (auth.jwt() -> 'app_metadata' ->> 'displan_positions' = 'true');

create function public.displan_validate_manual_position()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.observed_at > now() then
    raise exception 'Data da posicao no futuro';
  end if;

  if tg_op = 'UPDATE' and new.trip_id <> old.trip_id then
    raise exception 'O identificador da viagem nao pode mudar';
  end if;

  if tg_op = 'UPDATE' and new.observed_at < old.observed_at then
    raise exception 'Ja existe uma posicao mais recente';
  end if;

  if not exists (
    select 1
    from public.dbo_viagens v
    join public.dbo_veiculos f
      on regexp_replace(upper(f.plate), '[^A-Z0-9]', '', 'g') = new.plate
    where v.id = new.trip_id
      and lower(v.status) <> 'finalizada'
      and regexp_replace(upper(v.plate), '[^A-Z0-9]', '', 'g') = new.plate
  ) then
    raise exception 'Viagem ativa da frota nao encontrada no banco';
  end if;

  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger displan_validate_manual_position
before insert or update on public.dbo_posicoes_manuais
for each row execute function public.displan_validate_manual_position();

commit;
