import bcrypt from 'bcryptjs';

// Demo logins, the same as in the frontend demo data
export const demoUsers = [
  ['Rajesh Patidar', '9000000001', 'owner', '1111'],
  ['Sunita Verma', '9000000002', 'staff', '2222'],
  ['Ramesh Yadav', '9000000003', 'operator', '3333'],
  ['Mahesh Choudhary', '9000000004', 'operator', '4444'],
];

export async function seedUsers(pool) {
  for (const [name, phone, role, pin] of demoUsers) {
    await pool.query(
      `INSERT INTO users (name, phone, role, pin_hash) VALUES ($1, $2, $3, $4)
       ON CONFLICT (phone) DO NOTHING`,
      [name, phone, role, await bcrypt.hash(pin, 10)]
    );
  }
}
