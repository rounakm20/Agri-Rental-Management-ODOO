import pg from 'pg';

export function createPool(connectionString) {
  if (!connectionString) throw new Error('Database URL is missing. Copy .env.example to .env and fill it in.');
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
  // Without this, a dropped idle connection would crash the server
  pool.on('error', (err) => console.error('Database connection lost:', err.message));
  return pool;
}
