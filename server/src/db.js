import pg from 'pg';
import { readFile } from 'node:fs/promises';
export function connect(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('Set DATABASE_URL in server/.env first.');
  return new pg.Pool({ connectionString: url });
}
export async function migrate(db) {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}