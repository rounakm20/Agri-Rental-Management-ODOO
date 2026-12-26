import { createPool } from './connection.js';
import { seedUsers } from './seedUsers.js';

const pool = createPool(process.env.DATABASE_URL);
await seedUsers(pool);
await pool.end();
console.log('Demo users are ready');
