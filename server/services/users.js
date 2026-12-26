import bcrypt from 'bcryptjs';
import { transaction } from '../db/transaction.js';
import { UserError } from './userError.js';

const DUPLICATE = '23505'; // PostgreSQL's code when a UNIQUE rule stops a row

const COLUMNS = 'id, name, phone, role, active';

// Farmers make their own accounts, so they are not in this list
export const listTeam = async (pool) =>
  (await pool.query(`SELECT ${COLUMNS} FROM users WHERE role <> 'farmer' ORDER BY id`)).rows;

// An operator also needs a place on the schedule board, with the same name
async function updateBoard(db, user) {
  const works = user.role === 'operator' && user.active;
  const { rows } = await db.query('SELECT id FROM resources WHERE user_id = $1 FOR UPDATE', [user.id]);
  if (rows[0]) {
    if (!works) {
      const busy = await db.query(
        `SELECT 1 FROM schedule sc JOIN bookings b ON b.id = sc.booking_id
         WHERE sc.resource_id = $1 AND b.status IN ('scheduled', 'in_progress') LIMIT 1`,
        [rows[0].id]
      );
      if (busy.rowCount > 0) throw new UserError(409, 'This operator still has jobs. Give them to someone else first.');
    }
    await db.query('UPDATE resources SET name = $2, active = $3 WHERE id = $1', [rows[0].id, user.name, works]);
  } else if (works) {
    await db.query('LOCK TABLE resources IN SHARE ROW EXCLUSIVE MODE'); // two new operators must not get one id
    await db.query(
      "INSERT INTO resources (id, name, type, user_id) SELECT max(id) + 1, $1, 'operator', $2 FROM resources",
      [user.name, user.id]
    );
  }
}

const saveUser = (pool, work) =>
  transaction(pool, async (db) => {
    const user = await work(db);
    await updateBoard(db, user);
    return user;
  }).catch((err) => {
    if (err.code === DUPLICATE) throw new UserError(409, 'This phone number already has an account');
    throw err;
  });

export const addUser = async (pool, { name, phone, role, pin, active }) => {
  const hash = await bcrypt.hash(pin, 10);
  return saveUser(pool, async (db) =>
    (await db.query(
      `INSERT INTO users (name, phone, role, pin_hash, active) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
      [name, phone, role, hash, active]
    )).rows[0]);
};

// A farmer who forgot the PIN calls the office. Only farmer accounts can be changed here.
export async function resetFarmerPin(pool, { phone, pin }) {
  const hash = await bcrypt.hash(pin, 10);
  await transaction(pool, async (db) => {
    const { rows } = await db.query(
      "UPDATE users SET pin_hash = $2 WHERE phone = $1 AND role = 'farmer' RETURNING id", [phone, hash]
    );
    if (!rows[0]) throw new UserError(404, 'This number has no farmer account');
    await db.query("DELETE FROM session WHERE sess->>'userId' = $1", [String(rows[0].id)]);
  });
}

export const changeUser = async (pool, { id, ownId, changes }) => {
  // So there is always an owner who can log in
  if (id === ownId && (changes.active === false || (changes.role && changes.role !== 'owner'))) {
    throw new UserError(400, 'You cannot deactivate yourself or change your own role');
  }
  const hash = changes.pin ? await bcrypt.hash(changes.pin, 10) : null;
  return saveUser(pool, async (db) => {
    const { rows } = await db.query(
      `UPDATE users SET name = coalesce($2, name), phone = coalesce($3, phone), role = coalesce($4, role),
              active = coalesce($5, active), pin_hash = coalesce($6, pin_hash)
       WHERE id = $1 AND role <> 'farmer' RETURNING ${COLUMNS}`,
      [id, changes.name ?? null, changes.phone ?? null, changes.role ?? null, changes.active ?? null, hash]
    );
    if (!rows[0]) throw new UserError(404, 'User not found');
    // Whoever knew the old PIN is logged out. The owner stays logged in here.
    if (hash && id !== ownId) await db.query("DELETE FROM session WHERE sess->>'userId' = $1", [String(id)]);
    return rows[0];
  });
};
