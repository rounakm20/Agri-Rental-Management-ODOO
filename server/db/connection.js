import pg from 'pg';

pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
// Keep dates as 'YYYY-MM-DD'. A JavaScript Date could shift them by a day.
pg.types.setTypeParser(pg.types.builtins.DATE, (text) => text);

export function createPool(connectionString) {
  if (!connectionString) throw new Error('Database URL is missing. Copy .env.example to .env and fill it in.');
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 15_000, keepAlive: true });
  // Without this, a dropped idle connection would crash the server
  pool.on('error', (err) => console.error('Database connection lost:', err.message));
  return pool;
}
