create table if not exists public.transfer_targets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  career_id uuid not null references public.careers(id) on delete cascade,
  name text not null,
  nationality text,
  position text,
  club_name text,
  age integer,
  salary numeric,
  market_value numeric,
  asking_price numeric,
  fatigue integer,
  condition_percent numeric,
  happiness integer,
  international_caps integer,
  international_goals integer,
  best_rating text,
  best_potential_rating text,
  status text not null default 'A observar',
  notes text,
  source_format text not null default 'genie-scout-csv',
  source_file text,
  source_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transfer_targets_owner_career_idx
  on public.transfer_targets(owner_id, career_id);
create index if not exists transfer_targets_name_idx
  on public.transfer_targets(career_id, lower(name));

alter table public.transfer_targets enable row level security;

drop policy if exists transfer_targets_owner_all on public.transfer_targets;
create policy transfer_targets_owner_all on public.transfer_targets
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.careers c
      where c.id = transfer_targets.career_id
        and c.owner_id = (select auth.uid())
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.careers c
      where c.id = transfer_targets.career_id
        and c.owner_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.transfer_targets to authenticated;
