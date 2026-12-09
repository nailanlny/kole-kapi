import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate, type MigrationClient } from '../src/db/migrate.ts';

const client = (db: PGlite): MigrationClient => ({
  exec: sql => db.exec(sql),
  rows: async <T>(sql: string) => (await db.query<T>(sql)).rows,
});

const collection = JSON.stringify({
  info: { name: 'Payments', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  item: [],
});

async function withDatabase(run: (db: PGlite) => Promise<void>) {
  const db = new PGlite();
  try {
    await migrate(client(db));
    await run(db);
  } finally {
    await db.close();
  }
}

async function seed(db: PGlite) {
  const member = (await db.query<{ id: string }>(
    "insert into members(display_name, email, role) values ('Ana', 'ana@example.test', 'Editor') returning id")).rows[0].id;
  const project = (await db.query<{ id: string }>(
    "insert into projects(name, created_by) values ('Payments', $1) returning id", [member])).rows[0].id;
  const collectionId = (await db.query<{ id: string }>(
    "insert into collections(project_id, name) values ($1, 'Payments API') returning id", [project])).rows[0].id;
  return { member, project, collectionId };
}

test('migrations apply once and are skipped on the next start', async () => {
  const db = new PGlite();
  try {
    assert.deepEqual(await migrate(client(db)), ['0001_initial.sql', '0002_pending_uploads.sql', '0003_environments.sql']);
    assert.deepEqual(await migrate(client(db)), []);
    const tables = (await db.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by 1")).rows.map(row => row.table_name);
    assert.deepEqual(tables, ['activity_log', 'collection_revisions', 'collections', 'environment_revisions', 'environments', 'login_attempts',
      'members', 'pending_environment_uploads', 'pending_uploads', 'project_members', 'projects', 'schema_migrations', 'sessions']);
  } finally {
    await db.close();
  }
});

test('members need a known role and a lowercase, unique email', () => withDatabase(async db => {
  await assert.rejects(db.query("insert into members(display_name, email, role) values ('A', 'a@example.test', 'Owner')"));
  await assert.rejects(db.query("insert into members(display_name, email, role) values ('A', 'A@example.test', 'Viewer')"));
  await db.query("insert into members(display_name, email, role) values ('A', 'a@example.test', 'Viewer')");
  await assert.rejects(db.query("insert into members(display_name, email, role) values ('B', 'a@example.test', 'Viewer')"));
}));

test('revisions must hold a Postman-shaped document and can never be changed', () => withDatabase(async db => {
  const { member, collectionId } = await seed(db);
  const insert = 'insert into collection_revisions(collection_id, revision, document, published_by, publisher_name) values ($1, $2, $3, $4, $5)';
  await assert.rejects(db.query(insert, [collectionId, 1, '{"values": []}', member, 'Ana']));
  await assert.rejects(db.query(insert, [collectionId, 1, 'not json', member, 'Ana']));
  await db.query(insert, [collectionId, 1, collection, member, 'Ana']);
  await assert.rejects(db.query(insert, [collectionId, 1, collection, member, 'Ana']), /duplicate key/);
  await assert.rejects(db.query("update collection_revisions set change_note = 'edited'"), /cannot be changed/);
}));

test('deactivated or departed uploaders keep their published work', () => withDatabase(async db => {
  const { member, collectionId } = await seed(db);
  await db.query(
    'insert into collection_revisions(collection_id, revision, document, published_by, publisher_name) values ($1, 1, $2, $3, $4)',
    [collectionId, collection, member, 'Ana']);
  await db.query('update members set active = false where id = $1', [member]);
  assert.equal((await db.query('select * from collection_revisions')).rows.length, 1);
  await assert.rejects(db.query('delete from members where id = $1', [member]), /foreign key/);
}));

test('collection names are unique per project, ignoring case', () => withDatabase(async db => {
  const { project } = await seed(db);
  await assert.rejects(db.query("insert into collections(project_id, name) values ($1, 'PAYMENTS api')", [project]));
}));

test('sessions store a 32-byte token hash and must expire after they start', () => withDatabase(async db => {
  const { member } = await seed(db);
  const hash = Buffer.alloc(32, 1);
  await assert.rejects(db.query("insert into sessions(token_hash, member_id, expires_at) values ($1, $2, now() + interval '1 day')", [Buffer.alloc(8), member]));
  await assert.rejects(db.query("insert into sessions(token_hash, member_id, expires_at) values ($1, $2, now() - interval '1 day')", [hash, member]));
  await db.query("insert into sessions(token_hash, member_id, expires_at) values ($1, $2, now() + interval '1 day')", [hash, member]);
}));

test('the activity log accepts only known actions', () => withDatabase(async db => {
  await db.query("insert into activity_log(action) values ('collection_downloaded')");
  await assert.rejects(db.query("insert into activity_log(action) values ('anything')"));
}));

test('a failing migration leaves nothing behind', async () => {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const dir = await mkdtemp(join(tmpdir(), 'kole-kapi-migrations-'));
  const db = new PGlite();
  try {
    await writeFile(join(dir, '0001_ok.sql'), 'create table first_table (id int);');
    await writeFile(join(dir, '0002_broken.sql'), 'create table second_table (id int); select missing_function();');
    const url = pathToFileURL(dir + '/');
    await assert.rejects(migrate(client(db), url), /0002_broken\.sql failed/);
    const tables = (await db.query<{ name: string }>(
      "select table_name as name from information_schema.tables where table_schema = 'public' order by 1")).rows.map(row => row.name);
    assert.deepEqual(tables, ['first_table', 'schema_migrations']);
    assert.deepEqual((await db.query<{ name: string }>('select name from schema_migrations')).rows.map(row => row.name), ['0001_ok.sql']);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
