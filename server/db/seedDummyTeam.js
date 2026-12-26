import bcrypt from 'bcryptjs';
import { transaction } from './transaction.js';

// Made-up people for trying the app. All start with the same PIN, which everyone can read on GitHub.
export const DUMMY_PIN = '1111';
export const dummyTeam = [
  ['Amit Dummy', '9000000011', 'operator'],
  ['Bablu Dummy', '9000000012', 'operator'],
  ['Chetan Dummy', '9000000013', 'operator'],
  ['Deepak Dummy', '9000000014', 'operator'],
  ['Farhan Dummy', '9000000015', 'operator'],
  ['Kavita Dummy', '9000000021', 'staff'],
  ['Neha Dummy', '9000000022', 'staff'],
];

// An operator also needs a place on the schedule board
const addToBoard = (db, name, userId) =>
  db.query(
    `INSERT INTO resources (id, name, type, user_id)
     SELECT greatest(coalesce(max(id), 0), 500) + 1, $1, 'operator', $2 FROM resources
     ON CONFLICT (user_id) DO NOTHING`,
    [name, userId]
  );

// For a real server that asks for them with DUMMY_TEAM=true. Only once, so someone the owner
// switched off, or a PIN that was changed, never comes back with the next deploy.
export const addDummyTeamOnce = async (pool) => {
  const hash = await bcrypt.hash(DUMMY_PIN, 10);
  return transaction(pool, async (db) => {
    const first = await db.query("INSERT INTO app_settings (name, value) VALUES ('dummy_team_added', 'yes') ON CONFLICT DO NOTHING");
    if (first.rowCount === 0) return false;
    await db.query('LOCK TABLE resources IN SHARE ROW EXCLUSIVE MODE');
    for (const [name, phone, role] of dummyTeam) {
      const { rows } = await db.query(
        `INSERT INTO users (name, phone, role, pin_hash, must_change_pin) VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (phone) DO NOTHING RETURNING id`,
        [name, phone, role, hash]
      );
      if (rows[0] && role === 'operator') await addToBoard(db, name, rows[0].id);
    }
    return true;
  });
};

// For the laptop. Run again to give all of them the first PIN back. Everyone else stays as they are.
export async function seedDummyTeam(pool) {
  const hash = await bcrypt.hash(DUMMY_PIN, 10);
  await transaction(pool, async (db) => {
    // Settings refuses such an easy starting PIN, so it is set here. One that is already set stays.
    await db.query("INSERT INTO app_settings (name, value) VALUES ('start_pin_hash', $1) ON CONFLICT DO NOTHING", [hash]);
    await db.query('LOCK TABLE resources IN SHARE ROW EXCLUSIVE MODE');
    for (const [name, phone, role] of dummyTeam) {
      const { rows } = await db.query(
        `INSERT INTO users (name, phone, role, pin_hash, must_change_pin) VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (phone) DO UPDATE SET pin_hash = excluded.pin_hash, must_change_pin = true
         RETURNING id`,
        [name, phone, role, hash]
      );
      const { id } = rows[0];
      await db.query("DELETE FROM session WHERE sess->>'userId' = $1", [String(id)]);
      if (role === 'operator') await addToBoard(db, name, id);
    }
  });
}
