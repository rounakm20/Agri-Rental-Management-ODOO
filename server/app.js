import express from 'express';
import { allow } from './middleware/allow.js';
import { loadUser, sessions } from './middleware/auth.js';
import { authRoutes } from './routes/auth.js';
import { billRoutes } from './routes/bills.js';
import { bookingRoutes } from './routes/bookings.js';
import { crmRoutes } from './routes/crm.js';
import { jobRoutes } from './routes/jobs.js';
import { messageRoutes } from './routes/messages.js';
import { myBillRoutes } from './routes/myBills.js';
import { myBookingRoutes } from './routes/myBookings.js';
import { publicRoutes } from './routes/public.js';
import { repairRoutes } from './routes/repairs.js';
import { reportRoutes } from './routes/reports.js';
import { scheduleRoutes } from './routes/schedule.js';
import { webhookRoutes } from './routes/webhook.js';
import { photoFolder } from './services/photos.js';
import { settingsRoutes } from './routes/settings.js';
import { toolRoutes } from './routes/tools.js';
import { UserError } from './services/userError.js';

export function createApp(pool, extraRoutes) {
  const app = express();
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

  app.use('/api/webhooks/whatsapp', webhookRoutes(pool));
  app.use(express.json(), sessions(pool), loadUser(pool));
  app.use('/api', authRoutes(pool));
  app.use('/api/public', publicRoutes(pool));
  app.use('/api/my/bookings', myBookingRoutes(pool));
  app.use('/api/my/bills', myBillRoutes(pool));
  app.use('/api/bills', billRoutes(pool));
  app.use('/api/bookings', bookingRoutes(pool));
  app.use('/api', crmRoutes(pool));
  app.use('/api', scheduleRoutes(pool));
  app.use('/api', jobRoutes(pool));
  app.use('/api', toolRoutes(pool));
  app.use('/api', repairRoutes(pool));
  app.use('/api', reportRoutes(pool));
  app.use('/api', settingsRoutes(pool));
  app.use('/api', messageRoutes(pool));
  if (extraRoutes) app.use('/api', extraRoutes);

  // Job photos and voice notes are for the team, not for farmers or visitors
  app.use('/uploads', allow('owner', 'staff', 'operator'), express.static(photoFolder(), {
    index: false,
    setHeaders: (res) => res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600' }),
  }));

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, req, res, _next) => {
    if (err instanceof UserError) return res.status(err.status).json({ error: err.message });
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : 'Wrong input' });
  });
  return app;
}
