import express from 'express';
import helmet from 'helmet';
import { allow } from './middleware/allow.js';
import { loadUser, sessions } from './middleware/auth.js';
import { website } from './middleware/website.js';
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
import { sendFile } from './services/files.js';
import { settingsRoutes } from './routes/settings.js';
import { toolRoutes } from './routes/tools.js';
import { UserError } from './services/userError.js';

export function createApp(pool, extraRoutes) {
  const app = express();
  const production = process.env.NODE_ENV === 'production';
  // How many proxies of the host are in front. See DEPLOY.md.
  if (production) app.set('trust proxy', Number(process.env.TRUST_PROXY || 1));
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));

  // For the host's "is it running" check. ip is the visitor's own address, to check TRUST_PROXY.
  app.get('/api/health', (req, res) => res.json({ ok: true, ip: req.ip }));
  app.use('/api/webhooks/whatsapp', webhookRoutes(pool));
  if (production) app.use(website());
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
  app.get('/uploads/:name', allow('owner', 'staff', 'operator'), sendFile(pool));

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, req, res, _next) => {
    if (err instanceof UserError) return res.status(err.status).json({ error: err.message });
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : 'Wrong input' });
  });
  return app;
}
