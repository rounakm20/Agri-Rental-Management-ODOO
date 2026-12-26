CREATE TABLE IF NOT EXISTS users (
  id       serial PRIMARY KEY,
  name     text NOT NULL,
  phone    text NOT NULL UNIQUE CHECK (phone ~ '^[0-9]{10}$'),
  role     text NOT NULL CHECK (role IN ('owner', 'staff', 'operator')),
  pin_hash text NOT NULL,
  active   boolean NOT NULL DEFAULT true
);

-- Login sessions, in the shape connect-pg-simple needs
CREATE TABLE IF NOT EXISTS session (
  sid    varchar PRIMARY KEY,
  sess   json NOT NULL,
  expire timestamp(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expire_idx ON session (expire);
