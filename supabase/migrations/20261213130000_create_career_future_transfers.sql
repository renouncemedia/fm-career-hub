create table if not exists public.career_future_transfers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  career_id uuid not null references public.careers(id) on delete cascade,
  player_id uuid references public.players(id) on delete set null,
  external_player_id bigint not null,
  player_name text not null,
  from_club text,
  from_club_id integer,
  to_club text not null,
  to_club_id integer not null,
  transfer_date date not null,
  offered_on date not null,
  response_date date,
  transfer_type text not null default 'transfer' check (transfer_type in ('transfer', 'loan')),
  fee numeric not null default 0,
  loan_wage numeric,
  status text not null default 'Acordada' check (status in ('Acordada', 'Concretizada')),
  completed_on date,
  source_file text,
  source_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_future_transfers_identity_unique
    unique (career_id, external_player_id, to_club_id, transfer_date, transfer_type, offered_on, fee)
);

create index if not exists career_future_transfers_owner_career_idx
  on public.career_future_transfers(owner_id, career_id);
create index if not exists career_future_transfers_date_idx
  on public.career_future_transfers(career_id, transfer_date);

alter table public.career_future_transfers enable row level security;

drop policy if exists career_future_transfers_owner_all on public.career_future_transfers;
create policy career_future_transfers_owner_all on public.career_future_transfers
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.careers c
      where c.id = career_future_transfers.career_id
        and c.owner_id = (select auth.uid())
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.careers c
      where c.id = career_future_transfers.career_id
        and c.owner_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.career_future_transfers to authenticated;
