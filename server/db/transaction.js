// Runs work(db) in one transaction. If anything fails, nothing is saved.
export async function transaction(pool, work) {
  const db = await pool.connect();
  // Without this, a connection lost in the middle would crash the server
  let lost;
  const onLost = (err) => { lost = err; };
  db.on('error', onLost);
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (err) {
    await db.query('ROLLBACK').catch(onLost);
    throw err;
  } finally {
    db.off('error', onLost);
    db.release(lost); // a lost connection is thrown away
  }
}
