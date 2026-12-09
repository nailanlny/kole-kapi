-- MVP-09: an update is uploaded here first and does not replace the latest revision until it is published.
-- Secret values are already cleared before a row is written.

create table pending_uploads (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references collections(id) on delete cascade,
  document text not null check (octet_length(document) <= 2097152),
  change_note text not null default '' check (length(change_note) <= 2000),
  cleared_secrets jsonb not null default '[]'::jsonb check (jsonb_typeof(cleared_secrets) = 'array'),
  created_by uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > created_at)
);
create index pending_uploads_collection_idx on pending_uploads(collection_id);
create index pending_uploads_expires_idx on pending_uploads(expires_at);
