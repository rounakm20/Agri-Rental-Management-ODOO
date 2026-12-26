// The same ids and names as in the frontend demo data
const resources = [
  [101, 'Mahindra 575 DI (MP-09-AB-1122)', 'tractor'],
  [102, 'John Deere 5050D (MP-09-CD-3344)', 'tractor'],
  [201, 'Rotavator 6ft #1', 'rotavator'],
  [301, 'Seed Drill 9-Tyne #1', 'seed_drill'],
  [401, 'Combine Harvester #1', 'harvester'],
];
const operators = [
  [501, 'Ramesh Yadav', 'operator'],
  [502, 'Mahesh Choudhary', 'operator'],
];

const serviceNeeds = {
  1: ['tractor', 'rotavator', 'operator'],
  2: ['tractor', 'seed_drill', 'operator'],
  3: ['harvester', 'operator'],
};

// Which login belongs to which operator
const operatorLogins = [
  [501, '9000000003'],
  [502, '9000000004'],
];

// Run after seedUsers and seedServices. A real server has no demo operators.
export async function seedResources(pool, { demoOperators = true } = {}) {
  for (const row of demoOperators ? [...resources, ...operators] : resources) {
    await pool.query('INSERT INTO resources (id, name, type) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', row);
  }
  for (const login of operatorLogins) {
    await pool.query(
      `UPDATE resources r SET user_id = u.id FROM users u
       WHERE r.id = $1 AND r.user_id IS NULL AND u.phone = $2 AND u.role = 'operator'`,
      login
    );
  }
  for (const [serviceId, types] of Object.entries(serviceNeeds)) {
    await pool.query(
      'INSERT INTO service_needs (service_id, resource_type) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING',
      [serviceId, types]
    );
  }
}
