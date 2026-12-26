import { transaction } from '../db/transaction.js';
import { TOOL_MODEL } from './readRentItems.js';
import { UserError } from './userError.js';

// Two people adding something at the same moment must not get one id
const lock = (db, table) => db.query(`LOCK TABLE ${table} IN SHARE ROW EXCLUSIVE MODE`);
const nextId = async (db, table) => (await db.query(`SELECT coalesce(max(id), 0) + 1 AS id FROM ${table}`)).rows[0].id;

export const listMachines = async (db) =>
  (await db.query(
    `SELECT id, name, type, active, current_meter, service_every FROM resources
     WHERE type <> 'operator' ORDER BY active DESC, type, id`
  )).rows;

// The kinds of machines that can be booked. engine: it has its own meter, it is not pulled by a tractor.
export const listMachineTypes = async (db) =>
  (await db.query(
    `SELECT n.resource_type AS type, string_agg(s.name, ', ' ORDER BY s.id) AS services,
            n.resource_type = 'tractor' OR NOT bool_or(EXISTS (
              SELECT 1 FROM service_needs t WHERE t.service_id = n.service_id AND t.resource_type = 'tractor')) AS engine
     FROM service_needs n JOIN services s ON s.id = n.service_id
     WHERE n.resource_type <> 'operator' GROUP BY n.resource_type ORDER BY min(s.id), n.resource_type`
  )).rows;

// A kind we never had, such as a thresher. Farmers can book it at once.
async function addType(db, { name, price, price_per, needs_tractor }) {
  await lock(db, 'services');
  const taken = await db.query('SELECT 1 FROM services WHERE lower(name) = lower($1)', [name]);
  if (taken.rowCount > 0) throw new UserError(409, 'This kind of machine is already there. Choose it from the list.');
  const id = await nextId(db, 'services');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  const used = await db.query(
    'SELECT 1 FROM resources WHERE type = $1 UNION ALL SELECT 1 FROM service_needs WHERE resource_type = $1', [slug]
  );
  const type = !slug || slug === 'operator' || used.rowCount > 0 ? `machine_${id}` : slug;
  await db.query('INSERT INTO services (id, name, price, price_per) VALUES ($1, $2, $3, $4)', [id, name, price, price_per]);
  await db.query('INSERT INTO service_needs (service_id, resource_type) SELECT $1, unnest($2::text[])', [
    id, [type, 'operator', ...(needs_tractor ? ['tractor'] : [])],
  ]);
  return type;
}

export function addMachine(pool, { name, type, new_type, current_meter, service_every }) {
  return transaction(pool, async (db) => {
    const chosen = new_type ? await addType(db, new_type) : type;
    const known = (await listMachineTypes(db)).find((t) => t.type === chosen);
    if (!known) throw new UserError(400, 'Choose the kind of machine');
    await lock(db, 'resources');
    const same = await db.query('SELECT 1 FROM resources WHERE lower(name) = lower($1)', [name]);
    if (same.rowCount > 0) throw new UserError(409, 'A machine with this name is already there');
    const meter = known.engine ? current_meter ?? null : null;
    const { rows } = await db.query(
      `INSERT INTO resources (id, name, type, current_meter, last_service_meter, service_every)
       VALUES ($1, $2, $3, $4, $4, $5) RETURNING id, name, type, active, current_meter, service_every`,
      [await nextId(db, 'resources'), name, chosen, meter, known.engine ? service_every ?? null : null]
    );
    return rows[0];
  });
}

export function changeMachine(pool, { id, name = null, active = null }) {
  return transaction(pool, async (db) => {
    const { rows } = await db.query("SELECT id FROM resources WHERE id = $1 AND type <> 'operator' FOR UPDATE", [id]);
    if (!rows[0]) throw new UserError(404, 'Machine not found');
    if (name) {
      const same = await db.query('SELECT 1 FROM resources WHERE lower(name) = lower($1) AND id <> $2', [name, id]);
      if (same.rowCount > 0) throw new UserError(409, 'A machine with this name is already there');
    }
    if (active === false) {
      const busy = await db.query(
        `SELECT 1 FROM schedule sc JOIN bookings b ON b.id = sc.booking_id
         WHERE sc.resource_id = $1 AND b.status IN ('scheduled', 'in_progress') LIMIT 1`,
        [id]
      );
      if (busy.rowCount > 0) throw new UserError(409, 'This machine still has jobs. Give them to another machine first.');
    }
    return (await db.query(
      `UPDATE resources SET name = coalesce($2, name), active = coalesce($3, active) WHERE id = $1
       RETURNING id, name, type, active, current_meter, service_every`,
      [id, name, active]
    )).rows[0];
  });
}

// Adds count tools of one model. They continue the numbers: 'Power Weeder #2', '#3' ...
export function addTools(pool, { name, kind, count }) {
  return transaction(pool, async (db) => {
    await lock(db, 'tools');
    const model = name.replace(/\s*#\d+$/, '');
    if (!model) throw new UserError(400, 'Enter the name of the tool');
    const { rows } = await db.query(
      `SELECT coalesce(max(coalesce(substring(name FROM '#(\\d+)$'), '1')::int), 0) AS last, min(${TOOL_MODEL}) AS saved
       FROM tools WHERE lower(${TOOL_MODEL}) = lower($1)`,
      [model]
    );
    const firstId = await nextId(db, 'tools');
    for (let i = 0; i < count; i++) {
      await db.query('INSERT INTO tools (id, name, kind) VALUES ($1, $2, $3)', [
        firstId + i, `${rows[0].saved ?? model} #${rows[0].last + 1 + i}`, kind,
      ]);
    }
  });
}
