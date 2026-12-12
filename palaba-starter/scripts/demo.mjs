// Demo over the internet:  npm run demo
//
// 1. builds the app (skip with --no-build)
// 2. opens a Cloudflare quick tunnel → a public https://….trycloudflare.com address
// 3. starts the API server (app + API on one port) with PUBLIC_URL = that address,
//    so tracking links and claim-slip QR codes point to it
// Ctrl+C stops both. The address changes every run.
//
// Needs MySQL running in XAMPP and cloudflared: set CLOUDFLARED in server/.env to
// its path, or put cloudflared on the PATH.

import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const PORT = process.env.PORT ?? '3001'
const CANDIDATES = [process.env.CLOUDFLARED, 'C:/IPT/tools/cloudflared/cloudflared.exe', 'cloudflared'].filter(Boolean)
const cloudflared = CANDIDATES.find((p) => p === 'cloudflared' || existsSync(p))

if (!process.argv.includes('--no-build')) {
  console.log('Building the app…')
  const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true })
  if (build.status !== 0) process.exit(build.status ?? 1)
}

console.log('Opening the tunnel…')
const tunnel = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] })
tunnel.on('error', () => {
  console.error('cloudflared not found. Set CLOUDFLARED=<path to cloudflared.exe> in server/.env.')
  process.exit(1)
})

let server = null
function stop() {
  server?.kill()
  tunnel.kill()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

const timer = setTimeout(() => {
  console.error('No tunnel address after 45 s. Check the internet connection and try again.')
  stop()
}, 45_000)

let buffer = ''
function onOutput(chunk) {
  if (server) return
  buffer += chunk
  const url = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0]
  if (!url) return
  clearTimeout(timer)
  server = spawn(process.execPath, ['--env-file-if-exists=server/.env', 'server/index.js'], {
    stdio: 'inherit',
    env: { ...process.env, PUBLIC_URL: url, PORT },
  })
  server.on('exit', (code) => {
    console.log(`Server stopped (${code}).`)
    tunnel.kill()
    process.exit(code ?? 0)
  })
  const line = '─'.repeat(64)
  console.log(`\n${line}\n  Palaba is online:  ${url}\n\n  Owner / staff:  ${url}/login\n  Riders:         ${url}/rider/login\n  Customers:      scan the QR code on a claim slip\n\n  Keep this window open. Ctrl+C stops the demo.\n${line}\n`)
}
tunnel.stdout.on('data', (d) => onOutput(String(d)))
tunnel.stderr.on('data', (d) => onOutput(String(d)))
