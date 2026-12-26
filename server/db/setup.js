import { setupDatabase } from './setupDatabase.js';

await setupDatabase(process.env.DATABASE_URL);
console.log('Database and tables are ready');
