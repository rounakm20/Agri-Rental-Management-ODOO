import { transaction } from '../db/transaction.js';
import { answerFarmer, askStaff } from './bot.js';
import { sendReply } from './messages.js';
import { addNote } from './tickets.js';
import { saveVoiceNote } from './whatsapp.js';

// One message from a farmer: { phone, name, waId, text, optionId, audioId }.
// Meta may send the same one again, so waId is saved only once.
export async function receiveMessage(pool, { phone, name = null, waId = null, text = '', optionId = null, audioId = null, other = null }) {
  const shown = text || (audioId ? 'Voice note' : `Sent: ${other}`);
  const voiceTicket = await transaction(pool, async (db) => {
    const saved = await db.query(
      "INSERT INTO messages (phone, text, direction, status, wa_id) VALUES ($1, $2, 'in', 'received', $3) ON CONFLICT (wa_id) DO NOTHING RETURNING id",
      [phone, shown, waId]
    );
    if (saved.rowCount === 0) return null;

    // The lock makes two quick messages from one farmer wait for each other
    await db.query(
      'INSERT INTO bot_chats (phone, name) VALUES ($1, $2) ON CONFLICT (phone) DO UPDATE SET name = coalesce(excluded.name, bot_chats.name)',
      [phone, name]
    );
    const chat = (await db.query('SELECT * FROM bot_chats WHERE phone = $1 FOR UPDATE', [phone])).rows[0];
    if (text) {
      await answerFarmer(db, chat, { text, optionId });
      return null;
    }
    const ticketId = await askStaff(db, { phone, name: chat.name, note: `WhatsApp: ${shown}` });
    await sendReply(db, phone, 'आपका संदेश मिल गया है। हमारी टीम सुनकर आपको फोन करेगी।');
    return audioId ? ticketId : null;
  });

  // After the ticket is safe, because the download can be slow or fail
  if (voiceTicket) {
    const note = await saveVoiceNote(pool, audioId).then((link) => `Voice note: ${link}`, (err) => `The voice note could not be saved: ${err.message}`);
    await addNote(pool, voiceTicket, note);
  }
}
