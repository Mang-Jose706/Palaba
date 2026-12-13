/** Online payment (PayMongo) is set up on this server. Never true in the browser-only mock. */
export function onlinePaymentsEnabled() {
  const env = globalThis.process?.env ?? {}
  return Boolean(env.PAYMONGO_SECRET_KEY && env.PAYMONGO_WEBHOOK_SECRET)
}
