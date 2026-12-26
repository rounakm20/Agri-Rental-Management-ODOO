import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createPool } from './connection.js';

const NO_DATABASE = '3D000'; // PostgreSQL's code when the database is not there

async function createDatabase(connectionString) {
  const name = decodeURIComponent(new URL(connectionString).pathname.slice(1));
  const adminUrl = new URL(connectionString);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.href });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
  } finally {
    await admin.end();
  }
}

// Creates the database if it is missing, then the tables. Safe to run again.
export async function setupDatabase(connectionString) {
  const pool = createPool(connectionString);
  try {
    await pool.query('SELECT 1').catch(async (err) => {
      if (err.code !== NO_DATABASE) throw err;
      await createDatabase(connectionString);
    });
    // All in one transaction. The lock makes a second setup at the same time wait.
    const tables = await readFile(new URL('./tables.sql', import.meta.url), 'utf8');
    await pool.query(`SELECT pg_advisory_xact_lock(7243); ${tables}`);
  } finally {
    await pool.end();
  }
}
