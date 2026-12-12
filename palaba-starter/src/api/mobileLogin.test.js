import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addUser, signIn, signUp, updateUser } from './staff.js'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'

beforeEach(() => {
  resetData(sampleData)
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})

describe('log in with the mobile number', () => {
  it('accepts the username or the mobile number, written any way', async () => {
    expect((await signIn('ana', 'palaba123')).id).toBe('u-01')
    expect((await signIn('09181110001', 'palaba123')).id).toBe('u-01')
    expect((await signIn('0918 111 0001', 'palaba123')).id).toBe('u-01')
    expect((await signIn('0918-111-0001', 'palaba123')).id).toBe('u-01')
    expect((await signIn('09191110001', 'palaba123')).username).toBe('arnel')
  })

  it('still needs the right password', async () => {
    await expect(signIn('09181110001', 'wrong')).rejects.toThrow(/Wrong username, mobile number or password/)
  })

  it('one log in for every role: the account decides the role', async () => {
    expect((await signIn('arnel', 'palaba123')).role).toBe('rider')
    expect((await signIn('bea', 'palaba123')).role).toBe('staff')
    expect((await signIn('ana', 'palaba123')).role).toBe('owner')
  })

  it('a failed log in never says what kind of account it is', async () => {
    await expect(signIn('arnel', 'wrong')).rejects.toThrow(/^Wrong username, mobile number or password$/)
    await expect(signIn('nobody', 'palaba123')).rejects.toThrow(/^Wrong username, mobile number or password$/)
  })
})

describe('one account per mobile number', () => {
  const staff = { role: 'staff', name: 'Mia Torres', username: 'mia', password: 'secret1' }

  it('the owner can’t add an account with a number already in use', async () => {
    await expect(addUser({ ...staff, mobile: '09181110002' })).rejects.toThrow(/mobile number already exists/)
    expect((await addUser({ ...staff, mobile: '09175550000' })).username).toBe('mia')
  })

  it('a number can’t be changed to one another account uses', async () => {
    await expect(updateUser('u-02', { mobile: '0918 111 0003' })).rejects.toThrow(/mobile number already exists/)
    expect((await updateUser('u-02', { mobile: '09181110002' })).mobile).toBe('09181110002') // own number is fine
  })

  it('a username can’t look like a mobile number', async () => {
    await expect(addUser({ ...staff, username: '09175550000', mobile: '09175550001' })).rejects.toThrow(/can’t be a mobile number/)
    await expect(signUp({ ...staff, username: '09175550000', mobile: '09175550001' })).rejects.toThrow(/can’t be a mobile number/)
  })
})
