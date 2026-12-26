import { randomBytes } from 'node:crypto';
import { addDays, todayInIndia } from './days.js';
import { publicLink, sendReply } from './messages.js';
import { dayHi, rupees, serviceHi, unitHi } from './messageTemplates.js';
import { saveRentRequest } from './saveRentRequest.js';
import { addNote, createTicket } from './tickets.js';

// The booking chat. Each step asks one thing and saves the answer in chat.data.
// A farmer who is already known skips name, village and, with a saved field, the land.

const GREETING = /^(hi+|hello|hey|hii+|start|menu|book|booking|namaste|namaskar|नमस्ते|नमस्कार|हाय|हेलो|बुक|बुकिंग|मशीन|राम राम)[\s!.।]*$/i;
const CANCEL = /^(cancel|stop|रद्द|रद्द करें|बंद)[\s!.।]*$/i;
const HELP = 'मशीन बुक करने के लिए "Hi" लिखें।';

const SERVICE_WORDS = {
  'Tractor with Rotavator': /tractor|rotavator|ट्रैक्टर|रोटावेटर|जुताई/i,
  'Seed Drill': /seed|drill|सीड|ड्रिल|बुवाई/i,
  'Combine Harvester': /harvest|combine|हार्वेस्ट|कंबाइन|कटाई/i,
  'Small Tools': /tool|spray|औजार|स्प्रे/i,
};
const UNIT_WORDS = { bigha: /b[ie]+gha|बीघा|बिघा/i, acre: /acre|एकड़|एकड/i, hectare: /hectare|हेक्टेयर|हेक्टर/i };

const plainDigits = (text) => text.replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d));

// A tapped button, its number (1, 2, 3) or its words
function pick(options, { optionId, text }) {
  if (optionId) return options.find((o) => o.id === optionId);
  return options[Number(text) - 1] ?? options.find((o) => o.title.toLowerCase() === text.toLowerCase());
}

function readDate(text, today) {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const local = /^(\d{1,2})[/.\- ](\d{1,2})(?:[/.\- ](\d{4}))?$/.exec(text);
  if (!iso && !local) return null;
  const [day, month] = iso ? [iso[3], iso[2]] : [local[1], local[2]];
  const make = (year) => {
    const value = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
  };
  const year = iso?.[1] ?? local?.[3];
  let value = make(year ?? today.slice(0, 4));
  if (!year && value && value < today) value = make(Number(today.slice(0, 4)) + 1); // '05/01' in December
  return value && value >= today && value <= addDays(today, 365) ? value : null;
}

const all = async (db, sql, values) => (await db.query(sql, values)).rows;
const services = (db) => all(db, 'SELECT id, name, price, price_per FROM services ORDER BY id');
const districts = async (db) =>
  (await all(db, "SELECT DISTINCT district, district <> 'Indore' AS later FROM land_units ORDER BY later, district")).map((r) => r.district);
const fields = (db, farmerId) =>
  all(
    db,
    `SELECT * FROM (SELECT DISTINCT ON (name, district, unit, amount) id, name, acres FROM fields
                    WHERE farmer_id = $1 ORDER BY name, district, unit, amount, id DESC) f
     ORDER BY id DESC LIMIT 8`,
    [farmerId]
  );
const isTool = (data) => data.service.price_per === 'day';

