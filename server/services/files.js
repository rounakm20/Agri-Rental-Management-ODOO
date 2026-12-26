import { randomUUID } from 'node:crypto';

// Keeps a file in the database and gives its name. type is the ending: jpg, ogg ...
export async function saveFile(db, { type, data }) {
  const name = `${randomUUID()}.${type}`;
  await db.query('INSERT INTO files (name, data) VALUES ($1, $2)', [name, data]);
  return name;
}

export const sendFile = (pool) => async (req, res, next) => {
  const { rows } = await pool.query('SELECT data FROM files WHERE name = $1', [req.params.name]);
  if (!rows[0]) return next();
  const { data } = rows[0];
  // A file never changes, because every new one gets a new name
  res.type(req.params.name.split('.').pop());
  res.set({ 'Cache-Control': 'private, max-age=3600', 'Accept-Ranges': 'bytes' });

  // iPhones ask for a voice note in parts
  const range = req.range(data.length, { combine: true });
  if (range === -1) return res.status(416).set('Content-Range', `bytes */${data.length}`).end();
  if (Array.isArray(range) && range.type === 'bytes' && range.length === 1) {
    const { start, end } = range[0];
    return res.status(206).set('Content-Range', `bytes ${start}-${end}/${data.length}`).send(data.subarray(start, end + 1));
  }
  res.send(data);
};
