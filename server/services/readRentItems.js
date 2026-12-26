import { UserError } from './userError.js';

export const MAX_ITEMS = 10;

// The names farmers can choose from. '#1' and '#2' of one tool are the same choice.
export const TOOL_MODEL = "regexp_replace(name, '\\s*#\\d+$', '')";
export const toolModels = async (db) =>
  (await db.query(
    `SELECT ${TOOL_MODEL} AS name, min(kind) AS kind, count(*)::int AS total
     FROM tools WHERE NOT broken GROUP BY 1 ORDER BY min(id)`
  )).rows;

// Turns what was chosen on the form into bookings, with prices from the database.
// Three sprayers become three bookings, because each one is given and returned on its own.
export async function readRentItems(db, chosen) {
  const services = (await db.query('SELECT id, name, price, price_per, hour_price FROM services')).rows;
  const models = await toolModels(db);
  const items = [];
  const seen = new Set();

  for (const { service_id, tool_name = null, quantity = 1, days = null, hours = null } of chosen) {
    const service = services.find((s) => s.id === service_id);
    if (!service) throw new UserError(400, 'Please choose a machine');
    const key = `${service_id}:${tool_name ?? ''}`;
    if (seen.has(key)) throw new UserError(400, 'The same machine is in the list twice');
    seen.add(key);

    if (days && hours) throw new UserError(400, 'Choose for how many days or hours');
    if (service.price_per !== 'day') {
      items.push({
        service_id, label: service.name, price: service.price, uses_land: true,
        days, hours, // helps staff to plan, a price per acre does not change with it
      });
      continue;
    }
    if (!days && !hours) throw new UserError(400, 'Choose for how many days or hours');
    if (hours && !service.hour_price) throw new UserError(400, 'This tool can only be rented by the day');
    if (tool_name) {
      const model = models.find((m) => m.name === tool_name);
      if (!model) throw new UserError(400, 'This tool is not available. Please choose another one.');
      if (quantity > model.total) throw new UserError(400, `We have only ${model.total} of ${tool_name}`);
    }
    for (let i = 0; i < quantity; i++) {
      items.push({
        service_id, label: tool_name ?? service.name, price: service.price, uses_land: false,
        days, hours, hour_price: hours ? service.hour_price : null, tool_name,
      });
    }
  }
  if (items.length > MAX_ITEMS) throw new UserError(400, `You can book up to ${MAX_ITEMS} things at once`);
  return items;
}
