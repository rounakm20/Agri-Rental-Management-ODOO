// Real stock is not known here, so it starts at 0. Staff fill it in on the Repairs page.
const parts = [
  [1, 'Rotavator Blade (L-type)', 10],
  [2, 'Engine Oil Filter', 5],
  [3, 'Diesel Fuel Filter', 5],
  [4, 'Seed Drill Pipe', 4],
  [5, 'Harvester V-Belt', 2],
];

// Hours of engine time between two services. These are examples.
const SERVICE_EVERY = { tractor: 250, harvester: 200 };

// Run after seedResources
export async function seedParts(pool) {
  for (const row of parts) {
    await pool.query('INSERT INTO spare_parts (id, name, min_stock) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', row);
  }
  for (const [type, hours] of Object.entries(SERVICE_EVERY)) {
    await pool.query('UPDATE resources SET service_every = $2 WHERE type = $1 AND service_every IS NULL', [type, hours]);
  }
}
