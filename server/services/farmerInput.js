import { z } from 'zod';

// '+91 98260 12345' and '098260 12345' both become '9826012345'
const cleanPhone = (value) => value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');

export const requiredText = (error) => z.string({ error }).trim().min(1, { error }).max(100, { error });

// Hindi and English letters, spaces, dots, hyphens and apostrophes. No digits.
const NAME = /^\p{L}[\p{L}\p{M}\u200c\u200d .'’-]*$/u;
export const NAME_MAX = 50;
export const isName = (text) => text.length >= 2 && text.length <= NAME_MAX && NAME.test(text);

const nameError = `Name must be 2 to ${NAME_MAX} letters, without numbers`;
export const personName = (missing) =>
  z.string({ error: missing }).trim().min(1, { error: missing })
    .transform((text) => text.replace(/\s+/g, ' '))
    .refine(isName, { error: nameError });

// Village, tehsil and district. Some names have a number in them.
const place = (error) => z.string({ error }).trim().min(2, { error }).max(60, { error }).regex(/\p{L}/u, { error });

// The rent form and the signup form check these the same way
export const farmerInput = {
  name: personName('Please enter your name'),
  phone: z.string({ error: 'Enter a 10-digit phone number' })
    .transform(cleanPhone)
    .pipe(z.string().regex(/^[6-9]\d{9}$/, { error: 'Enter a 10-digit mobile number that starts with 6, 7, 8 or 9' })),
  village: place('Please enter your village'),
};

const lineInput = z.string().trim().max(120, { error: 'House or landmark can have up to 120 letters' }).default('');
const pincode = z.string({ error: 'Enter the 6-digit PIN code of your area' }).trim()
  .regex(/^[1-9]\d{5}$/, { error: 'Enter the 6-digit PIN code of your area' });

// On the website the full address is needed
export const addressInput = {
  address_line: lineInput,
  tehsil: place('Please enter your tehsil'),
  district: place('Please choose your district'),
  pincode,
};

// On the phone the farmer may not know everything, so staff can leave parts empty
const orEmpty = (schema) => z.union([z.literal(''), schema]).default('');
export const partAddressInput = {
  address_line: lineInput,
  tehsil: orEmpty(addressInput.tehsil),
  district: orEmpty(addressInput.district),
  pincode: orEmpty(pincode),
};
