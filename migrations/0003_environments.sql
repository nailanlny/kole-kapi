-- Stage 3 (MVP-16 to MVP-18): Postman environments, stored as full versions with secret values removed.

create table environments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);
create unique index environments_project_name_idx on environments(project_id, lower(name));

create table environment_revisions (
  environment_id uuid not null references environments(id) on delete cascade,
  revision integer not null check (revision > 0),
  document text not null check (octet_length(document) <= 524288),
  change_note text not null default '' check (length(change_note) <= 2000),
  published_at timestamptz not null default now(),
  published_by uuid not null references members(id) on delete restrict,
  publisher_name text not null,
  cleared_secrets jsonb not null default '[]'::jsonb check (jsonb_typeof(cleared_secrets) = 'array'),
  primary key (environment_id, revision),
  check (coalesce(jsonb_typeof(document::jsonb) = 'object'
    and jsonb_typeof(document::jsonb -> 'values') = 'array', false))
);
create index environment_revisions_publisher_idx on environment_revisions(published_by);

create trigger environment_revisions_immutable
  before update on environment_revisions
  for each row execute function reject_revision_update();

create table pending_environment_uploads (
  id uuid primary key default gen_random_uuid(),
  environment_id uuid not null references environments(id) on delete cascade,
  document text not null check (octet_length(document) <= 524288),
  change_note text not null default '' check (length(change_note) <= 2000),
  cleared_secrets jsonb not null default '[]'::jsonb check (jsonb_typeof(cleared_secrets) = 'array'),
  created_by uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > created_at)
);
create index pending_environment_uploads_environment_idx on pending_environment_uploads(environment_id);
create index pending_environment_uploads_expires_idx on pending_environment_uploads(expires_at);
