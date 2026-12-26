// Adds what each farmer still has to pay, for all bills together. Only for staff.
export async function withDues(pool, bookings) {
  if (bookings.length === 0) return bookings;
  const { rows } = await pool.query(
    `SELECT l.farmer_id,
            sum((SELECT coalesce(sum(amount), 0) FROM bill_items WHERE bill_id = l.id)
                - (SELECT coalesce(sum(amount), 0) FROM payments WHERE bill_id = l.id)) AS due
     FROM bills l WHERE l.farmer_id = ANY($1::int[]) GROUP BY l.farmer_id`,
    [[...new Set(bookings.map((b) => b.farmer.id))]]
  );
  const due = new Map(rows.map((row) => [row.farmer_id, row.due]));
  return bookings.map((b) => ({ ...b, farmer: { ...b.farmer, pending_amount: due.get(b.farmer.id) ?? 0 } }));
}
