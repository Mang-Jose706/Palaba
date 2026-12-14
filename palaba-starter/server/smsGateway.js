// Real SMS through an Android phone: the "SMS Gateway for Android" app
// (sms-gate.app, open source) sends each text from the phone's own SIM.
//
// server/.env:
//   SMS_GATEWAY_URL=http://192.168.1.23:8080     the app's Local Server address (same Wi-Fi as this computer)
//                  (or https://api.sms-gate.app/3rdparty/v1 for the app's Cloud Server mode)
//   SMS_GATEWAY_USER=...                          username shown in the app
//   SMS_GATEWAY_PASSWORD=...                      password shown in the app (never in code or chat)
// Empty URL = off: texts are recorded on the order but marked "Not sent".

/** 09171234567 → +639171234567 (the gateway wants international format). */
export function toInternational(mobile) {
  const digits = String(mobile ?? '').replace(/\D/g, '')
  if (/^09\d{9}$/.test(digits)) return `+63${digits.slice(1)}`
  if (/^639\d{9}$/.test(digits)) return `+${digits}`
  return `+${digits}`
}

export function androidGatewayFromEnv(env = process.env, { fetchImpl = fetch } = {}) {
  const base = env.SMS_GATEWAY_URL?.trim().replace(/\/+$/, '')
  if (!base) return null
  const auth = 'Basic ' + Buffer.from(`${env.SMS_GATEWAY_USER ?? ''}:${env.SMS_GATEWAY_PASSWORD ?? ''}`).toString('base64')

  async function post(body) {
    return fetchImpl(`${base}/message`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: auth },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
  }

  async function sendSms(to, text) {
    const phoneNumbers = [toInternational(to)]
    let res
    try {
      res = await post({ textMessage: { text }, phoneNumbers })
      // Older app versions take { message } instead of { textMessage }.
      if (res.status === 400) res = await post({ message: text, phoneNumbers })
    } catch (err) {
      throw new Error(err?.name === 'TimeoutError' ? 'The phone gateway did not answer. Is the phone on and on the same Wi-Fi?' : 'Can’t reach the phone gateway. Is the app running?')
    }
    if (res.status === 401) throw new Error('The phone gateway refused the username or password.')
    if (!res.ok) throw new Error(`The phone gateway did not accept the text (HTTP ${res.status}).`)
    const json = await res.json().catch(() => ({}))
    return { id: json?.id ?? null }
  }
  /** Where a text is now: { state: 'Pending'|'Processed'|'Sent'|'Delivered'|'Failed', error? } */
  async function status(id) {
    const res = await fetchImpl(`${base}/message/${encodeURIComponent(id)}`, { headers: { authorization: auth }, signal: AbortSignal.timeout(6_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const m = await res.json()
    const r = m?.recipients?.[0] ?? {}
    // The message state is the final word (a "Delivered" recipient can still end Failed).
    return { state: m?.state ?? r.state, error: r.error ?? m?.error ?? null }
  }

  sendSms.target = `the Android phone at ${base}`
  sendSms.allowsLinks = false // regular SIM: networks drop texts with links
  sendSms.status = status
  return sendSms
}
