// Send one test text through the SMS provider in server/.env, then follow it until the
// phone reports it delivered or failed (up to 2 minutes), so you see where it stopped.
// Usage: npm run sms:test -- 09171234567
import { smsFromEnv } from '../server/smsProvider.js'
import { explainSmsError } from '../src/api/sms.js'

const to = process.argv[2]
if (!/^09\d{9}$/.test(String(to ?? '').replace(/\D/g, ''))) {
  console.error('Usage: npm run sms:test -- 09171234567   (an 11-digit number starting with 09)')
  process.exit(1)
}
const send = smsFromEnv()
if (!send) {
  console.error('Texting is off. In server/.env set SMS_PROVIDER=semaphore and SEMAPHORE_API_KEY, or SMS_GATEWAY_URL/_USER/_PASSWORD for an Android phone.')
  process.exit(1)
}

let id
try {
  ;({ id } = (await send(to, 'Palaba test text: texting works.')) ?? {})
  console.log(`Accepted by ${send.target}${id ? ` (message ${id})` : ''}.`)
} catch (err) {
  console.error(`Not sent: ${err.message}`)
  process.exit(1)
}

if (!id || !send.status) {
  console.log(`Check that phone ${to} received it.`)
  process.exit(0)
}

// Follow it: Pending → Processed → Sent → Delivered (or Failed).
const MEANING = {
  Pending: 'waiting in the SMS app queue (the app may be asleep: keep it open, battery Unrestricted)',
  Processed: 'handed to the phone’s SMS system, not sent yet',
  Sent: 'sent by the SIM; waiting for the network’s delivery report',
  Delivered: 'DELIVERED to the handset',
  Failed: 'FAILED',
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let last = null
const until = Date.now() + 120_000
while (Date.now() < until) {
  let s
  try {
    s = await send.status(id)
  } catch (err) {
    console.log(`Could not read its status from the phone (${err.message}).`)
    break
  }
  if (s.state !== last) {
    console.log(`  ${new Date().toLocaleTimeString()}  ${s.state}: ${MEANING[s.state] ?? ''}${s.state === 'Failed' ? ` – ${explainSmsError(s.error)}` : ''}`)
    last = s.state
  }
  if (s.state === 'Delivered') process.exit(0)
  if (s.state === 'Failed') process.exit(1)
  await sleep(3000)
}
if (last === 'Sent') {
  console.log('Sent by the SIM, but no delivery report within 2 minutes. If the text never arrives, the network dropped it: check the SIM has load/promo for texts, and try another number or network (Globe vs Smart).')
} else if (last === 'Pending' || last === 'Processed') {
  console.log('Still on the phone after 2 minutes: open the SMS Gateway app, check it is running and the SIM has signal and load.')
}
process.exit(1)
