import { createPool } from './connection.js';
import { seedParts } from './seedParts.js';
import { seedResources } from './seedResources.js';
import { seedServices } from './seedServices.js';
import { seedTools } from './seedTools.js';
import { seedUsers } from './seedUsers.js';

if (process.env.NODE_ENV === 'production') {
  console.error('The demo users have known PINs, so they are never added on a real server');
  process.exit(1);
}

const pool = createPool(process.env.DATABASE_URL);
await seedUsers(pool);
await seedServices(pool);
await seedResources(pool);
await seedTools(pool);
await seedParts(pool);
await pool.end();
console.log('Demo users, services, land units, machines, operators, tools and spare parts are ready');
