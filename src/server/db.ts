/**
 * The small database surface the server code needs. Implemented for postgres.js and PGlite.
 * Pass JSON as JSON.stringify(...) and cast it in SQL with $n::text::jsonb: postgres.js would
 * otherwise encode the string a second time for a jsonb column.
 */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<T[]>;
  /** Runs fn in one transaction. Inside a transaction, it runs fn in that same transaction. */
  transaction<R>(fn: (tx: Db) => Promise<R>): Promise<R>;
}

/** Thrown with a message that is safe and useful to show to the person who made the request. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505';
}
