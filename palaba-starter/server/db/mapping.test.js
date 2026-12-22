import { describe, expect, it } from 'vitest'
import sample from '../../src/test/sampleData.js'
import {
  compact,
  customerToRow,
  expenseToRow,
  rowToExpense,
  machineLogToRow,
  machineToRow,
  rowToMachine,
  rowToMachineLog,
  rowToSupply,
  rowToSupplyLog,
  supplyLogToRow,
  supplyToRow,
  orderToRows,
  rowToCustomer,
  rowToUser,
  rowsToOrder,
  rowsToSettings,
  settingsToRows,
  userToRow,
} from './mapping.js'
import { diffById } from './repository.js'

// What MySQL hands back: DATETIME as "YYYY-MM-DD HH:MM:SS.mmm", JSON as text.
const viaDb = (row) => JSON.parse(JSON.stringify(row))
const same = (a, b) => expect(compact(b)).toEqual(compact(a))

describe('inventory mapping keeps every field', () => {
  const at = '2026-12-20T08:30:00.000Z'
  it('supplies and their log', () => {
    const supply = { id: 'sp-1', name: 'Ariel', category: 'detergent', unit: 'kg', qty: 2.5, lowAt: 3, perSession: 0.25, createdAt: at, updatedAt: at }
    same(supply, rowToSupply(viaDb(supplyToRow(supply))))
    const log = { id: 'sl-1', supplyId: 'sp-1', kind: 'auto', change: -0.5, qtyAfter: 0, orderId: 'O-1001', note: 'spill', by: 'u-1', at }
    same(log, rowToSupplyLog(viaDb(supplyLogToRow(log))))
  })
  it('expenses', () => {
    const e = { id: 'ex-1', date: '2026-12-20', category: 'repairs', amount: 1200.5, note: 'Washer 1', by: 'u-1', source: 'repair', refId: 'ml-1', createdAt: at }
    same(e, rowToExpense(viaDb(expenseToRow(e))))
  })
  it('machines and their log', () => {
    const machine = { id: 'mc-1', name: 'Washer 1', kind: 'washer', status: 'needs_repair', note: 'Leaks', lastServicedAt: at, createdAt: at, updatedAt: at }
    same(machine, rowToMachine(viaDb(machineToRow(machine))))
    const log = { id: 'ml-1', machineId: 'mc-1', status: 'needs_repair', note: 'Leaks', by: 'u-1', at }
    same(log, rowToMachineLog(viaDb(machineLogToRow(log))))
  })
})

describe('discounts survive the database', () => {
  it('the discount on an order and the owner’s discount settings', () => {
    const o = { ...sample.orders[0], discount: { kind: 'student', percent: 10, idNumber: '2024-0188' } }
    const { order, children } = orderToRows(o)
    same(o, rowsToOrder(viaDb(order), Object.fromEntries(Object.entries(children).map(([t, rows]) => [t, viaDb(rows)]))))
    const settings = { ...sample.settings, discounts: { student: 15, senior: 20, pwd: 20, loyaltyPercent: 5, loyaltyAfterOrders: 8 } }
    const rows = settingsToRows(settings)
    same(settings, rowsToSettings(viaDb(rows.settings), viaDb(rows.prices), viaDb(rows.bulky)))
  })
})

describe('database mapping keeps every field', () => {
  it('settings, service prices and bulky items', () => {
    const { settings, prices, bulky } = settingsToRows(sample.settings)
    same(sample.settings, rowsToSettings(viaDb(settings), viaDb(prices), viaDb(bulky)))
  })

  it('users (owner, staff, riders)', () => {
    for (const u of [...sample.staff, ...sample.riders]) same(u, rowToUser(viaDb(userToRow(u))))
  })

  it('customers', () => {
    for (const c of sample.customers) same(c, rowToCustomer(viaDb(customerToRow(c))))
    // A pinned location survives the database.
    const pinned = { ...sample.customers[0], pinLat: 14.599512, pinLng: 120.984222, pinAccuracy: 8, pinnedAt: '2026-12-01T04:00:00.000Z', pinnedBy: 'rider' }
    same(pinned, rowToCustomer(viaDb(customerToRow(pinned))))
  })

  it('every sample order, with payments, history, clothes, texts and trips', () => {
    for (const o of sample.orders) {
      const { order, children } = orderToRows(o)
      same(o, rowsToOrder(viaDb(order), viaDb(children)))
    }
  })

  it('a removed payment, trip problems and calls', () => {
    const o = {
      ...structuredClone(sample.orders[0]),
      payment: { method: 'gcash', reference: 'R2', amount: 250, paidAt: '2026-12-01T03:00:00.000Z', recordedBy: 'u-1' },
      removedPayments: [{ method: 'cash', reference: '', amount: 250, paidAt: '2026-12-01T02:00:00.000Z', recordedBy: 'u-1', removedAt: '2026-12-01T02:30:00.000Z', removedBy: 'u-1' }],
      tripIssues: [{ trip: 'delivery', reason: 'No one home', nextStep: 'try_later', note: '', at: '2026-12-01T05:00:00.000Z', by: 'r-1' }],
      calls: [{ at: '2026-12-01T04:59:00.000Z', by: 'r-1' }],
      someFutureField: { kept: true },
    }
    const { order, children } = orderToRows(o)
    expect(children.payments).toHaveLength(2)
    expect(JSON.parse(order.extra)).toEqual({ someFutureField: { kept: true } })
    same(o, rowsToOrder(viaDb(order), viaDb(children)))
  })

  it('rider cash and hand-in', () => {
    const o = {
      ...structuredClone(sample.orders[0]),
      riderCash: { amount: 300, at: '2026-12-13T05:00:00.000Z', by: 'r-01', handedInAt: '2026-12-13T09:30:00.000Z' },
      payment: {
        method: 'cash', reference: '', amount: 300, paidAt: '2026-12-13T09:30:00.000Z', recordedBy: 'u-02', handedInBy: 'r-01',
      },
    }
    const { order, children } = orderToRows(o)
    expect(order).toMatchObject({ rider_cash_amount: 300, rider_cash_by: 'r-01' })
    expect(children.payments[0]).toMatchObject({ handed_in_by: 'r-01' })
    same(o, rowsToOrder(viaDb(order), viaDb(children)))
  })

  it('stores times in UTC as DATETIME text', () => {
    const { order } = orderToRows({ ...sample.orders[0], createdAt: '2026-12-12T08:30:15.123Z' })
    expect(order.created_at).toBe('2026-12-12 08:30:15.123')
  })
})

describe('only changed records are written', () => {
  it('finds new, changed and removed records', () => {
    const before = [{ id: 'a', n: 1 }, { id: 'b', n: 1 }, { id: 'c', n: 1 }]
    const after = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }, { id: 'd', n: 1 }]
    const { changed, removed } = diffById(before, after)
    expect(changed.map((x) => x.id)).toEqual(['b', 'd'])
    expect(removed).toEqual(['c'])
  })
})
