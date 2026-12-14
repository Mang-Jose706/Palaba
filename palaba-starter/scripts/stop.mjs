// Stop a running demo / server:  npm run stop
// Frees port 3001 (the Palaba server) and closes the Cloudflare tunnel, so
// "npm run demo" (or "npm run server" / "npm run lan") can start again.
// Windows only (uses netstat and taskkill).

import { execSync } from 'node:child_process'

const PORT = process.env.PORT ?? '3001'
const run = (cmd) => {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString()
  } catch {
    return ''
  }
}

// Which program is listening on the port? (last column of netstat = process id)
const pids = new Set(
  run('netstat -ano')
    .split('\n')
    .filter((l) => l.includes(`:${PORT} `) && l.includes('LISTENING'))
    .map((l) => l.trim().split(/\s+/).at(-1))
    .filter((pid) => pid && pid !== '0'),
)

for (const pid of pids) {
  run(`taskkill /PID ${pid} /T /F`) // /T also ends the programs it started
  console.log(`Stopped the Palaba server (process ${pid}) on port ${PORT}.`)
}
if (!pids.size) console.log(`Nothing was running on port ${PORT}.`)

if (run('tasklist /FI "IMAGENAME eq cloudflared.exe"').includes('cloudflared.exe')) {
  run('taskkill /IM cloudflared.exe /F')
  console.log('Closed the Cloudflare tunnel.')
}
