// Last resort when the owner can't log in AND can't get the texted code
// (lost phone, changed number):   npm run reset-owner-password
//
// Run it on the computer that runs the Palaba server, with the server
// STOPPED. Only someone with access to that computer can run it, which is
// the proof of ownership. It shows the owner's username and mobile number,
// sets a new password, and signs the owner out on every device. The owner can
// change it afterwards in Settings → Staff → Edit (their own account).

import crypto from 'node:crypto'
import mysql from 'mysql2/promise'
import { dbConfig } from './repository.js'
import { hashPassword } from '../../src/api/passwords.js'

const PORT = process.env.PORT ?? '3001'

// No 0/O or 1/l/I, so it can be read out and typed without mistakes.
function newPassword(length = 10) {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.randomBytes(length), (b) => letters[b % letters.length]).join('')
}

async function serverIsRunning() {
  try {
    const res = await fetch(`http://localhost:${PORT}/api/health`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

async function main() {
  // The running server keeps accounts in memory: a change made behind its back would not take effect.
  if (await serverIsRunning()) {
    console.error(`The Palaba server is running on port ${PORT}. Stop it first (Ctrl+C in its window), then run this again.`)
    process.exit(1)
  }

  const db = await mysql.createConnection({ ...dbConfig(), timezone: 'Z' })
  try {
    const [owners] = await db.query("SELECT id, name, username, mobile FROM users WHERE role = 'owner'")
    if (!owners.length) {
      console.log('This shop has no owner account yet. Open the app and create it at /signup.')
      return
    }
    const owner = owners[0]
    const temp = newPassword()
    await db.query('UPDATE users SET password_hash = ?, reset_code = NULL, reset_expires_at = NULL, reset_tries = NULL WHERE id = ?', [
      hashPassword(temp),
      owner.id,
    ])
    await db.query('DELETE FROM sessions WHERE user_id = ?', [owner.id])
    const m = String(owner.mobile)
    console.log(`
Owner account reset
  Name:                ${owner.name}
  Username:            ${owner.username}
  Mobile number:       ${m.slice(0, 4)} ${m.slice(4, 7)} ${m.slice(7)}
  New password:        ${temp}

Start the server again and log in with the username or mobile number and this
password. To choose a different one: Settings → Staff → Edit your account.
The owner was signed out on every device.
`)
  } finally {
    await db.end()
  }
}

main().catch((err) => {
  console.error(`Reset failed: ${err.message}`)
  if (['ECONNREFUSED', 'ER_ACCESS_DENIED_ERROR'].includes(err.code)) console.error('Is MySQL running in the XAMPP Control Panel? Check server/.env.')
  process.exit(1)
})
