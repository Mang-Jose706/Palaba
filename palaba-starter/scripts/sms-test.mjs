// Send one test text through the Android phone gateway in server/.env.
// Usage: npm run sms:test -- 09171234567
import { smsFromEnv } from '../server/smsProvider.js'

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
try {
  await send(to, 'Palaba test text: texting works.')
  console.log(`Sent to ${to} through ${send.target}. Check that phone.`)
} catch (err) {
  console.error(`Not sent: ${err.message}`)
  process.exit(1)
}
