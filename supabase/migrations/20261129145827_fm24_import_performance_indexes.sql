-- Otimiza as pesquisas repetidas durante a importação completa do save FM24.
-- O limite é aumentado apenas para esta RPC, sem alterar o timeout global do projeto.

create index if not exists idx_player_attribute_snapshots_fm24_import_lookup
  on public.player_attribute_snapshots
  (career_id, player_id, season_id, source, (coalesce(attributes->>'gameDate','')));

create index if not exists idx_players_owner_fm24_id
  on public.players (owner_id, ((external_ids->'fm24'->>'id')))
  where external_ids->'fm24'->>'id' is not null;

create index if not exists idx_clubs_owner_fm24_id
  on public.clubs (owner_id, (metadata->>'fm24ClubId'))
  where metadata->>'fm24ClubId' is not null;

create index if not exists idx_competitions_career_fm24_uid
  on public.competitions (career_id, (metadata->>'fm24CompetitionUid'))
  where metadata->>'fm24CompetitionUid' is not null;

create index if not exists idx_matches_fm24_import_lookup
  on public.matches (career_id, owner_id, source, notes)
  where source='Save FM24';

alter function public.apply_fm24_full_save_import(uuid,jsonb,jsonb,jsonb,jsonb)
  set statement_timeout = '90s';
