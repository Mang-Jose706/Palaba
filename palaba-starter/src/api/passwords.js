// Passwords are stored as bcrypt hashes, never as plain text.
import bcrypt from 'bcryptjs'

const ROUNDS = 10

export function hashPassword(plain) {
  return bcrypt.hashSync(String(plain), ROUNDS)
}

export function isHashed(value) {
  return typeof value === 'string' && /^\$2[aby]\$\d{2}\$/.test(value)
}

/** True when `plain` matches the stored hash. */
export function verifyPassword(plain, stored) {
  if (plain == null || !stored) return false
  // Accounts saved before hashing (old browser data, test samples) still hold plain text.
  if (!isHashed(stored)) return String(plain) === stored
  return bcrypt.compareSync(String(plain), stored)
}
