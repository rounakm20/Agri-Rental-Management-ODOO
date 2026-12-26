import { createPool } from './connection.js';
import { seedServices } from './seedServices.js';
import { seedUsers } from './seedUsers.js';

const pool = createPool(process.env.DATABASE_URL);
await seedUsers(pool);
await seedServices(pool);
await pool.end();
console.log('Demo users, services and land units are ready');
