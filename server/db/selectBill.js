// The total is always added up from the items and payments, never saved on its own
export const SELECT_BILL = `
  SELECT b.id,
         json_build_object('id', f.id, 'name', f.name, 'phone', f.phone, 'village', f.village) AS farmer,
         b.season, i.total, p.paid, i.total - p.paid AS due, b.public_token, i.items, p.payments
  FROM bills b
  JOIN farmers f ON f.id = b.farmer_id
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(amount), 0) AS total,
           coalesce(json_agg(json_build_object('id', id, 'label', label, 'quantity', quantity, 'unit', unit,
                                               'price', price, 'amount', amount, 'date', done_on)
                             ORDER BY done_on, id), '[]') AS items
    FROM bill_items WHERE bill_id = b.id
  ) i
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(amount), 0) AS paid,
           coalesce(json_agg(json_build_object('id', id, 'amount', amount, 'method', method, 'paid_on', paid_on)
                             ORDER BY paid_on, id), '[]') AS payments
    FROM payments WHERE bill_id = b.id
  ) p`;

// For the bill link and the farmer's account
export function withoutPhone({ farmer: { phone: _phone, ...farmer }, ...bill }) {
  return { ...bill, farmer };
}
