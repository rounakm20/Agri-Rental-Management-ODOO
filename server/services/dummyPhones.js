// The phone numbers of all made-up customers, see db/seedDummyRecords.js.
// They could belong to real people, so WhatsApp never sends anything to them.
export const FIRST_PHONE = '9000000101';
export const LAST_PHONE = '9000000199';
export const isDummyPhone = (phone) => phone >= FIRST_PHONE && phone <= LAST_PHONE;
