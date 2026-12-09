import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The two operations the migration runner needs from a database client. */
export interface MigrationClient {
  /** Runs one or more statements as a single simple query. */
  exec(sql: string): Promise<unknown>;
  /** Runs one statement and returns its rows. */
  rows<T>(sql: string): Promise<T[]>;
}

const NAME = /^\d{4}_[a-z0-9_]+\.sql$/;
const LOCK = 7_301_420_116; // Arbitrary, constant advisory lock key for Kole-Kapi migrations.

/** Resolved from the working directory so it also works inside a bundled server. */
export const MIGRATIONS_DIR = pathToFileURL(join(process.cwd(), 'migrations') + '/');

/**
 * Applies every pending migration in name order, each in its own transaction.
 * Safe to run on every start: applied migrations are skipped, and an advisory
 * lock makes concurrent starts wait instead of applying the same file twice.
 */
export async function migrate(client: MigrationClient, dir: URL = MIGRATIONS_DIR): Promise<string[]> {
  await client.exec(`create table if not exists schema_migrations (
    name text primary key, applied_at timestamptz not null default now())`);
  const files = (await readdir(dir)).filter(file => file.endsWith('.sql')).sort();
  for (const file of files) {
    if (!NAME.test(file)) throw new Error(`Migration file name is not valid: ${file}`);
  }
  const applied: string[] = [];
  for (const file of files) {
    const sql = await readFile(new URL(file, dir), 'utf8');
    // The name is checked against NAME above, so it is safe to place in the statement.
    const result = await client.rows<{ done: boolean }>(
      `select exists (select 1 from schema_migrations where name = '${file}') as done`);
    if (result[0]?.done) continue;
    try {
      await client.exec(`begin;
        select pg_advisory_xact_lock(${LOCK});
        do $$ begin
          if exists (select 1 from schema_migrations where name = '${file}') then
            raise exception 'kole-kapi: migration already applied' using errcode = 'KK001';
          end if;
        end $$;
        ${sql}
        ;
        insert into schema_migrations(name) values ('${file}');
        commit;`);
      applied.push(file);
    } catch (error) {
      await client.exec('rollback').catch(() => undefined);
      if ((error as { code?: string }).code === 'KK001') continue;
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
    }
  }
  return applied;
}
