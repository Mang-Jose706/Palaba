import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addUser, getSetupState, signIn, signUp } from './staff.js'
import { getData } from './store.js'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'

const store = {}
beforeEach(() => {
  resetData(sampleData)
  for (const k of Object.keys(store)) delete store[k]
  vi.stubGlobal('localStorage', {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => (store[k] = String(v)),
    removeItem: (k) => delete store[k],
  })
})

const form = { name: 'Mia Torres', mobile: '0917 222 3333', username: 'mia', password: 'secret1' }

describe('no public sign-up', () => {
  it('is closed once the shop has an owner: staff and riders are added by the owner', async () => {
    await expect(signUp(form)).rejects.toThrow(/Sign-up is closed/)
    await expect(signUp({ ...form, role: 'rider' })).rejects.toThrow(/Sign-up is closed/)
    expect(getData().staff.some((u) => u.username === 'mia')).toBe(false)
  })

  it('the owner adds staff and riders with a temporary password they must change', async () => {
    const rider = await addUser({ ...form, role: 'rider', username: 'mia.rider', mobile: '09172224444' })
    expect(rider.mustChangePassword).toBe(true)
    expect((await signIn('mia.rider', 'secret1')).role).toBe('rider')
  })

  it('usernames are not case-sensitive at log in', async () => {
    expect((await signIn('ANA', 'palaba123')).username).toBe('ana')
  })
})

describe('first owner of a new shop', () => {
  it('the app starts with an empty shop and no accounts', async () => {
    resetData() // the real starting data, not the test sample
    const d = getData()
    expect(d.orders).toEqual([])
    expect(d.customers).toEqual([])
    expect(d.staff).toEqual([])
    expect(d.riders).toEqual([])
    expect(d.settings.shopName).toBe('')
    expect(d.settings.prices).toEqual({ wash_dry: 140, wash_dry_fold: 175, fold: 50 })
    expect((await getSetupState()).hasOwner).toBe(false)
  })

  it('the only sign-up creates the active owner; then sign-up closes', async () => {
    resetData()
    const { user, pending } = await signUp({ ...form, role: 'staff' }) // a role sent by the page is ignored
    expect(pending).toBe(false)
    expect(user.role).toBe('owner')
    expect(user.active).toBe(true)
    expect((await signIn('mia', 'secret1')).role).toBe('owner')
    expect((await getSetupState()).hasOwner).toBe(true)
    await expect(signUp({ ...form, username: 'bea2', mobile: '09175556666' })).rejects.toThrow(/Sign-up is closed/)
  })

  it('checks the owner’s details', async () => {
    resetData()
    await expect(signUp({ ...form, password: '123' })).rejects.toThrow(/6 characters/)
    await expect(signUp({ ...form, mobile: '12345' })).rejects.toThrow(/11-digit/)
    await expect(signUp({ ...form, username: '09175550000' })).rejects.toThrow(/can’t be a mobile number/)
  })
})

describe('deleting', () => {
  it('a customer can be deleted only when they have no orders', async () => {
    const { createCustomer, deleteCustomer } = await import('./customers.js')
    await expect(deleteCustomer('c-01')).rejects.toThrow(/has orders/)
    const c = await createCustomer({ name: 'No Orders', mobile: '09179998888' })
    await expect(deleteCustomer(c.id)).resolves.toBe(true)
  })
})

describe('owner deletes staff or rider accounts', () => {
  it('deletes a staff account; it can no longer log in and is signed out', async () => {
    const { deleteUser, getCurrentUser } = await import('./staff.js')
    await signIn('bea', 'palaba123')
    expect((await getCurrentUser()).username).toBe('bea')
    await deleteUser('u-02')
    expect(await getCurrentUser()).toBeNull()
    await expect(signIn('bea', 'palaba123')).rejects.toThrow(/Wrong username/)
  })

  it('never deletes the owner', async () => {
    const { deleteUser } = await import('./staff.js')
    await expect(deleteUser('u-01')).rejects.toThrow(/owner/)
  })

  it('a rider with trips ahead must have them reassigned first', async () => {
    const { deleteUser, listRiders } = await import('./staff.js')
    await expect(deleteUser('r-01')).rejects.toThrow(/LT-1052/)
    const user = await addUser({ ...form, role: 'rider', username: 'newrider', mobile: '09170001111' })
    await deleteUser(user.id)
    expect((await listRiders()).some((r) => r.id === user.id)).toBe(false)
  })
})
