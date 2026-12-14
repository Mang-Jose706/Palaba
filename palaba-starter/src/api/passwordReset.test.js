import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCurrentUser, requestPasswordReset, resetPasswordWithCode, signIn } from './staff.js'
import { getData, resetData } from './store.js'
import { isHashed } from './passwords.js'
import { setSmsSender } from './sms.js'
import sampleData from '../test/sampleData.js'

const store = {}
let phone = [] // texts the SMS phone sent: { to, message }
beforeEach(() => {
  phone = []
  setSmsSender(async (to, message) => phone.push({ to, message }))
  resetData(sampleData)
  for (const k of Object.keys(store)) delete store[k]
  vi.stubGlobal('localStorage', {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => (store[k] = String(v)),
    removeItem: (k) => delete store[k],
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  setSmsSender(null)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const owner = () => getData().staff.find((u) => u.username === 'ana')
/** The code from the last text, as the owner reads it on their phone. */
const textedCode = () => phone.at(-1)?.message.match(/code is (\d{6})/)?.[1]
const SENT = /If this is the owner’s username or mobile number/

describe('owner password reset by code', () => {
  it('texts a 6-digit code and the username to the owner and lets them set a new password', async () => {
    const { message } = await requestPasswordReset('Ana')
    expect(message).toMatch(SENT)
    expect(phone.at(-1)).toMatchObject({ to: '09181110001', message: expect.stringMatching(/Your username is ana/) })
    // The code goes only to the phone, never into the server log.
    expect(console.log.mock.calls.flat().join(' ')).not.toContain(textedCode())
    const code = textedCode()
    expect(code).toMatch(/^\d{6}$/)

    const user = await resetPasswordWithCode('ana', { code, next: 'newpass1' })
    expect(user.reset).toBeUndefined()
    expect(user.password).toBeUndefined()
    expect((await signIn('ana', 'newpass1')).username).toBe('ana')
    await expect(signIn('ana', 'palaba123')).rejects.toThrow(/Wrong/)
    expect(owner().reset).toBeUndefined()
  })

  it('works with the owner’s mobile number instead of the username', async () => {
    await requestPasswordReset('0918 111 0001')
    const code = textedCode()
    await resetPasswordWithCode('0918-111-0001', { code, next: 'newpass1' })
    expect((await signIn('09181110001', 'newpass1')).username).toBe('ana')
  })

  it('stores the code hashed, never as the digits', async () => {
    await requestPasswordReset('ana')
    expect(isHashed(owner().reset.code)).toBe(true)
    expect(owner().reset.code).not.toContain(textedCode())
  })

  it('gives the same answer for staff, riders and unknown names, and texts nobody', async () => {
    for (const login of ['bea', 'arnel', 'nobody', '09999999999']) {
      expect((await requestPasswordReset(login)).message).toMatch(SENT)
    }
    expect(phone).toEqual([])
  })

  it('says so when texting is off, the same for any login, and saves no code', async () => {
    setSmsSender(null)
    for (const login of ['ana', 'nobody']) await expect(requestPasswordReset(login)).rejects.toThrow(/Texting is off.*reset-owner-password/)
    expect(owner().reset).toBeUndefined()
  })

  it('when the phone fails, says so and saves no code (it does not count toward the limit)', async () => {
    setSmsSender(async () => {
      throw new Error('Can’t reach the phone gateway.')
    })
    for (let i = 0; i < 4; i++) await expect(requestPasswordReset('ana')).rejects.toThrow(/could not be texted/)
    expect(owner().reset).toBeUndefined()
    setSmsSender(async (to, message) => phone.push({ to, message }))
    expect((await requestPasswordReset('ana')).message).toMatch(SENT)
  })

  it('sends at most 3 codes an hour', async () => {
    for (let i = 0; i < 3; i++) await requestPasswordReset('ana')
    await expect(requestPasswordReset('ana')).rejects.toThrow(/Too many codes/)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 61 * 60_000)
    expect((await requestPasswordReset('ana')).message).toMatch(SENT)
  })

  it('rejects a wrong code and locks after 5 wrong tries', async () => {
    await requestPasswordReset('ana')
    const wrong = textedCode() === '111111' ? '222222' : '111111'
    for (let i = 0; i < 4; i++) {
      await expect(resetPasswordWithCode('ana', { code: wrong, next: 'newpass1' })).rejects.toThrow(/wrong/)
    }
    await expect(resetPasswordWithCode('ana', { code: wrong, next: 'newpass1' })).rejects.toThrow(/Too many/)
    expect(owner().reset).toBeUndefined()
    expect((await signIn('ana', 'palaba123')).username).toBe('ana')
  })

  it('rejects an expired code', async () => {
    await requestPasswordReset('ana')
    const code = textedCode()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 11 * 60_000)
    await expect(resetPasswordWithCode('ana', { code, next: 'newpass1' })).rejects.toThrow(/expired/)
  })

  it('checks the input', async () => {
    await expect(requestPasswordReset('  ')).rejects.toThrow(/username or mobile/)
    await requestPasswordReset('ana')
    await expect(resetPasswordWithCode('ana', { code: '12', next: 'newpass1' })).rejects.toThrow(/6-digit/)
    await expect(resetPasswordWithCode('ana', { code: textedCode(), next: '123' })).rejects.toThrow(/6 characters/)
  })

  it('never exposes the code or the reset history through the signed-in user', async () => {
    await signIn('ana', 'palaba123')
    await requestPasswordReset('ana')
    const me = await getCurrentUser()
    expect(me.reset).toBeUndefined()
    expect(me.resetSentAt).toBeUndefined()
  })
})
