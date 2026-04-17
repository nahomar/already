/**
 * Database migration runner.
 *
 * Reads .sql files from src/db/migrations/ in filename order,
 * tracks applied migrations in a `_already_migrations` table,
 * runs each new one in a transaction.
 *
 * Usage:
 *   npm run migrate                 # apply any new migrations
 *   npm run migrate -- --dry-run    # show what would be applied
 *   npm run migrate -- --reset      # DANGEROUS: drop all tables first
 */

import { Client } from 'pg';
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import dotenv from 'dotenv';

dotenv.config({ override: true });

const MIGRATIONS_DIR = join(__dirname, '..', 'src', 'db', 'migrations');
const TRACKING_TABLE = '_already_migrations';

interface MigrationFile {
  filename: string;
  path: string;
  sql: string;
}

async function loadMigrations(): Promise<MigrationFile[]> {
  const files = await readdir(MIGRATIONS_DIR);
  const sqlFiles = files.filter(f => f.endsWith('.sql')).sort();

  const migrations: MigrationFile[] = [];
  for (const f of sqlFiles) {
    const path = join(MIGRATIONS_DIR, f);
    const sql = await readFile(path, 'utf-8');
    migrations.push({ filename: f, path, sql });
  }
  return migrations;
}

async function ensureTrackingTable(client: Client): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${TRACKING_TABLE} (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ DEFAULT now(),
      checksum TEXT
    )
  `);
}

async function getApplied(client: Client): Promise<Set<string>> {
  const res = await client.query<{ filename: string }>(`SELECT filename FROM ${TRACKING_TABLE}`);
  return new Set(res.rows.map(r => r.filename));
}

async function applyMigration(client: Client, m: MigrationFile): Promise<void> {
  console.log(`  ▶ Applying ${m.filename}...`);
  await client.query('BEGIN');
  try {
    await client.query(m.sql);
    await client.query(`INSERT INTO ${TRACKING_TABLE} (filename) VALUES ($1)`, [m.filename]);
    await client.query('COMMIT');
    console.log(`  ✓ ${m.filename}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

async function reset(client: Client): Promise<void> {
  console.log('  ⚠ RESET: dropping public schema...');
  await client.query('DROP SCHEMA IF EXISTS public CASCADE');
  await client.query('CREATE SCHEMA public');
  console.log('  ✓ Schema reset');
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const doReset = process.argv.includes('--reset');

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL not set in environment');
    process.exit(1);
  }

  const maskedUrl = dbUrl.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:***@');
  console.log(`[migrate] Connecting to ${maskedUrl}`);

  const client = new Client({
    connectionString: dbUrl,
    ssl: dbUrl.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  try {
    if (doReset) {
      if (!dryRun) {
        await reset(client);
      } else {
        console.log('[migrate] --reset (dry run): would drop public schema');
      }
    }

    await ensureTrackingTable(client);
    const applied = await getApplied(client);
    const all = await loadMigrations();
    const pending = all.filter(m => !applied.has(m.filename));

    console.log(`[migrate] ${all.length} total migrations, ${applied.size} already applied, ${pending.length} pending`);

    if (pending.length === 0) {
      console.log('[migrate] Nothing to do.');
      return;
    }

    for (const m of pending) {
      if (dryRun) {
        console.log(`  ○ Would apply ${m.filename} (${Math.round(m.sql.length / 1024)} KB)`);
      } else {
        await applyMigration(client, m);
      }
    }

    if (!dryRun) {
      console.log(`[migrate] Applied ${pending.length} migration(s).`);
    }
  } catch (err) {
    console.error('[migrate] Failed:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
