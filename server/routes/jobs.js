import { Router } from 'express';
import { z } from 'zod';
import { findBooking, SELECT_BOOKING } from '../db/selectBooking.js';
import { allow } from '../middleware/allow.js';
import { confirmJob, finishJob, resolveJob, startJob } from '../services/jobs.js';
import { deletePhoto, photoForm, savePhoto } from '../services/photos.js';
import { UserError } from '../services/userError.js';

const todayInIndia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// Forms with a photo send numbers as text. An empty box must not become 0.
const amount = (error, max) =>
  z.union([z.number(), z.string().trim().regex(/^\d+(\.\d+)?$/).transform(Number)], { error })
    .pipe(z.number({ error }).min(0, { error }).max(max, { error }));

const meter = (error) => amount(error, 1_000_000);
const work = {
  end_meter: meter('Enter a valid end meter reading'),
  acres: amount('Enter valid acres', 10_000).refine((n) => n > 0, { error: 'Enter valid acres' }),
  stuck_hours: amount('Enter valid stuck hours', 1000).default(0),
};
const text = z.string().trim().max(500, { error: 'This text is too long' }).default('');

const startInput = z.object({ start_meter: meter('Enter a valid start meter reading') });
const finishInput = z.object({ ...work, stuck_reason: text })
  .refine((v) => v.stuck_hours === 0 || v.stuck_reason, { error: 'Please enter a reason for stuck hours' });
const confirmInput = z.object({ agreed: z.boolean({ error: 'Choose correct or not correct' }), note: text })
  .refine((v) => v.agreed || v.note, { error: 'Please write what is wrong' });
const resolveInput = z.object({ ...work, note: text.refine(Boolean, { error: 'Enter a settlement note' }) });
const dateInput = z.object({ date: z.iso.date({ error: 'Choose a date' }).default(todayInIndia) });

function read(schema, value) {
  const input = schema.safeParse(value ?? {});
  if (!input.success) throw new UserError(400, input.error.issues[0].message);
  return input.data;
}

export function jobRoutes(pool) {
  const router = Router();
  const operator = allow('operator');

  const bookingId = (req) => {
    const id = z.coerce.number().pipe(z.int32().positive()).safeParse(req.params.booking_id);
    if (!id.success) throw new UserError(404, 'Job not found');
    return id.data;
  };
  const own = (req) => ({ bookingId: bookingId(req), operatorId: req.user.id });
  const answer = async (res, id) => res.json(await findBooking(pool, id));

  // The operator's own jobs that touch this day in India
  router.get('/my-jobs', operator, async (req, res) => {
    const { date } = read(dateInput, req.query);
    const { rows } = await pool.query(
      `${SELECT_BOOKING}
       WHERE EXISTS (
         SELECT 1 FROM schedule sc JOIN resources r ON r.id = sc.resource_id
         WHERE sc.booking_id = b.id AND r.user_id = $1
           AND sc.starts_at < ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
           AND sc.ends_at > $2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
       ORDER BY plan.starts_at, b.id`,
      [req.user.id, date]
    );
    res.json(rows);
  });

  router.post('/jobs/:booking_id/start', operator, async (req, res) => {
    const job = own(req);
    await startJob(pool, { ...job, startMeter: read(startInput, req.body).start_meter });
    await answer(res, job.bookingId);
  });

  router.post('/jobs/:booking_id/finish', operator, photoForm, async (req, res) => {
    const job = own(req);
    const input = read(finishInput, req.body);
    const photo = req.file ? await savePhoto(req.file.buffer) : null;
    try {
      await finishJob(pool, { ...job, work: input, photo });
    } catch (err) {
      if (photo) await deletePhoto(photo);
      throw err;
    }
    await answer(res, job.bookingId);
  });

  router.post('/jobs/:booking_id/confirm', operator, async (req, res) => {
    const job = own(req);
    await confirmJob(pool, { ...job, ...read(confirmInput, req.body) });
    await answer(res, job.bookingId);
  });

  router.post('/jobs/:booking_id/resolve', allow('owner', 'staff'), async (req, res) => {
    const id = bookingId(req);
    const { note, ...agreedWork } = read(resolveInput, req.body);
    await resolveJob(pool, { bookingId: id, work: agreedWork, note });
    await answer(res, id);
  });

  return router;
}
