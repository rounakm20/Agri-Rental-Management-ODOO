import { z } from 'zod';
import { UserError } from './userError.js';

// Checks what the browser sent. The first mistake becomes a 400 with its message.
export function readInput(schema, value) {
  const input = schema.safeParse(value ?? {});
  if (!input.success) throw new UserError(400, input.error.issues[0].message);
  return input.data;
}

// An id from the address, such as /tickets/12
export function readId(value, notFound) {
  const id = z.coerce.number().pipe(z.int32().positive()).safeParse(value);
  if (!id.success) throw new UserError(404, notFound);
  return id.data;
}
