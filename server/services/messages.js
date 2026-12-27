import { QUEUE_POSITION } from '../db/queuePosition.js';
import { isDummyPhone } from './dummyPhones.js';
import { dayHi, fill, rupees, serviceHi, timeHi, unitHi } from './messageTemplates.js';

// fake: messages are only saved and shown on the Messages page. Nothing is sent.
// whatsapp: they wait as "queued", and services/whatsapp.js sends them. Not to dummy customers.
export const isRealMode = () => process.env.MESSAGE_MODE === 'whatsapp';
export const publicLink = (path) => `${process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173'}${path}`;

// Always called inside the transaction that made the change. So a message is saved only
// if the change is, and a WhatsApp problem later never breaks a booking.
let queuedAt = 0;
export const lastQueuedAt = () => queuedAt;

const save = (db, { phone, text, template = null, values = null, options = null }) => {
  queuedAt = Date.now();
  return db.query(
    `INSERT INTO messages (phone, text, direction, status, template, template_values, options)
     VALUES ($1, $2, 'out', $3, $4, $5, $6)`,
    [phone, text, isRealMode() && !isDummyPhone(phone) ? 'queued' : 'saved', template, values, options && JSON.stringify(options)]
  );
};

export function sendMessage(db, phone, template, values) {
  // Meta refuses line breaks and long spaces inside a parameter
  const clean = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v).replace(/\s+/g, ' ').trim() || '-']));
  return save(db, { phone, text: fill(template, clean), template, values: clean });
}

// Free text, only as an answer in a chat the farmer started. options are the buttons.
export const sendReply = (db, phone, text, options) => save(db, { phone, text, options });

async function readBooking(db, bookingId) {
  const { rows } = await db.query(
    `SELECT b.booking_no, b.contact_name AS name, f.phone, s.name AS service, s.price_per, ${QUEUE_POSITION} AS position,
            (SELECT min(sc.starts_at) FROM schedule sc WHERE sc.booking_id = b.id) AS starts_at,
            (SELECT r.name FROM schedule sc JOIN resources r ON r.id = sc.resource_id
             WHERE sc.booking_id = b.id AND r.type = 'operator' LIMIT 1) AS operator,
            jd.amount, jd.acres, greatest(jd.end_meter - jd.start_meter - jd.stuck_hours, 0) AS hours
     FROM bookings b
     JOIN farmers f ON f.id = b.farmer_id
     JOIN services s ON s.id = b.service_id
     LEFT JOIN job_details jd ON jd.booking_id = b.id
     WHERE b.id = $1`,
    [bookingId]
  );
  return rows[0];
}

const VALUES = {
  request_received: (b) => ({ name: b.name, booking_no: b.booking_no }),
  booking_confirmed: (b) => ({ name: b.name, service: serviceHi(b.service), position: b.position }),
  machine_scheduled: (b) => ({ date: dayHi(b.starts_at), time: timeHi(b.starts_at), operator: b.operator }),
  job_finished: (b) => ({
    quantity: `${b.price_per === 'hour' ? b.hours : b.acres} ${unitHi(b.price_per)}`, amount: rupees(b.amount),
  }),
  breakdown: (b) => ({ name: b.name }),
};

// Tells the farmer what happened to a booking
export async function tellFarmer(db, template, bookingId) {
  const booking = await readBooking(db, bookingId);
  await sendMessage(db, booking.phone, template, VALUES[template](booking));
}
