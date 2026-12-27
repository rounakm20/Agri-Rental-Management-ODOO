import { createPool } from './connection.js';
import { addDummyRecords, removeDummyRecords } from './seedDummyRecords.js';

const { hostname } = new URL(process.env.DATABASE_URL ?? 'postgres://missing');
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
  console.error('The dummy records are only for a database on this laptop');
  process.exit(1);
}

const pool = createPool(process.env.DATABASE_URL);
try {
  if (process.argv[2] === 'remove') {
    console.log(await removeDummyRecords(pool) ? 'All dummy records are removed' : 'There are no dummy records');
  } else {
    const added = await addDummyRecords(pool);
    if (added) console.table({ ...added, total: Object.values(added).reduce((sum, n) => sum + n, 0) });
    else console.log('The dummy records are already there, nothing was added');
  }
} catch (err) {
  console.error(`Nothing was changed: ${err.message || err.code}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
