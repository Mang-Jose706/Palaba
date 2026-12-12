// Backup demo without the internet:  npm run lan
//
// Serves the app + API from this laptop on port 3001 and prints the address
// that phones on the SAME Wi-Fi or hotspot can open. No tunnel, no internet.
//   - Works: logins, orders, rider trips, payments, tracking page, QR codes.
//   - Phones can't share GPS over plain http (browsers allow it only on https
//     or on the laptop itself at http://localhost:3001).
// Skip the build with --no-build. Ctrl+C stops it.

import { spawn, spawnSync } from 'node:child_process'
import os from 'node:os'

const PORT = process.env.PORT ?? '3001'

// This laptop's addresses on the local network (Wi-Fi, hotspot, cable).
const addresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((a) => a && a.family === 'IPv4' && !a.internal)
  .map((a) => a.address)

if (!addresses.length) {
  console.error('This laptop is not on any network. Connect to the Wi-Fi or a phone hotspot first.')
  process.exit(1)
}

const base = `http://${addresses[0]}:${PORT}`

if (!process.argv.includes('--no-build')) {
  console.log('Building the app…')
  const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true })
  if (build.status !== 0) process.exit(build.status ?? 1)
}

const server = spawn(process.execPath, ['--env-file-if-exists=server/.env', 'server/index.js'], {
  stdio: 'inherit',
  env: { ...process.env, PUBLIC_URL: base, PORT },
})
server.on('exit', (code) => process.exit(code ?? 0))
process.on('SIGINT', () => server.kill())

const line = '─'.repeat(64)
console.log(`\n${line}\n  Palaba on the local network (no internet needed)\n
  Laptop:         http://localhost:${PORT}  (GPS works here)
  Phones on the same Wi-Fi / hotspot:
${addresses.map((a) => `                  http://${a}:${PORT}`).join('\n')}\n
  Owner / staff:  ${base}/login
  Riders:         ${base}/rider/login   (no GPS on phones over http)\n
  If phones can't open it: when Windows asks, allow Node.js on Private networks.
  Keep this window open. Ctrl+C stops it.\n${line}\n`)
