// Production texting: Semaphore (semaphore.co), a Philippine business (A2P) SMS
// provider. Texts come from a registered sender name (e.g. PALABA), and links
// are allowed for registered senders, so the tracking link goes back into the
// texts. (A regular SIM can't: networks drop person-to-person texts with links.)
//
// server/.env:
//   SMS_PROVIDER=semaphore
//   SEMAPHORE_API_KEY=...        Semaphore dashboard → Account → API (never in code or chat)
//   SEMAPHORE_SENDER_NAME=...    the approved sender name (optional; Semaphore's default otherwise)
//
// Semaphore's statuses: Pending / Queued → Sent, or Failed / Refunded. "Sent"
// means handed to the network; Semaphore reports no handset delivery, so Sent
// is the final good state.

const API = 'https://api.semaphore.co/api/v4/messages'

export function semaphoreFromEnv(env = process.env, { fetchImpl = fetch } = {}) {
  const apiKey = env.SEMAPHORE_API_KEY?.trim()
  if (!apiKey) return null
  const senderName = env.SEMAPHORE_SENDER_NAME?.trim()

  async function sendSms(to, message) {
    const body = new URLSearchParams({ apikey: apiKey, number: String(to).replace(/\D/g, ''), message })
    if (senderName) body.set('sendername', senderName)
    let res
    try {
      res = await fetchImpl(API, { method: 'POST', body, signal: AbortSignal.timeout(10_000) })
    } catch {
      throw new Error('Can’t reach Semaphore. Is this computer online?')
    }
    const json = await res.json().catch(() => null)
    const sent = Array.isArray(json) ? json[0] : json
    if (res.status === 401 || res.status === 403) throw new Error('Semaphore refused the API key.')
    // Never echo the request back: it holds the API key.
    if (!res.ok || !sent?.message_id) throw new Error(`Semaphore did not accept the text (HTTP ${res.status}).`)
    return { id: String(sent.message_id) }
  }

  /** Same shape as the Android gateway: { state: 'Pending'|'Sent'|'Failed', error? } */
  async function status(id) {
    const res = await fetchImpl(`${API}/${encodeURIComponent(id)}?apikey=${encodeURIComponent(apiKey)}`, { signal: AbortSignal.timeout(6_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    const m = Array.isArray(json) ? json[0] : json
    const s = String(m?.status ?? '').toLowerCase()
    if (s === 'sent' || s === 'success') return { state: 'Sent' }
    if (s === 'failed' || s === 'refunded') return { state: 'Failed', error: `Semaphore: ${m.status}` }
    return { state: 'Pending' }
  }

  sendSms.status = status
  sendSms.target = 'Semaphore' + (senderName ? ` (sender ${senderName})` : '')
  sendSms.allowsLinks = true // registered business sender
  sendSms.finalOnSent = true // no handset delivery reports
  return sendSms
}
