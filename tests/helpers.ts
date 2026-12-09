import { PGlite, type Transaction } from '@electric-sql/pglite';
import { migrate } from '../src/db/migrate.ts';
import type { Db } from '../src/server/db.ts';
import { hashPassword } from '../src/server/passwords.ts';
import type { Role } from '../src/domain/access.ts';

function wrap(client: PGlite | Transaction, inTransaction: boolean): Db {
  return {
    async query<T>(text: string, params: readonly unknown[] = []) {
      return (await client.query<T>(text, params as unknown[])).rows;
    },
    async transaction<R>(fn: (tx: Db) => Promise<R>) {
      if (inTransaction) return fn(this);
      return (client as PGlite).transaction(tx => fn(wrap(tx, true)));
    },
  };
}

/** A fresh, migrated in-memory PostgreSQL for one test. */
export async function withDb(run: (db: Db) => Promise<void>) {
  const pglite = new PGlite();
  try {
    await migrate({ exec: sql => pglite.exec(sql), rows: async <T>(sql: string) => (await pglite.query<T>(sql)).rows });
    await run(wrap(pglite, false));
  } finally {
    await pglite.close();
  }
}

export const PASSWORD = 'correct-horse-battery';

export async function addMember(db: Db, name: string, role: Role, options: { password?: boolean; active?: boolean } = {}) {
  const hash = options.password === false ? null : await hashPassword(PASSWORD);
  const [row] = await db.query<{ id: string }>(
    'insert into members(display_name, email, role, password_hash, active) values ($1, $2, $3, $4, $5) returning id',
    [name, `${name.toLowerCase()}@example.test`, role, hash, options.active ?? true]);
  return row.id;
}
