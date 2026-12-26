// The same tools as in the frontend demo data, all of them here in the shed
const tools = [
  [1, 'Battery Sprayer 16L #1', 'Sprayer'],
  [2, 'Power Weeder #1', 'Weeder'],
  [3, 'Battery Sprayer 16L #2', 'Sprayer'],
  [4, 'Hand Seed Planter #1', 'Planter'],
  [5, 'Brush Cutter #1', 'Cutter'],
];

export async function seedTools(pool) {
  for (const row of tools) {
    await pool.query('INSERT INTO tools (id, name, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', row);
  }
}
