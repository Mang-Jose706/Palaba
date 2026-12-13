import { describe, expect, it } from 'vitest'
import sample from '../../src/test/sampleData.js'
import {
  compact,
  customerToRow,
  orderToRows,
  rowToCustomer,
  rowToUser,
  rowsToOrder,
  rowsToSettings,
  rowToTurnover,
  turnoverToRow,
  settingsToRows,
  userToRow,
} from './mapping.js'
import { diffById } from './repository.js'

// What MySQL hands back: DATETIME as "YYYY-MM-DD HH:MM:SS.mmm", JSON as text.
const viaDb = (row) => JSON.parse(JSON.stringify(row))
const same = (a, b) => expect(compact(b)).toEqual(compact(a))

describe('database mapping keeps every field', () => {
  it('settings and service prices', () => {
    const { settings, prices } = settingsToRows(sample.settings)
    same(sample.settings, rowsToSettings(viaDb(settings), viaDb(prices)))
  })

  it('users (owner, staff, riders)', () => {
    for (const u of [...sample.staff, ...sample.riders]) same(u, rowToUser(viaDb(userToRow(u))))
  })

  it('customers', () => {
    for (const c of sample.customers) same(c, rowToCustomer(viaDb(customerToRow(c))))
  })

  it('every sample order, with payments, history, clothes, texts and trips', () => {
    for (const o of sample.orders) {
      const { order, children } = orderToRows(o)
      same(o, rowsToOrder(viaDb(order), viaDb(children)))
    }
  })

  it('a removed payment, a live location, trip problems and calls', () => {
    const o = {
      ...structuredClone(sample.orders[0]),
      payment: { method: 'gcash', reference: 'R2', amount: 250, paidAt: '2026-12-01T03:00:00.000Z', recordedBy: 'u-1' },
      removedPayments: [{ method: 'cash', reference: '', amount: 250, paidAt: '2026-12-01T02:00:00.000Z', recordedBy: 'u-1', removedAt: '2026-12-01T02:30:00.000Z', removedBy: 'u-1' }],
      live: { lat: 14.5995, lng: 120.9842, accuracy: 12, at: '2026-12-01T04:00:00.000Z' },
      tripIssues: [{ trip: 'delivery', reason: 'No one home', nextStep: 'try_later', note: '', at: '2026-12-01T05:00:00.000Z', by: 'r-1' }],
      calls: [{ at: '2026-12-01T04:59:00.000Z', by: 'r-1' }],
      someFutureField: { kept: true },
    }
    const { order, children } = orderToRows(o)
    expect(children.payments).toHaveLength(2)
    expect(JSON.parse(order.extra)).toEqual({ someFutureField: { kept: true } })
    same(o, rowsToOrder(viaDb(order), viaDb(children)))
  })

  it('payment checks: cash turnover, verification and not-received notes', () => {
    const o = {
      ...structuredClone(sample.orders[0]),
      payment: {
        method: 'gcash', reference: '77', amount: 250, paidAt: '2026-12-13T03:00:00.000Z', recordedBy: 'r-01',
        turnoverId: 't-1', verifiedAt: '2026-12-13T09:00:00.000Z', verifiedBy: 'u-02',
        problem: { note: 'No payment found', at: '2026-12-13T08:00:00.000Z', by: 'u-02' },
      },
    }
    const { order, children } = orderToRows(o)
    expect(children.payments[0]).toMatchObject({ turnover_id: 't-1', verified_by: 'u-02', problem_note: 'No payment found' })
    same(o, rowsToOrder(viaDb(order), viaDb(children)))
    const t = { id: 't-1', riderId: 'r-01', at: '2026-12-13T10:00:00.000Z', by: 'u-02', expected: 500, received: 400, note: 'short' }
    same(t, rowToTurnover(viaDb(turnoverToRow({ ...t, orderIds: ['LT-1'] }))))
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
