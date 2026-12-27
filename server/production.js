// Starts everything on a host: tables, first data, first owner, then the server.
// Safe on every deploy. The settings come from the host. See DEPLOY.md.
import { existsSync } from 'node:fs';
import { createPool } from './db/connection.js';
import { addFirstOwner, checkNoDemoLogins } from './db/firstOwner.js';
import { setupDatabase } from './db/setupDatabase.js';
import { addDummyRecords, removeDummyRecords } from './db/seedDummyRecords.js';
import { addDummyTeamOnce } from './db/seedDummyTeam.js';
import { addStartData } from './db/startData.js';
import { isRealMode } from './services/messages.js';

process.env.NODE_ENV = 'production';
const { DATABASE_URL, SESSION_SECRET, OWNER_NAME, OWNER_PHONE, OWNER_PIN } = process.env;

try {
  if (!DATABASE_URL) throw new Error('DATABASE_URL is missing');
  if (!(SESSION_SECRET?.length >= 32)) throw new Error('SESSION_SECRET must be a random text of 32 characters or more');
  if (!existsSync(new URL('../client/dist/index.html', import.meta.url))) {
    throw new Error('The website is not built yet. Run "npm run build" in the main folder first.');
  }

  await setupDatabase(DATABASE_URL);
  const pool = createPool(DATABASE_URL);
  await checkNoDemoLogins(pool);
  if (await addStartData(pool)) console.log('Added prices, land units, machines, tools and spare parts');
  if (await addFirstOwner(pool, { name: OWNER_NAME, phone: OWNER_PHONE, pin: OWNER_PIN })) {
    console.log('Added the first owner. You can delete OWNER_PIN from the settings now.');
  }
  if (process.env.DUMMY_TEAM === 'true' && await addDummyTeamOnce(pool)) {
    console.log('Added the dummy team. Their PIN is public, so switch them off in Settings after the demo.');
  }
  // Only for a demo, so a problem here never stops the server
  try {
    if (process.env.DUMMY_RECORDS === 'add') {
      if (isRealMode()) console.log('The dummy records are only added with MESSAGE_MODE=fake');
      else if (await addDummyRecords(pool)) console.log('Added 300 dummy records');
    }
    if (process.env.DUMMY_RECORDS === 'remove' && await removeDummyRecords(pool)) console.log('Removed the dummy records');
  } catch (err) {
    console.error(`The dummy records were not changed: ${err.message || err.code}`);
  }
  await pool.query('DELETE FROM session WHERE expire < now()');
  await pool.end();
} catch (err) {
  console.error(`The server did not start: ${err.message || err.code}`);
  process.exit(1);
}

await import('./index.js');
