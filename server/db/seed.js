import { createPool } from './connection.js';
import { seedResources } from './seedResources.js';
import { seedServices } from './seedServices.js';
import { seedTools } from './seedTools.js';
import { seedUsers } from './seedUsers.js';

const pool = createPool(process.env.DATABASE_URL);
await seedUsers(pool);
await seedServices(pool);
await seedResources(pool);
await seedTools(pool);
await pool.end();
console.log('Demo users, services, land units, machines, operators and tools are ready');
