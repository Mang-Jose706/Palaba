// Real SMS through Semaphore (semaphore.co, a Philippine SMS gateway).
// Off unless SEMAPHORE_API_KEY is set in server/.env; then every customer text
// in the outbox is also sent to the customer's phone.
//   SEMAPHORE_API_KEY=...        from the Semaphore dashboard (never in code or chat)
//   SEMAPHORE_SENDER_NAME=...    optional, an approved sender name

const URL = 'https://api.semaphore.co/api/v4/messages'

export function semaphoreFromEnv(env = process.env, { fetchImpl = fetch } = {}) {
  const apiKey = env.SEMAPHORE_API_KEY?.trim()
  if (!apiKey) return null
  const senderName = env.SEMAPHORE_SENDER_NAME?.trim()
  return async function sendSms(to, message) {
    const body = new URLSearchParams({ apikey: apiKey, number: String(to).replace(/\D/g, ''), message })
    if (senderName) body.set('sendername', senderName)
    const res = await fetchImpl(URL, { method: 'POST', body, signal: AbortSignal.timeout(10_000) })
    const json = await res.json().catch(() => null)
    if (!res.ok || !Array.isArray(json) || !json[0]?.message_id) {
      // Never echo the request (it holds the API key).
      throw new Error(`Semaphore did not accept the text (HTTP ${res.status})`)
    }
    return { id: json[0].message_id }
  }
}
