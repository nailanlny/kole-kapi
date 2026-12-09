import 'server-only';
import { openDatabase } from '@/server/postgres';
import type { Db } from '@/server/db';

const cache = globalThis as unknown as { koleKapiDb?: Promise<Db> };

/** One connection pool per server process. Migrations run once, on first use. */
export function database(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  cache.koleKapiDb ??= openDatabase(url).then(({ db }) => db).catch(error => {
    cache.koleKapiDb = undefined;
    throw error;
  });
  return cache.koleKapiDb;
}
