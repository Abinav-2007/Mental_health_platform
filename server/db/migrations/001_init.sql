-- v1.0 schema. Every derived record links to its source (design principle 6).

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  role text not null check (role in ('user', 'professional', 'admin')),
  display_name text not null,
  local_key text not null,               -- AES key for this user's on-device data at rest
  goals text[] not null default '{}',
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  last_active_at timestamptz
);

-- express-session store (connect-pg-simple layout)
create table session (
  sid varchar not null primary key,
  sess json not null,
  expire timestamptz not null
);
create index session_expire_idx on session (expire);

-- Append-only consent ledger (N02). Current state = latest row per purpose.
create table consent_events (
  id bigserial primary key,
  user_id uuid not null references users on delete cascade,
  purpose text not null check (purpose in ('P1_journal_ai', 'P2_personalisation', 'P3_chat_ai', 'P4_sharing', 'AI_DISCLOSURE')),
  granted boolean not null,
  created_at timestamptz not null default now()
);
create index consent_user_idx on consent_events (user_id, purpose, id desc);

create function consent_ledger_append_only() returns trigger language plpgsql as $$
begin
  -- Deletion is allowed only as part of whole-account deletion (N04).
  if tg_op = 'DELETE' and coalesce(current_setting('app.account_deletion', true), '') = 'on' then
    return old;
  end if;
  raise exception 'consent_events is append-only';
end $$;
create trigger consent_events_append_only before update or delete on consent_events
  for each row execute function consent_ledger_append_only();

create sequence sync_seq;

-- User-owned offline-capable records: journal, check-ins, habits, activity logs, thought records.
create table records (
  id uuid primary key,
  user_id uuid not null references users on delete cascade,
  kind text not null check (kind in ('journal', 'checkin', 'habit', 'habit_tick', 'activity_log', 'thought_record')),
  rev int not null,
  data jsonb not null,
  consent_version int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null default nextval('sync_seq')
);
create index records_user_kind_idx on records (user_id, kind);
create index records_user_seq_idx on records (user_id, seq);

-- Idempotency: a change_id is applied at most once (W10).
create table applied_changes (
  change_id uuid not null,
  user_id uuid not null references users on delete cascade,
  record_id uuid not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, change_id)
);

-- Both versions are kept when two devices diverge (F10).
create table conflicts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  record_id uuid not null,
  kind text not null,
  data jsonb not null,
  reason text not null check (reason in ('edited_elsewhere', 'deleted_elsewhere')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  seq bigint not null default nextval('sync_seq')
);
create index conflicts_user_idx on conflicts (user_id) where resolved_at is null;

create table tombstones (
  record_id uuid primary key,
  user_id uuid not null references users on delete cascade,
  kind text not null,
  deleted_at timestamptz not null default now(),
  seq bigint not null default nextval('sync_seq')
);

-- Journal reflections (F09): derived from exactly one entry.
create table reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  record_id uuid not null references records on delete cascade,
  summary text not null,
  possible_emotion text,
  emotion_status text not null default 'possible' check (emotion_status in ('possible', 'confirmed', 'corrected', 'dismissed')),
  corrected_emotion text,
  suggestions text[] not null default '{}',
  mode text not null,
  consent_version int not null,
  created_at timestamptz not null default now()
);

-- About me (N03). origin 'inferred' items die with their last source.
create table profile_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  label text not null,
  topic text,
  status text not null check (status in ('possible', 'confirmed')),
  origin text not null check (origin in ('inferred', 'user')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table profile_item_sources (
  profile_item_id uuid not null references profile_items on delete cascade,
  record_id uuid not null references records on delete cascade,
  primary key (profile_item_id, record_id)
);
-- A topic the user removed or corrected is never re-inferred (corrections outrank inferences).
create table profile_suppressions (
  user_id uuid not null references users on delete cascade,
  topic text not null,
  primary key (user_id, topic)
);

-- Admin-curated libraries: quote, exercise, question, sound.
create table content_items (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('quote', 'exercise', 'question', 'sound')),
  body jsonb not null,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create table question_suppressions (
  user_id uuid not null references users on delete cascade,
  question_id uuid not null references content_items on delete cascade,
  primary key (user_id, question_id)
);

create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  role text not null check (role in ('user', 'assistant', 'help')),
  text text not null,
  mode text not null,
  created_at timestamptz not null default now()
);
create index chat_user_idx on chat_messages (user_id, created_at);

-- Content-free gateway log: purpose, mode, latency, outcome. Never content.
create table ai_calls (
  id bigserial primary key,
  user_id uuid references users on delete cascade,
  purpose text not null,
  mode text not null,
  latency_ms int not null,
  outcome text not null,
  created_at timestamptz not null default now()
);

create table professional_profiles (
  user_id uuid primary key references users on delete cascade,
  role_type text not null check (role_type in ('psychiatrist', 'clinical_psychologist', 'counsellor')),
  registry text not null,
  registration_no text not null,
  bio text not null default '',
  languages text not null default 'English',
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected')),
  evidence_note text,
  decision_note text,
  decided_by uuid references users on delete set null,
  decided_at timestamptz
);

create table slots (
  id uuid primary key default gen_random_uuid(),
  pro_id uuid not null references users on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  status text not null default 'open' check (status in ('open', 'held', 'booked')),
  created_at timestamptz not null default now()
);
create index slots_pro_idx on slots (pro_id, starts_at);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  pro_id uuid not null references users on delete cascade,
  slot_id uuid not null references slots on delete cascade,
  series_id uuid not null,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'declined', 'cancelled_by_user', 'cancelled_by_pro', 'no_show', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table remarks (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings on delete cascade,
  author_id uuid not null references users on delete cascade,
  visibility text not null check (visibility in ('user_private', 'pro_shared', 'pro_private')),
  body text not null,
  created_at timestamptz not null default now()
);

-- Share packs (F07): frozen snapshot, expiry, revocable, access-logged.
create table share_packs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  pro_id uuid not null references users on delete cascade,
  booking_id uuid references bookings on delete set null,
  sections text[] not null,
  date_from date not null,
  date_to date not null,
  snapshot jsonb not null,
  source_record_ids uuid[] not null default '{}',
  reshared_from uuid references share_packs on delete set null,
  consent_version int not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create table share_pack_views (
  id bigserial primary key,
  pack_id uuid not null references share_packs on delete cascade,
  viewer_id uuid not null references users on delete cascade,
  viewed_at timestamptz not null default now()
);

create table events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null check (category in ('cultural', 'religious', 'anti_narcotics', 'mental_health', 'community', 'wellness')),
  city text not null,
  venue text not null,
  lat double precision not null,
  lng double precision not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  source_url text not null,
  last_verified date not null,
  expires_at timestamptz not null,
  sensitive boolean not null default false,
  created_at timestamptz not null default now()
);

create table data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  type text not null check (type in ('access', 'correction', 'deletion', 'grievance')),
  note text not null default '',
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- No foreign keys: the log outlives deleted accounts and stores no content.
create table audit_log (
  id bigserial primary key,
  actor_id uuid,
  actor_role text,
  action text not null,
  target_type text,
  target_id text,
  created_at timestamptz not null default now()
);
