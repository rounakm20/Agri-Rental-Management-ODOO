import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';

const PgStore = connectPgSimple(session);

export const COOKIE_NAME = 'dharti.sid';

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
});

export function sessions(pool) {
  if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is missing in .env');
  return session({
    name: COOKIE_NAME,
    secret: process.env.SESSION_SECRET,
    store: new PgStore({ pool, tableName: 'session', pruneSessionInterval: 6 * 60 * 60 }),
    resave: false,
    saveUninitialized: false,
    cookie: { ...cookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000 },
  });
}

// Reads the user from the database on every request, so a role change or a
// deactivated account takes effect at once.
export const loadUser = (pool) => async (req, res, next) => {
  if (!req.session.userId) return next();
  const { rows } = await pool.query(
    'SELECT id, name, phone, village, role, active, must_change_pin FROM users WHERE id = $1 AND active',
    [req.session.userId]
  );
  req.user = rows[0];
  next();
};
