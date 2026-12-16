import { describe, expect, it } from 'vitest'
import { maskLogArg, maskMobile, maskText } from './mask.js'

describe('data masking in logs', () => {
  it('mobile numbers keep only the first 4 and last 4 digits', () => {
    expect(maskMobile('09171234501')).toBe('0917***4501')
    expect(maskText('to 0917 123 4501 and +639181110001')).toBe('to 0917***4501 and 6391***0001')
  })

  it('emails, tokens, password hashes and secret fields are hidden', () => {
    expect(maskText('owner juan.delacruz@mail.com')).toBe('owner j***@mail.com')
    expect(maskText('Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1LTAxIn0.abc-DEF_123')).toBe('Bearer [token]')
    expect(maskText('hash $2b$10$abcdefghijklmnopqrstuvABCDEFGHIJKLMNOPQRSTUVWXYZ01234')).toBe('hash [hash]')
    expect(maskText('{"username":"ana","password":"palaba123"}')).toBe('{"username":"ana","password":"***"}')
    expect(maskText('apikey=sk_live_123&number=1')).toBe('apikey=***&number=1')
  })

  it('tracking codes in URLs keep 2 characters; other routes are untouched', () => {
    expect(maskText('GET /api/track/k7m2qx 200 3ms')).toBe('GET /api/track/k7**** 200 3ms')
    expect(maskText('PUT /api/track/k7m2qx/pin 200')).toBe('PUT /api/track/k7****/pin 200')
    expect(maskText('Track: https://palaba.example/t/x7k2mq')).toBe('Track: https://palaba.example/t/x7****')
    expect(maskText('POST /api/track/find 200')).toBe('POST /api/track/find 200')
    expect(maskText('GET /api/customers/by-mobile/09171234501 200')).toBe('GET /api/customers/by-mobile/0917***4501 200')
  })

  it('errors keep their message, with the database details masked', () => {
    const err = Object.assign(new Error("Duplicate entry '09171234501' for key 'mobile'"), { sqlMessage: "Duplicate entry '09171234501'" })
    const out = maskLogArg(err)
    expect(out).toContain("Duplicate entry '0917***4501'")
    expect(out).not.toContain('09171234501')
    expect(maskLogArg({ to: '09171234501' })).toBe('{"to":"0917***4501"}')
    expect(maskLogArg(42)).toBe(42)
  })
})
