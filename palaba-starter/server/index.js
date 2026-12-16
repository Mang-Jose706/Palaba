// Start the Palaba API:  npm run server
// Settings come from server/.env (copy server/.env.example).

import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createApp } from './app.js'
import { createEngine } from './engine.js'
import { createLoginLimiter, createSessionStore } from './sessions.js'
import * as repo from './db/repository.js'
import { paymongoFromEnv } from './paymongo.js'
import { createPaymentSimulator } from './paymentSimulator.js'
import { smsFromEnv } from './smsProvider.js'
import { maskLogArg } from '../src/utils/mask.js'
import { refreshTextStates, setSmsSender, setSmsStatusChecker, textsToFollow } from '../src/api/sms.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 3001)
// Links in customer texts need a full address. npm run demo / lan set it; otherwise this machine.
if (!process.env.PUBLIC_URL) process.env.PUBLIC_URL = `http://localhost:${PORT}`

// Every log line is masked: mobile numbers, emails, tokens, password hashes,
// tracking codes and secret fields never reach the log in full (src/utils/mask.js).
const logger = {
  info: (...a) => console.log(new Date().toISOString(), ...a.map(maskLogArg)),
  error: (...a) => console.error(new Date().toISOString(), ...a.map(maskLogArg)),
}

async function main() {
  const engine = createEngine(repo)
  try {
    for (const note of await repo.migrate()) logger.info(`Database upgrade: ${note}`)
    await engine.init()
  } catch (err) {
    logger.error(`Can't read the database "${repo.dbConfig().database}". Is MySQL running in XAMPP, and did you run "npm run db:setup"?`)
    logger.error(err.message)
    process.exit(1)
  }

  // Real PayMongo when its keys are set; otherwise the simulator if PAYMONGO_SIMULATOR=1.
  let paymongo = paymongoFromEnv()
  if (!paymongo.enabled && process.env.PAYMONGO_SIMULATOR === '1') {
    paymongo = createPaymentSimulator({ webhookUrl: () => `http://127.0.0.1:${PORT}/api/payments/webhook`, logger })
  }
  logger.info(
    paymongo.simulated
      ? 'Online payment: PAYMENT SIMULATOR (test only, no real money)'
      : paymongo.enabled
        ? `Online payment: PayMongo ${paymongo.live ? 'LIVE' : 'test mode'}`
        : 'Online payment: off (set PAYMONGO_SIMULATOR=1, or add PayMongo keys, in server/.env)',
  )
  // Customer texts: Semaphore in production, or an Android phone (see server/smsProvider.js).
  const sms = smsFromEnv()
  setSmsSender(sms)
  setSmsStatusChecker(sms?.status ?? null)
  // Follow texts the phone accepted until they are delivered or fail (every 10 s, only when some are on their way).
  if (sms) {
    let busy = false
    setInterval(async () => {
      if (busy || !textsToFollow(engine.data()).length) return
      busy = true
      try {
        const changed = await engine.transact(() => refreshTextStates())
        if (changed) logger.info(`[SMS] ${changed} text status update(s) from the phone`)
      } catch (err) {
        logger.error?.('[SMS] status check failed:', err.message)
      } finally {
        busy = false
      }
    }, 10_000).unref()
  }
  logger.info(sms ? `Texts: sent through ${sms.target}${sms.allowsLinks ? ' (tracking links included)' : ' (no links: networks drop texts with links from a regular SIM)'}` : 'Texts: OFF (set SMS_PROVIDER=semaphore with SEMAPHORE_API_KEY, or SMS_GATEWAY_URL for an Android phone, in server/.env). Texts are recorded as not sent.')
  // Login tokens are JWTs signed with JWT_SECRET (server/.env). Without one, a temporary
  // secret is made: everyone has to log in again after a restart.
  let jwtSecret = process.env.JWT_SECRET?.trim()
  if (!jwtSecret || jwtSecret.length < 32) {
    jwtSecret = crypto.randomBytes(48).toString('base64url')
    logger.info('Login tokens: JWT_SECRET is missing or too short in server/.env; using a temporary one (logins reset on restart)')
  }
  const app = createApp({ engine, sessions: createSessionStore(repo.getPool(), { secret: jwtSecret }), limiter: createLoginLimiter(), logger, paymongo, publicUrl: process.env.PUBLIC_URL })

  // After "npm run build", the same server also serves the app itself.
  const dist = path.resolve(here, '../dist')
  app.use(express.static(dist))
  app.get(/^\/(?!api\/).*/, (req, res, next) => res.sendFile(path.join(dist, 'index.html'), (err) => err && next()))

  app.listen(PORT, (err) => {
    // Express 5 calls back with the error when the port can't be opened.
    if (err) {
      logger.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use: is another Palaba server running? Close it first.` : err.message)
      process.exit(1)
    }
    const d = engine.data()
    logger.info(`Palaba API on http://localhost:${PORT}  (database "${repo.dbConfig().database}": ${d.orders.length} orders, ${d.customers.length} customers, ${d.staff.length + d.riders.length} accounts)`)
  })
}

main()
