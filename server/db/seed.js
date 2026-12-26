import { createPool } from './connection.js';
import { seedResources } from './seedResources.js';
import { seedServices } from './seedServices.js';
import { seedUsers } from './seedUsers.js';

const pool = createPool(process.env.DATABASE_URL);
await seedUsers(pool);
await seedServices(pool);
await seedResources(pool);
await pool.end();
console.log('Demo users, services, land units, machines and operators are ready');