// question(db, data) gives { text, options }. answer(...) gives what to add to data, or null if not understood.
const STEPS = {
  machine: {
    async question(db) {
      const options = (await services(db)).map((s) => ({
        id: `service:${s.id}`, title: serviceHi(s.name), description: `₹${rupees(s.price)} / ${unitHi(s.price_per)}`,
      }));
      return { text: 'नमस्ते! धरती एग्री रेंटल्स में स्वागत है। कौन सी मशीन चाहिए?', options };
    },
    async answer(db, data, message, options) {
      const list = await services(db);
      const id = pick(options, message)?.id;
      const service = list.find((s) => `service:${s.id}` === id) ?? list.find((s) => SERVICE_WORDS[s.name]?.test(message.text));
      return service ? { service } : null;
    },
  },
  name: {
    question: () => ({ text: 'आपका पूरा नाम लिखें।' }),
    answer: (db, data, { text }) => (/\p{L}{2,}/u.test(text) && text.length <= 100 ? { name: text } : null),
  },
  village: {
    question: () => ({ text: 'आपके गांव का नाम लिखें।' }),
    answer: (db, data, { text }) => (/\p{L}{2,}/u.test(text) && text.length <= 100 ? { village: text } : null),
  },
  field: {
    async question(db, data) {
      const saved = (await fields(db, data.farmer_id)).map((f) => ({ id: `field:${f.id}`, title: f.name, description: `${f.acres} एकड़` }));
      return { text: 'किस खेत के लिए?', options: [...saved, { id: 'field:new', title: 'नया खेत' }] };
    },
    async answer(db, data, message, options) {
      const id = pick(options, message)?.id;
      if (id === 'field:new') return { new_field: true };
      const field = (await fields(db, data.farmer_id)).find((f) => `field:${f.id}` === id);
      return field ? { field } : null;
    },
  },
  district: {
    async question(db) {
      return { text: 'खेत किस जिले में है?', options: (await districts(db)).slice(0, 10).map((d) => ({ id: `district:${d}`, title: d })) };
    },
    answer: (db, data, message, options) => {
      const id = pick(options, message)?.id;
      return id ? { district: id.slice('district:'.length) } : null;
    },
  },
  land: {
    question: () => ({ text: 'जमीन कितनी है? जैसे: 5 बीघा या 3 एकड़' }),
    async answer(db, data, { text }) {
      const amount = Number(/\d+(\.\d+)?/.exec(text)?.[0]);
      const unit = Object.keys(UNIT_WORDS).find((u) => UNIT_WORDS[u].test(text));
      if (!unit || !(amount > 0) || amount > 10000) return null;
      const [land] = await all(
        db, 'SELECT round($3::numeric * acres_per_unit, 2) AS acres FROM land_units WHERE district = $1 AND unit = $2',
        [data.district, unit, amount]
      );
      return land ? { land: { district: data.district, unit, amount, acres: land.acres } } : null;
    },
  },
  days: {
    question: () => ({ text: 'कितने दिन के लिए चाहिए? सिर्फ संख्या लिखें, जैसे: 2' }),
    answer: (db, data, { text }) => {
      const days = Number(/^\d+/.exec(text)?.[0]);
      return days >= 1 && days <= 365 ? { days } : null;
    },
  },
  date: {
    question: () => {
      const today = todayInIndia();
      const options = ['आज', 'कल', 'परसों'].map((title, i) => ({ id: `date:${addDays(today, i)}`, title }));
      return { text: 'कब चाहिए? नीचे चुनें या तारीख लिखें, जैसे: 28/12', options };
    },
    answer: (db, data, message, options) => {
      const text = pick(options, message)?.id.slice('date:'.length) ?? message.text;
      const wanted_on = readDate(text, todayInIndia());
      return wanted_on ? { wanted_on } : null;
    },
  },
  confirm: {
    question: (db, data) => ({
      text: `${summary(data)}\n\nबुकिंग का अनुरोध भेजें?`,
      options: [{ id: 'yes', title: 'हां, भेजें' }, { id: 'no', title: 'नहीं, रद्द करें' }],
    }),
    answer: (db, data, message, options) => {
      const id = pick(options, message)?.id ?? (/^(yes|y|ok|haan?|हां|हाँ|जी|जी हां)[\s!.।]*$/i.test(message.text) ? 'yes' : null)
        ?? (/^(no|n|nahi|नहीं)[\s!.।]*$/i.test(message.text) ? 'no' : null);
      return id ? { sure: id === 'yes' } : null;
    },
  },
};

function summary({ service, field, land, days, wanted_on: day, village }) {
  const acres = field?.acres ?? land?.acres;
  const money = {
    day: () => `अनुमानित किराया: ₹${rupees(service.price * days)}, साथ में ₹1,000 जमा (वापस मिलेगा)`,
    acre: () => `अनुमानित किराया: ₹${rupees(service.price * acres)}`,
    hour: () => `किराया: ₹${rupees(service.price)} प्रति घंटा, कुल मीटर से बनेगा`,
  }[service.price_per]();
  const size = service.price_per === 'day' ? `${days} दिन` : `${field ? `${field.name}, ` : ''}${acres} एकड़`;
  return `${serviceHi(service.name)}\nगांव: ${village}\n${size}\nतारीख: ${dayHi(day)}\n${money}`;
}

function nextStep(data) {
  if (!data.service) return 'machine';
  if (!data.name) return 'name';
  if (!data.village) return 'village';
  if (isTool(data)) {
    if (!data.days) return 'days';
  } else if (!data.field && !data.land) {
    if (data.has_fields && !data.new_field) return 'field';
    return data.district ? 'land' : 'district';
  }
  return data.wanted_on ? 'confirm' : 'date';
}

