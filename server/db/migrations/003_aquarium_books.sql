-- Aquarium (coins are earned from synced records and book progress, spent here) and the book tracker.
create table aquarium (
  user_id uuid primary key references users on delete cascade,
  state jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table coin_spends (
  id bigserial primary key,
  user_id uuid not null references users on delete cascade,
  item text not null,
  amount int not null check (amount > 0),
  created_at timestamptz not null default now()
);
create index coin_spends_user_idx on coin_spends (user_id);

-- book_id refers to the catalogue in shared/rewards.ts. pages_read only goes up, so coins earned stay earned.
create table book_progress (
  user_id uuid not null references users on delete cascade,
  book_id text not null,
  status text not null check (status in ('own', 'ebook')),
  pages_read int not null default 0 check (pages_read >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);
