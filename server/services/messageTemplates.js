// The Hindi messages. For real WhatsApp each one must also be approved by Meta, with the
// same name, language "hi" and named parameters ({{name}} there is {name} here).
// Meta does not allow a parameter at the very start or end of a text.
export const TEMPLATES = {
  request_received: 'नमस्ते {name} जी, आपका अनुरोध मिल गया है। बुकिंग नंबर: {booking_no}। हम जल्द ही फोन करेंगे।',
  booking_confirmed: 'नमस्ते {name} जी, आपकी {service} की बुकिंग पक्की है। कतार में आपका नंबर {position} है।',
  machine_scheduled: 'आपकी मशीन {date}, {time} बजे आएगी। ऑपरेटर: {operator} जी।',
  job_finished: 'काम पूरा: {quantity}, राशि ₹{amount}। कुछ गलत हो तो हमें फोन करें।',
  breakdown: 'नमस्ते {name} जी, मशीन खराब होने के कारण देरी है। नया समय जल्द बताएंगे।',
  payment_reminder: 'नमस्ते {name} जी, आपका ₹{due} बकाया है। बिल देखें: {link} धन्यवाद।',
  mechanic_alert: 'सूचना: {machine} खराब है। जगह: {village}। समस्या: {note}। कृपया जल्दी देखें।',
};

const SERVICES = {
  'Tractor with Rotavator': 'ट्रैक्टर और रोटावेटर',
  'Seed Drill': 'सीड ड्रिल',
  'Combine Harvester': 'कंबाइन हार्वेस्टर',
  'Small Tools': 'छोटे औजार',
};
const UNITS = { hour: 'घंटा', acre: 'एकड़', day: 'दिन', bigha: 'बीघा', hectare: 'हेक्टेयर' };

export const serviceHi = (name) => SERVICES[name] ?? name;
export const unitHi = (unit) => UNITS[unit] ?? unit;
export const rupees = (amount) => Math.round(amount).toLocaleString('en-IN');

// '2026-12-26' or a time, always by the clock in India
export const dayHi = (value) =>
  new Date(String(value).length === 10 ? `${value}T12:00:00+05:30` : value)
    .toLocaleDateString('hi-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long' });
export const timeHi = (value) =>
  new Date(value).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });

export const fill = (template, values) => TEMPLATES[template].replace(/\{(\w+)\}/g, (_, key) => values[key]);
