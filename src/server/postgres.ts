import postgres from 'postgres';
import type { Db } from './db.ts';
import { migrate } from '../db/migrate.ts';

type Client = postgres.Sql | postgres.TransactionSql;

function wrap(sql: Client, inTransaction: boolean): Db {
  return {
    async query<T>(text: string, params: readonly unknown[] = []) {
      return (await sql.unsafe(text, params as postgres.ParameterOrJSON<never>[])) as unknown as T[];
    },
    async transaction<R>(fn: (tx: Db) => Promise<R>) {
      if (inTransaction) return fn(this);
      return (await (sql as postgres.Sql).begin(tx => fn(wrap(tx, true)))) as R;
    },
  };
}

/** Connects to PostgreSQL and applies pending migrations before returning. */
export async function openDatabase(url: string): Promise<{ db: Db; close: () => Promise<void> }> {
  const max = Number(process.env.DATABASE_POOL_MAX) || 10;
  const sql = postgres(url, { max, onnotice: () => undefined });
  // Migrations use one reserved connection, so a failed migration is rolled back on that same connection.
  const connection = await sql.reserve();
  try {
    await migrate({
      exec: text => connection.unsafe(text),
      rows: async <T>(text: string) => (await connection.unsafe(text)) as unknown as T[],
    });
  } finally {
    connection.release();
  }
  return { db: wrap(sql, false), close: () => sql.end() };
}
