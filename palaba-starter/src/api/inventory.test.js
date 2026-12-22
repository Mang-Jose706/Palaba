import { beforeEach, describe, expect, it } from 'vitest'
import {
  addMachine, addSupply, adjustStock, deleteMachine, deleteSupply, getInventorySummary,
  listMachineLog, listMachines, listSupplies, listSupplyLog, setMachineStatus, updateMachine, updateSupply,
} from './inventory.js'
import { createOrder, markReady, startWashing, undoLastStatus } from './orders.js'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'

beforeEach(() => resetData(sampleData))

const soap = { name: 'Ariel powder', category: 'detergent', unit: 'kg', qty: 10, lowAt: 3 }

describe('supplies', () => {
  it('adds a supply with a starting count and logs it', async () => {
    const s = await addSupply(soap, { by: 'u-1' })
    expect(s).toMatchObject({ name: 'Ariel powder', qty: 10, status: 'ok', categoryLabel: 'Detergent' })
    const log = await listSupplyLog(s.id)
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ kind: 'start', change: 10, qtyAfter: 10 })
  })

  it('refuses a blank name, a duplicate name and a negative count', async () => {
    await expect(addSupply({ ...soap, name: '  ' })).rejects.toThrow(/name/)
    await addSupply(soap)
    await expect(addSupply({ ...soap, name: 'ariel POWDER' })).rejects.toThrow(/already/)
    await expect(addSupply({ ...soap, name: 'Downy', qty: -1 })).rejects.toThrow(/below 0/)
    await expect(addSupply({ ...soap, name: 'Downy', qty: 'abc' })).rejects.toThrow(/number/)
  })

  it('restock adds, used removes, and used can never go below 0', async () => {
    const s = await addSupply(soap)
    expect((await adjustStock(s.id, { kind: 'restock', qty: 5 })).qty).toBe(15)
    expect((await adjustStock(s.id, { kind: 'used', qty: 2.5 })).qty).toBe(12.5)
    await expect(adjustStock(s.id, { kind: 'used', qty: 13 })).rejects.toThrow(/Only 12.5 kg left/)
    await expect(adjustStock(s.id, { kind: 'used', qty: 0 })).rejects.toThrow(/above 0/)
    expect((await listSupplies())[0].qty).toBe(12.5) // the failed tries changed nothing
  })

  it('a shelf count sets the amount and logs the difference', async () => {
    const s = await addSupply(soap)
    const counted = await adjustStock(s.id, { kind: 'count', qty: 7, note: 'spilled' })
    expect(counted.qty).toBe(7)
    const [latest] = await listSupplyLog(s.id)
    expect(latest).toMatchObject({ kind: 'count', change: -3, qtyAfter: 7, note: 'spilled' })
    await expect(adjustStock(s.id, { kind: 'count', qty: 7 })).rejects.toThrow(/same/)
  })

  it('is low at or below the reorder level, out at 0, and lists the ones to buy first', async () => {
    const a = await addSupply(soap)
    const b = await addSupply({ name: 'Downy', unit: 'bottles', qty: 6, lowAt: 2 })
    const c = await addSupply({ name: 'Plastic bags', category: 'packaging', unit: 'pcs', qty: 50 }) // no reorder level
    await adjustStock(a.id, { kind: 'used', qty: 7 })
    expect((await listSupplies()).map((s) => [s.name, s.status])).toEqual([['Ariel powder', 'low'], ['Downy', 'ok'], ['Plastic bags', 'ok']])
    await adjustStock(b.id, { kind: 'count', qty: 0 })
    await adjustStock(c.id, { kind: 'used', qty: 49 }) // no reorder level: never "low" until 0
    expect((await listSupplies()).map((s) => [s.name, s.status])).toEqual([['Downy', 'out'], ['Ariel powder', 'low'], ['Plastic bags', 'ok']])
    const summary = await getInventorySummary()
    expect(summary.outSupplies.map((s) => s.name)).toEqual(['Downy'])
    expect(summary.lowSupplies.map((s) => s.name)).toEqual(['Ariel powder'])
  })

  it('edits details but not the count, and deleting removes the history', async () => {
    const s = await addSupply(soap)
    const edited = await updateSupply(s.id, { name: 'Ariel 1kg', lowAt: 5 })
    expect(edited).toMatchObject({ name: 'Ariel 1kg', lowAt: 5, qty: 10, status: 'ok' })
    await deleteSupply(s.id)
    expect(await listSupplies()).toEqual([])
    await expect(listSupplyLog(s.id)).rejects.toThrow(/not found/)
  })
})

