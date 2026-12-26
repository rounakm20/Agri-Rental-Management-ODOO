import express from 'express';
import { loadUser, sessions } from './middleware/auth.js';
import { authRoutes } from './routes/auth.js';
import { bookingRoutes } from './routes/bookings.js';
import { publicRoutes } from './routes/public.js';

export function createApp(pool, extraRoutes) {
  const app = express();
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

  app.use(express.json(), sessions(pool), loadUser(pool));
  app.use('/api', authRoutes(pool));
  app.use('/api/public', publicRoutes(pool));
  app.use('/api/bookings', bookingRoutes(pool));
  if (extraRoutes) app.use('/api', extraRoutes);

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, req, res, _next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : 'Wrong input' });
  });
  return app;
}
