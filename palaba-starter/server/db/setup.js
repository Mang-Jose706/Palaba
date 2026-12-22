// Create the Palaba database and its tables:   npm run db:setup
//   --reset    drop every table first (deletes ALL shop data)
//   --sample   fill an empty database with the sample shop used by the tests
//
// Uses DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME from server/.env.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { dbConfig, migrate, saveChanges } from './repository.js'
import { hashPassword, isHashed } from '../../src/api/passwords.js'
import mockData from '../../src/data/mock.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = new Set(process.argv.slice(2))
const TABLES = ['expenses', 'machine_log', 'machines', 'supply_log', 'supplies', 'rider_locations', 'rider_calls', 'trip_issues', 'order_texts', 'order_bulky_items', 'order_items', 'order_status_history', 'payments', 'cash_turnovers', 'orders', 'customers', 'sessions', 'users', 'service_prices', 'bulky_items', 'settings']

const empty = { settings: {}, staff: [], riders: [], customers: [], orders: [], supplies: [], supplyLog: [], machines: [], machineLog: [], expenses: [] }

async function main() {
  const { database, ...server } = dbConfig()
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error('DB_NAME: letters, numbers and _ only')

  const admin = await mysql.createConnection(server)
  await admin.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await admin.end()

  const db = mysql.createPool({ ...server, database, timezone: 'Z', dateStrings: true, decimalNumbers: true, multipleStatements: true })
  try {
    if (args.has('--reset')) {
      await db.query(`SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS ${TABLES.map((t) => `\`${t}\``).join(', ')}; SET FOREIGN_KEY_CHECKS = 1;`)
      console.log('Dropped all tables.')
    }
    const hadBulkyTable = (await db.query("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bulky_items'"))[0].length > 0
    await db.query(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'))
    for (const note of await migrate(db, { hadBulkyTable })) console.log(`Upgrade: ${note}`)
    console.log(`Tables ready in database "${database}".`)

    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM settings')
    if (n === 0) {
      let seed = structuredClone(mockData)
      if (args.has('--sample')) {
        seed = structuredClone((await import('../../src/test/sampleData.js')).default)
        for (const u of [...seed.staff, ...seed.riders]) if (!isHashed(u.password)) u.password = hashPassword(u.password)
      }
      await saveChanges(empty, seed, db)
      console.log(args.has('--sample') ? 'Filled with the sample shop.' : 'Saved the default settings (empty shop: create the owner account at /signup).')
    } else {
      console.log('Existing data kept.')
    }
  } finally {
    await db.end()
  }
}

main().catch((err) => {
  console.error(`Database setup failed: ${err.message}`)
  if (process.env.DEBUG) console.error(err)
  if (['ECONNREFUSED', 'ER_ACCESS_DENIED_ERROR'].includes(err.code)) console.error('Is MySQL running in the XAMPP Control Panel? Check server/.env.')
  process.exit(1)
})
