-- Kole-Kapi initial schema for plain PostgreSQL (14 or newer).
-- Access rules are enforced by the application in src/domain/access.ts on every request.

create table members (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(trim(display_name)) between 1 and 120),
  email text not null unique check (length(email) between 3 and 254 and email = lower(email)),
  -- Null for members who only sign in through single sign-on.
  password_hash text,
  role text not null check (role in ('Admin', 'Editor', 'Viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Only a hash of each session token is stored, never the token itself.
create table sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  member_id uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > created_at)
);
create index sessions_member_idx on sessions(member_id);
create index sessions_expires_idx on sessions(expires_at);

-- Used to limit repeated sign-in attempts.
create table login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  attempted_at timestamptz not null default now(),
  succeeded boolean not null
);
create index login_attempts_email_idx on login_attempts(email, attempted_at);

create table projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  created_by uuid not null references members(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table project_members (
  project_id uuid not null references projects(id) on delete cascade,
  member_id uuid not null references members(id) on delete restrict,
  primary key (project_id, member_id)
);
create index project_members_member_idx on project_members(member_id);

create table collections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);
create unique index collections_project_name_idx on collections(project_id, lower(name));

create table collection_revisions (
  collection_id uuid not null references collections(id) on delete cascade,
  revision integer not null check (revision > 0),
  document text not null check (octet_length(document) <= 2097152),
  change_note text not null default '' check (length(change_note) <= 2000),
  published_at timestamptz not null default now(),
  published_by uuid not null references members(id) on delete restrict,
  -- Kept as written at publish time, so history reads the same after renames.
  publisher_name text not null,
  -- Where secret values were removed on upload (MVP-21). Never holds the values themselves.
  cleared_secrets jsonb not null default '[]'::jsonb check (jsonb_typeof(cleared_secrets) = 'array'),
  primary key (collection_id, revision),
  -- coalesce: a missing key gives null, and CHECK would let a null result through.
  check (coalesce(jsonb_typeof(document::jsonb) = 'object'
    and jsonb_typeof(document::jsonb -> 'info') = 'object'
    and jsonb_typeof(document::jsonb -> 'item') = 'array', false))
);
create index collection_revisions_publisher_idx on collection_revisions(published_by);

-- A published revision never changes.
create function reject_revision_update() returns trigger language plpgsql as $$
begin
  raise exception 'Published revisions cannot be changed.' using errcode = '55000';
end;
$$;
create trigger collection_revisions_immutable
  before update on collection_revisions
  for each row execute function reject_revision_update();

-- Activity log (MVP-22). Not linked by foreign key, so entries outlive what they describe.
create table activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null check (action in (
    'sign_in', 'member_added', 'member_deactivated', 'member_activated',
    'project_created', 'access_granted', 'access_revoked',
    'collection_published', 'collection_downloaded',
    'environment_published', 'environment_downloaded')),
  project_id uuid,
  target_id uuid,
  details jsonb not null default '{}'::jsonb
);
create index activity_log_at_idx on activity_log(at desc);
create index activity_log_project_idx on activity_log(project_id, at desc);
