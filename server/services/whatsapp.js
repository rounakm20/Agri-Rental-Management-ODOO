import { createHmac, timingSafeEqual } from 'node:crypto';
import { saveFile } from './files.js';
import { lastQueuedAt } from './messages.js';

// Meta's WhatsApp Cloud API. Used only with MESSAGE_MODE=whatsapp.
const NEEDED = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_API_VERSION', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'];
export const missingSettings = () => NEEDED.filter((name) => !process.env[name]);

// WHATSAPP_API_URL is only for tests, so they never reach Meta
const apiUrl = (path) => `${process.env.WHATSAPP_API_URL || 'https://graph.facebook.com'}/${process.env.WHATSAPP_API_VERSION}/${path}`;
const withToken = () => ({ Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` });

const cut = (text, max) => ([...text].length > max ? `${[...text].slice(0, max - 1).join('')}…` : text);

function choices(text, options) {
  // Up to 3 short ones as buttons, more as a list
  if (options.length <= 3 && options.every((o) => o.title.length <= 20)) {
    return {
      type: 'button', body: { text },
      action: { buttons: options.map(({ id, title }) => ({ type: 'reply', reply: { id, title } })) },
    };
  }
  const rows = options.slice(0, 10).map(({ id, title, description }) => ({
    id, title: cut(title, 24), ...(description && { description: cut(description, 72) }),
  }));
  return { type: 'list', body: { text }, action: { button: 'चुनें', sections: [{ title: 'विकल्प', rows }] } };
}

function toMeta({ phone, text, template, template_values: values, options }) {
  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to: `+91${phone}` };
  if (template) {
    const parameters = Object.entries(values).map(([name, value]) => ({ type: 'text', parameter_name: name, text: value }));
    return { ...base, type: 'template', template: { name: template, language: { code: 'hi' }, components: [{ type: 'body', parameters }] } };
  }
  if (options) return { ...base, type: 'interactive', interactive: choices(text, options) };
  return { ...base, type: 'text', text: { body: text } };
}

async function sendOne(message) {
  try {
    const res = await fetch(apiUrl(`${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`), {
      method: 'POST',
      headers: { ...withToken(), 'Content-Type': 'application/json' },
      body: JSON.stringify(toMeta(message)),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { status: 'sent', waId: data.messages?.[0]?.id ?? null, error: null };
    const { code, message: text, error_data: more } = data.error ?? {};
    return { status: 'failed', waId: null, error: `${code ?? res.status}: ${more?.details || text || 'Not sent'}` };
  } catch (err) {
    return { status: 'failed', waId: null, error: `Could not reach WhatsApp: ${err.message}` };
  }
}

// Sends what is waiting, oldest first. A message is marked before it is sent, so it never goes twice.
export async function sendQueued(pool) {
  for (;;) {
    const { rows } = await pool.query(
      `UPDATE messages SET status = 'sending'
       WHERE id = (SELECT id FROM messages WHERE status = 'queued' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING *`
    );
    if (!rows[0]) return;
    const { status, waId, error } = await sendOne(rows[0]);
    await pool.query('UPDATE messages SET status = $2, wa_id = $3, error = $4 WHERE id = $1', [rows[0].id, status, waId, error]);
  }
}

// Looks for waiting messages only for a minute after one was saved, so a quiet database can rest.
// Gives back a function that stops it.
export async function startSending(pool) {
  await pool.query("UPDATE messages SET status = 'failed', error = 'The server stopped while sending' WHERE status = 'sending'");
  let running = null;
  let tryAgain = true; // also for messages left from before a restart
  const timer = setInterval(() => {
    if (running || (!tryAgain && Date.now() - lastQueuedAt() > 60_000)) return;
    running = sendQueued(pool)
      .then(() => { tryAgain = false; }, (err) => {
        tryAgain = true;
        console.error('Sending messages failed:', err.message);
      })
      .finally(() => { running = null; });
  }, 2000);
  return async () => {
    clearInterval(timer);
    await running;
  };
}

// Was this really sent by Meta? The signature is made from the exact bytes of the body.
export function signatureIsRight(rawBody, header) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header || !Buffer.isBuffer(rawBody)) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const AUDIO_TYPES = { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr' };
const MAX_AUDIO = 16 * 1024 * 1024;

// Saves a voice note next to the job photos and gives its link
export async function saveVoiceNote(pool, mediaId) {
  const get = async (url) => {
    const res = await fetch(url, { headers: withToken(), signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`WhatsApp answered ${res.status}`);
    return res;
  };
  const media = await (await get(apiUrl(encodeURIComponent(mediaId)))).json();
  const type = AUDIO_TYPES[String(media.mime_type).split(';')[0].trim()];
  if (!type || Number(media.file_size) > MAX_AUDIO) throw new Error('This voice note cannot be saved');
  const data = Buffer.from(await (await get(media.url)).arrayBuffer());
  if (data.length > MAX_AUDIO) throw new Error('This voice note is too big');
  return `/uploads/${await saveFile(pool, { type, data })}`;
}
