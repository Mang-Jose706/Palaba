// Which SMS sender the server uses (server/.env):
//   SMS_PROVIDER=semaphore → Semaphore, the production choice (links allowed)
//   SMS_PROVIDER=android, or SMS_GATEWAY_URL set → an Android phone (demo / no business registration; no links)
//   neither → texting off: texts are recorded as "Not sent"
import { semaphoreFromEnv } from './semaphore.js'
import { androidGatewayFromEnv } from './smsGateway.js'

export function smsFromEnv(env = process.env) {
  const provider = env.SMS_PROVIDER?.trim().toLowerCase()
  if (provider === 'semaphore') return semaphoreFromEnv(env)
  if (provider === 'android' || (!provider && env.SMS_GATEWAY_URL)) return androidGatewayFromEnv(env)
  return null
}
