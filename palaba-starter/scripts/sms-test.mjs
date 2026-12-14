// Send one test text through the Android phone gateway in server/.env.
// Usage: npm run sms:test -- 09171234567
import { androidGatewayFromEnv } from '../server/smsGateway.js'

const to = process.argv[2]
if (!/^09\d{9}$/.test(String(to ?? '').replace(/\D/g, ''))) {
  console.error('Usage: npm run sms:test -- 09171234567   (an 11-digit number starting with 09)')
  process.exit(1)
}
const send = androidGatewayFromEnv()
if (!send) {
  console.error('No SMS phone set up. Fill in SMS_GATEWAY_URL, SMS_GATEWAY_USER and SMS_GATEWAY_PASSWORD in server/.env.')
  process.exit(1)
}
try {
  await send(to, 'Palaba test text: your SMS phone gateway works.')
  console.log(`Sent to ${to} through ${send.target}. Check that phone.`)
} catch (err) {
  console.error(`Not sent: ${err.message}`)
  process.exit(1)
}
