import express, { Router } from 'express';
import { receiveMessage } from '../services/incoming.js';
import { signatureIsRight } from '../services/whatsapp.js';

// '919826012345' becomes '9826012345'. Other countries are not customers.
const indianPhone = (waId) => /^91(\d{10})$/.exec(waId ?? '')?.[1];

function readMessage(message, contacts) {
  const phone = indianPhone(message.from);
  if (!phone) return null;
  const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
  return {
    phone, waId: message.id, name: contacts?.find((c) => c.wa_id === message.from)?.profile?.name?.slice(0, 100),
    text: (message.text?.body ?? reply?.title ?? '').slice(0, 1000), optionId: reply?.id,
    audioId: message.type === 'audio' ? message.audio?.id : undefined, other: message.type,
  };
}

// A late "sent" must not replace "read"
const ORDER = ['queued', 'sending', 'sent', 'delivered', 'read', 'failed'];
const saveStatus = (pool, { id, status, errors }) =>
  ORDER.includes(status) && pool.query(
    `UPDATE messages SET status = $2, error = $3
     WHERE wa_id = $1 AND direction = 'out' AND array_position($4::text[], status) < array_position($4::text[], $2)`,
    [id, status, errors?.[0] ? `${errors[0].code}: ${errors[0].error_data?.details ?? errors[0].title}` : null, ORDER]
  );

// Before express.json(), because the signature needs the body exactly as it came
export function webhookRoutes(pool) {
  const router = Router();

  router.get('/', (req, res) => {
    const token = process.env.WHATSAPP_VERIFY_TOKEN;
    const right = token && req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === token;
    if (!right) return res.sendStatus(403);
    res.type('text/plain').send(String(req.query['hub.challenge']));
  });

  router.post('/', express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
    if (!signatureIsRight(req.body, req.get('X-Hub-Signature-256'))) return res.sendStatus(401);
    const body = JSON.parse(req.body.toString('utf8'));
    for (const { value } of (body.entry ?? []).flatMap((e) => e.changes ?? [])) {
      if (value?.metadata?.phone_number_id !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue;
      for (const status of value.statuses ?? []) await saveStatus(pool, status);
      for (const message of value.messages ?? []) {
        const incoming = readMessage(message, value.contacts);
        if (incoming) await receiveMessage(pool, incoming);
      }
    }
    // If something above failed, Meta gets an error and sends it again later
    res.sendStatus(200);
  });

  return router;
}