async function ask(db, chat, before = '') {
  const step = nextStep(chat.data);
  const { text, options } = await STEPS[step].question(db, chat.data);
  await sendReply(db, chat.phone, before + text, options);
  await db.query('UPDATE bot_chats SET step = $2, data = $3, options = $4, misses = $5, updated_at = now() WHERE phone = $1', [
    chat.phone, step, chat.data, JSON.stringify(options ?? []), chat.misses,
  ]);
}

const endChat = (db, phone) =>
  db.query("UPDATE bot_chats SET step = NULL, data = '{}', options = '[]', misses = 0, updated_at = now() WHERE phone = $1", [phone]);

async function startChat(db, phone) {
  const [farmer] = await all(db, 'SELECT id, name, village, EXISTS (SELECT 1 FROM fields WHERE farmer_id = f.id) AS has_fields FROM farmers f WHERE phone = $1', [phone]);
  const data = farmer ? { farmer_id: farmer.id, name: farmer.name, village: farmer.village, has_fields: farmer.has_fields } : {};
  await ask(db, { phone, data, misses: 0 });
}

// What the bot cannot answer goes to staff, today. More messages join the same open ticket.
export async function askStaff(db, { phone, name, note }) {
  const [open] = await all(db, "SELECT id FROM tickets WHERE phone = $1 AND source = 'whatsapp' AND status = 'open' ORDER BY id DESC LIMIT 1", [phone]);
  if (open) {
    await db.query('UPDATE tickets SET follow_up_on = $2 WHERE id = $1', [open.id, todayInIndia()]);
    await addNote(db, open.id, note);
    return open.id;
  }
  const [farmer] = await all(db, 'SELECT id FROM farmers WHERE phone = $1', [phone]);
  const id = await createTicket(db, { phone, name, farmerId: farmer?.id ?? null, reason: 'booking', source: 'whatsapp', followUpOn: todayInIndia() });
  await addNote(db, id, note);
  return id;
}

async function saveBooking(db, phone, data) {
  const booking = await saveRentRequest(db, {
    source: 'whatsapp', name: data.name, phone, village: data.village, crop: '', note: '',
    service_id: data.service.id, service_name: data.service.name, price: data.service.price,
    wanted_on: data.wanted_on, days: isTool(data) ? data.days : null,
    field_id: data.field?.id ?? null, ...(data.land ?? { acres: null }),
    user_id: null, track_token: randomBytes(16).toString('base64url'),
  });
  await sendReply(
    db, phone,
    `धन्यवाद ${data.name} जी, आपका अनुरोध मिल गया है। बुकिंग नंबर: ${booking.booking_no}। हम जल्द ही फोन करके पक्का करेंगे।\n\nबुकिंग यहां देखें: ${publicLink(`/track/${booking.track_token}`)}`
  );
}

// message: { text, optionId }. chat is the locked row of bot_chats.
export async function answerFarmer(db, chat, { text: typed = '', optionId = null }) {
  const { phone } = chat;
  const text = plainDigits(typed.trim());
  const active = chat.step && Date.now() - chat.updated_at.getTime() < 6 * 60 * 60 * 1000;

  if (GREETING.test(text)) return startChat(db, phone);
  if (active && CANCEL.test(text)) {
    await endChat(db, phone);
    return sendReply(db, phone, `ठीक है, रद्द कर दिया। ${HELP}`);
  }
  if (!active) {
    await endChat(db, phone);
    await askStaff(db, { phone, name: chat.name, note: `WhatsApp: ${typed.trim()}` });
    return sendReply(db, phone, `आपका संदेश हमारी टीम को मिल गया है, वे आपसे बात करेंगे। ${HELP}`);
  }

  const added = await STEPS[chat.step].answer(db, chat.data, { text, optionId }, chat.options);
  if (!added) {
    if (chat.misses >= 1) {
      await endChat(db, phone);
      await askStaff(db, { phone, name: chat.name, note: `WhatsApp, stuck while booking (${chat.step}): ${typed.trim()}` });
      return sendReply(db, phone, `कोई बात नहीं, हमारी टीम आपको फोन करके बुकिंग कर देगी। फिर से शुरू करने के लिए "Hi" लिखें।`);
    }
    return ask(db, { ...chat, misses: chat.misses + 1 }, 'माफ कीजिए, समझ नहीं आया।\n\n');
  }
  const data = { ...chat.data, ...added };
  if (chat.step === 'confirm') {
    await endChat(db, phone);
    return data.sure ? saveBooking(db, phone, data) : sendReply(db, phone, `ठीक है, रद्द कर दिया। ${HELP}`);
  }
  return ask(db, { ...chat, data, misses: 0 });
}
