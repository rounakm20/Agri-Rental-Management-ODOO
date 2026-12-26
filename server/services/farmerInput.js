import { z } from 'zod';

// '+91 98260 12345' and '098260 12345' both become '9826012345'
const cleanPhone = (value) => value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');

export const requiredText = (error) => z.string({ error }).trim().min(1, { error }).max(100, { error });

// The rent form and the signup form check these the same way
export const farmerInput = {
  name: requiredText('Please enter your name'),
  phone: z.string({ error: 'Enter a 10-digit phone number' })
    .transform(cleanPhone)
    .pipe(z.string().regex(/^\d{10}$/, { error: 'Enter a 10-digit phone number' })),
  village: requiredText('Please enter your village'),
};
