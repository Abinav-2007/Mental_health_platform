-- Generated once on first start when SESSION_SECRET is not supplied, so sessions survive restarts.
create table app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);
