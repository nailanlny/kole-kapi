/**
 * Creates the first Admin, or any Admin, from the server's command line.
 *
 *   npm run create-admin -- --email you@company.example --name "Your Name"
 *   docker compose exec app node scripts/create-admin.ts --email you@company.example --name "Your Name"
 *
 * Prints a random initial password once. Nothing is written to a file.
 */
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { openDatabase } from '../src/server/postgres.ts';
import { hashPassword } from '../src/server/passwords.ts';
import { memberInput } from '../src/domain/inputs.ts';

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } });
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set.');

const password = randomBytes(18).toString('base64url');
const input = memberInput({ name: values.name, email: values.email, role: 'Admin', password });
const { db, close } = await openDatabase(url);
try {
  const existing = await db.query('select 1 from members where email = $1', [input.email]);
  if (existing.length) throw new Error(`A member with the email ${input.email} already exists.`);
  await db.query(
    "insert into members(display_name, email, role, password_hash) values ($1, $2, 'Admin', $3)",
    [input.name, input.email, await hashPassword(password)]);
  console.log(`Admin created: ${input.email}`);
  console.log(`Initial password (shown once): ${password}`);
} finally {
  await close();
}
