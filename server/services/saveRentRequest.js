// Saves the farmer, field and booking together, or nothing at all
export async function saveRentRequest(pool, request) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');

    // A known phone keeps its farmer. The saved name and village are never changed
    // here, because anyone can type anyone's number on a public form.
    await db.query(
      'INSERT INTO farmers (name, phone, village) VALUES ($1, $2, $3) ON CONFLICT (phone) DO NOTHING',
      [request.name, request.phone, request.village]
    );
    const farmer = await db.query('SELECT id FROM farmers WHERE phone = $1', [request.phone]);
    const farmerId = farmer.rows[0].id;

    let fieldId = null;
    if (request.acres !== null) {
      const field = await db.query(
        `INSERT INTO fields (farmer_id, name, district, unit, amount, acres)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [farmerId, request.village, request.district, request.unit, request.amount, request.acres]
      );
      fieldId = field.rows[0].id;
    }

    const booking = await db.query(
      `INSERT INTO bookings (track_token, source, farmer_id, field_id, service_id, contact_name,
                             village, crop, note, wanted_on, days, price, user_id)
       VALUES ($1, 'website', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING booking_no, track_token`,
      [request.track_token, farmerId, fieldId, request.service_id, request.name, request.village,
        request.crop, request.note, request.wanted_on, request.days ?? null, request.price,
        request.user_id]
    );
    await db.query('COMMIT');
    return booking.rows[0];
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    db.release();
  }
}
