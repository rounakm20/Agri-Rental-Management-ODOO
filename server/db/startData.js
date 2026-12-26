import { seedParts } from './seedParts.js';
import { seedResources } from './seedResources.js';
import { seedServices } from './seedServices.js';
import { seedTools } from './seedTools.js';
import { transaction } from './transaction.js';

// Prices, land units, machines, tools and parts for a new server, without any logins.
// Only the first time, so nothing the owner deleted later comes back.
export const addStartData = (pool) =>
  transaction(pool, async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM services LIMIT 1');
    if (rowCount > 0) return false;
    await seedServices(db);
    await seedResources(db, { demoOperators: false });
    await seedTools(db);
    await seedParts(db);
    return true;
  });
