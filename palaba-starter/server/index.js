// Start the Palaba API:  npm run server
// Settings come from server/.env (copy server/.env.example).

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createApp } from './app.js'
import { createEngine } from './engine.js'
import { createLoginLimiter, createSessionStore } from './sessions.js'
import * as repo from './db/repository.js'
import { paymongoFromEnv } from './paymongo.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 3001)

const logger = {
  info: (...a) => console.log(new Date().toISOString(), ...a),
  error: (...a) => console.error(new Date().toISOString(), ...a),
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

  const paymongo = paymongoFromEnv()
  logger.info(paymongo.enabled ? `Online payment: PayMongo ${paymongo.live ? 'LIVE' : 'test mode'}` : 'Online payment: off (add PAYMONGO_SECRET_KEY and PAYMONGO_WEBHOOK_SECRET to server/.env)')
  const app = createApp({ engine, sessions: createSessionStore(repo.getPool()), limiter: createLoginLimiter(), logger, paymongo, publicUrl: process.env.PUBLIC_URL })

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
