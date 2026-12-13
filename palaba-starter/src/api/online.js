/** Online payment is available: real PayMongo keys, or the payment simulator. Never in the browser-only mock. */
export function onlinePaymentsEnabled() {
  const env = globalThis.process?.env ?? {}
  return Boolean(env.PAYMONGO_SECRET_KEY && env.PAYMONGO_WEBHOOK_SECRET) || env.PAYMONGO_SIMULATOR === '1'
}

/** 'paymongo' or 'simulator' (for the wording on the tracking page). */
export function onlineGateway() {
  const env = globalThis.process?.env ?? {}
  return env.PAYMONGO_SECRET_KEY && env.PAYMONGO_WEBHOOK_SECRET ? 'paymongo' : 'simulator'
}