describe('machines', () => {
  it('adds a working machine; the first history line is its start', async () => {
    const m = await addMachine({ name: 'Washer 1', kind: 'washer' }, { by: 'u-1' })
    expect(m).toMatchObject({ status: 'working', kindLabel: 'Washing machine', lastServicedAt: null })
    expect(await listMachineLog(m.id)).toHaveLength(1)
  })

  it('needs a note to report a problem, then follows repair → working', async () => {
    const m = await addMachine({ name: 'Dryer 1', kind: 'dryer' })
    await expect(setMachineStatus(m.id, { status: 'needs_repair' })).rejects.toThrow(/what is wrong/i)
    const broken = await setMachineStatus(m.id, { status: 'needs_repair', note: 'No heat' })
    expect(broken).toMatchObject({ status: 'needs_repair', note: 'No heat' })
    expect((await setMachineStatus(m.id, { status: 'under_repair', note: 'Technician Mon' })).status).toBe('under_repair')
    const fixed = await setMachineStatus(m.id, { status: 'working' })
    expect(fixed).toMatchObject({ status: 'working', note: '' })
    expect(fixed.lastServicedAt).toBeTruthy()
    const log = await listMachineLog(m.id)
    expect(log.map((l) => l.status)).toEqual(['working', 'under_repair', 'needs_repair', 'working']) // latest first
    expect(log[0].note).toBe('Fixed')
    await expect(setMachineStatus(m.id, { status: 'working' })).rejects.toThrow(/already/)
  })

  it('lists broken machines first and counts them in the summary', async () => {
    const a = await addMachine({ name: 'Washer 1' })
    await addMachine({ name: 'Washer 2' })
    await setMachineStatus(a.id, { status: 'needs_repair', note: 'Leaks' })
    expect((await listMachines()).map((m) => m.name)).toEqual(['Washer 1', 'Washer 2'])
    const s = await getInventorySummary()
    expect(s).toMatchObject({ machineCount: 2, workingMachines: 1 })
    expect(s.brokenMachines).toEqual([{ id: a.id, name: 'Washer 1', status: 'needs_repair' }])
  })

  it('refuses a duplicate name, renames, and deleting removes the history', async () => {
    const a = await addMachine({ name: 'Washer 1' })
    await expect(addMachine({ name: 'washer 1' })).rejects.toThrow(/already/)
    expect((await updateMachine(a.id, { name: 'Big washer', kind: 'washer' })).name).toBe('Big washer')
    await deleteMachine(a.id)
    expect(await listMachines()).toEqual([])
  })
})

describe('supplies used automatically when washing starts', () => {
  const order = { type: 'drop_off', customer: { name: 'Test Customer', mobile: '0917 000 1111' }, service: 'wash_dry_fold', kg: 10, paymentOption: 'pay_at_pickup' } // 10 kg = 2 sessions
  const qtyOf = async (name) => (await listSupplies()).find((s) => s.name === name).qty

  it('takes the per-session amount × sessions off, and logs it against the order', async () => {
    await addSupply({ ...soap, perSession: 0.25 })
    await addSupply({ name: 'Downy', unit: 'bottles', qty: 5, perSession: 0.1 })
    await addSupply({ name: 'Plastic bags', category: 'packaging', unit: 'pcs', qty: 50 }) // by hand
    const o = await createOrder(order)
    expect(await qtyOf('Ariel powder')).toBe(10) // nothing yet: the order is only received
    await startWashing(o.id)
    expect(await qtyOf('Ariel powder')).toBe(9.5)
    expect(await qtyOf('Downy')).toBe(4.8)
    expect(await qtyOf('Plastic bags')).toBe(50)
    const [ariel] = await listSupplies().then((l) => l.filter((s) => s.name === 'Ariel powder'))
    const [latest] = await listSupplyLog(ariel.id)
    expect(latest).toMatchObject({ kind: 'auto', change: -0.5, qtyAfter: 9.5, orderId: o.id })
  })

  it('counts one session per bulky item and at least one session', async () => {
    await addSupply({ ...soap, perSession: 1 })
    const o = await createOrder({ ...order, kg: 3 })
    await startWashing(o.id)
    expect(await qtyOf('Ariel powder')).toBe(9)
  })

  it('does nothing again when the order moves on or is undone one step later', async () => {
    await addSupply({ ...soap, perSession: 0.25 })
    const o = await createOrder(order)
    await startWashing(o.id)
    await markReady(o.id)
    expect(await qtyOf('Ariel powder')).toBe(9.5)
    await undoLastStatus(o.id) // ready → in progress: the washing still happened
    expect(await qtyOf('Ariel powder')).toBe(9.5)
  })

  it('undoing "start washing" puts back exactly what was taken, and starting again takes it once', async () => {
    await addSupply({ ...soap, perSession: 0.25 })
    const o = await createOrder(order)
    await startWashing(o.id)
    await undoLastStatus(o.id) // in progress → received: the washing did not happen
    expect(await qtyOf('Ariel powder')).toBe(10)
    await startWashing(o.id)
    expect(await qtyOf('Ariel powder')).toBe(9.5)
  })

  it('never blocks washing when the shelf has less: takes what is left and says how much was short', async () => {
    const s = await addSupply({ ...soap, qty: 0.3, perSession: 0.25 })
    const o = await createOrder(order)
    await expect(startWashing(o.id)).resolves.toMatchObject({ status: 'in_progress' })
    expect(await qtyOf('Ariel powder')).toBe(0)
    const [latest] = await listSupplyLog(s.id)
    expect(latest).toMatchObject({ kind: 'auto', change: -0.3 })
    expect(latest.note).toMatch(/short 0\.2/)
    expect(getData().orders.find((x) => x.id === o.id).status).toBe('in_progress')
  })

  it('a supply set to 0 per session is left alone', async () => {
    const s = await addSupply({ ...soap, perSession: 0.25 })
    await updateSupply(s.id, { perSession: 0 })
    const o = await createOrder(order)
    await startWashing(o.id)
    expect(await qtyOf('Ariel powder')).toBe(10)
  })
})
