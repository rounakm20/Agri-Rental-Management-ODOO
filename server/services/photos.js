import multer from 'multer';
import { UserError } from './userError.js';

const PHOTO_ERROR = 'The photo must be JPG, PNG or WebP, up to 5 MB';
const readForm = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10, fieldSize: 10 * 1024 },
}).single('photo');

export const photoForm = (req, res, next) =>
  readForm(req, res, (err) => next(err && new UserError(400, err.code === 'LIMIT_FILE_SIZE' ? PHOTO_ERROR : 'Wrong input')));

// Looks at the file itself, because the name and type sent by the browser can be anything
function photoType(data) {
  if (data.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  throw new UserError(400, PHOTO_ERROR);
}

export const readPhoto = (data) => ({ type: photoType(data), data });
