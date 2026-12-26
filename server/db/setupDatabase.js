import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createPool } from './connection.js';

// Creates the database if it is missing, then the tables. Safe to run again.
export async function setupDatabase(connectionString) {
  const pool = createPool(connectionString);
  try {
    const name = decodeURIComponent(new URL(connectionString).pathname.slice(1));
    const adminUrl = new URL(connectionString);
    adminUrl.pathname = '/postgres';
    const admin = new pg.Client({ connectionString: adminUrl.href });
    await admin.connect();
    try {
      const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
      if (found.rowCount === 0) await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
    } finally {
      await admin.end();
    }
    await pool.query(await readFile(new URL('./tables.sql', import.meta.url), 'utf8'));
  } finally {
    await pool.end();
  }
}
