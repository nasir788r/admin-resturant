import bcrypt from 'bcryptjs';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const keyLength = 64;
const cost = 16384;
const blockSize = 8;
const parallelization = 1;
const maxMemory = 64 * 1024 * 1024;

export const validatePassword = (password) => {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128 || password.includes('\0')) {
    const error = new Error('Passwords must contain between 12 and 128 characters.');
    error.status = 400;
    throw error;
  }
};

export const hashPassword = async (password) => {
  validatePassword(password);
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, keyLength, {
    N: cost,
    r: blockSize,
    p: parallelization,
    maxmem: maxMemory,
  });
  return `scrypt$${cost}$${blockSize}$${parallelization}$${salt.toString('base64url')}$${key.toString('base64url')}`;
};

export const needsPasswordRehash = (encoded) =>
  typeof encoded === 'string' && /^\$2[aby]\$\d\d\$/.test(encoded);

export const verifyPassword = async (password, encoded) => {
  if (typeof password !== 'string' || typeof encoded !== 'string') return false;
  if (needsPasswordRehash(encoded)) {
    try {
      return await bcrypt.compare(password, encoded);
    } catch {
      return false;
    }
  }
  const [algorithm, n, r, p, saltValue, keyValue, extra] = encoded.split('$');
  if (
    algorithm !== 'scrypt' ||
    Number(n) !== cost ||
    Number(r) !== blockSize ||
    Number(p) !== parallelization ||
    !saltValue ||
    !keyValue ||
    extra !== undefined
  ) return false;

  let salt;
  let expected;
  try {
    salt = Buffer.from(saltValue, 'base64url');
    expected = Buffer.from(keyValue, 'base64url');
  } catch {
    return false;
  }
  if (salt.length !== 16 || expected.length !== keyLength) return false;
  const actual = await scryptAsync(password, salt, keyLength, {
    N: cost,
    r: blockSize,
    p: parallelization,
    maxmem: maxMemory,
  });
  return timingSafeEqual(expected, actual);
};
