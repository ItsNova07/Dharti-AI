create table if not exists public.member3_jobs (
  id uuid primary key,
  day date not null,
  machine text not null,
  job text not null,
  minutes integer not null check (minutes between 1 and 1440),
  collected_paise bigint not null check (collected_paise >= 0),
  diesel_ml integer not null check (diesel_ml >= 0),
  unique(day, job)
);
alter table public.member3_jobs enable row level security;
revoke all on public.member3_jobs from public, anon, authenticated;
grant select, insert on public.member3_jobs to service_role;
