// The same ids, prices and land units as in the frontend demo data
const services = [
  [1, 'Tractor with Rotavator', 1000, 'hour', null],
  [2, 'Seed Drill', 900, 'acre', null],
  [3, 'Combine Harvester', 2000, 'acre', null],
  [4, 'Small Tools', 300, 'day', 60], // the last one is the price for one hour, an example
];

// Bigha sizes are examples, check them before real use
const landUnits = [
  ['Indore', 'bigha', 0.62],
  ['Indore', 'acre', 1],
  ['Indore', 'hectare', 2.47],
  ['Ujjain', 'bigha', 0.6],
  ['Ujjain', 'acre', 1],
  ['Dewas', 'bigha', 0.58],
  ['Dewas', 'acre', 1],
  ['Dhar', 'bigha', 0.63],
  ['Dhar', 'acre', 1],
];

export async function seedServices(pool) {
  for (const row of services) {
    await pool.query(
      'INSERT INTO services (id, name, price, price_per, hour_price) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
      row
    );
  }
  for (const row of landUnits) {
    await pool.query(
      'INSERT INTO land_units (district, unit, acres_per_unit) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      row
    );
  }
}
