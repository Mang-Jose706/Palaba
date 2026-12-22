// Inventory: supplies the shop still has (detergent, softener, bags…) and the
// state of each machine (working, needs repair, being repaired).
//
// Data (all in the same store as orders and customers):
//   data.supplies    – { id, name, category, unit, qty, lowAt, perSession, createdAt, updatedAt }
//                      perSession = how much one washing session uses (0 = not taken off automatically)
//   data.supplyLog   – every change to a supply count: who, when, how much
//                      (kind 'auto' / 'return': taken off when washing starts / put back when that is undone; has orderId)
//   data.machines    – { id, name, kind, status, note, lastServicedAt, createdAt, updatedAt }
//   data.machineLog  – every change of a machine's state: who, when, note

import { getData, mutate, newId, respond } from './store.js'
import { sessionsNeeded } from '../utils/capacity.js'
import { cleanCost, recordExpense } from './finance.js'

export const SUPPLY_CATEGORIES = [
  { value: 'detergent', label: 'Detergent' },
  { value: 'softener', label: 'Fabric softener' },
  { value: 'stain', label: 'Bleach & stain remover' },
  { value: 'packaging', label: 'Bags & packaging' },
  { value: 'cleaning', label: 'Cleaning' },
  { value: 'other', label: 'Other' },
]

export const MACHINE_KINDS = [
  { value: 'washer', label: 'Washing machine' },
  { value: 'dryer', label: 'Dryer' },
  { value: 'other', label: 'Other (iron, scale…)' },
]

export const MACHINE_STATUSES = {
  working: { label: 'Working', tone: 'success' },
  needs_repair: { label: 'Needs repair', tone: 'danger' },
  under_repair: { label: 'Being repaired', tone: 'warning' },
}

export const STOCK_STATUSES = {
  ok: { label: 'In stock', tone: 'success' },
  low: { label: 'Running low', tone: 'warning' },
  out: { label: 'Out of stock', tone: 'danger' },
}

const labelOf = (list, value) => list.find((x) => x.value === value)?.label ?? value

/** Rule: out when none is left, low when at or below the reorder level. */
export function stockStatus(supply) {
  if (supply.qty <= 0) return 'out'
  if (supply.lowAt > 0 && supply.qty <= supply.lowAt) return 'low'
  return 'ok'
}

function ensure(data) {
  data.supplies ??= []
  data.supplyLog ??= []
  data.machines ??= []
  data.machineLog ??= []
  return data
}

/** A count: a number of 0 or more, at most 2 decimals (2.5 kg is fine). */
function toCount(value, what) {
  if (value === '' || value == null || !Number.isFinite(Number(value))) throw new Error(`Enter ${what} as a number.`)
  const n = Math.round(Number(value) * 100) / 100
  if (n < 0) throw new Error(`${what[0].toUpperCase()}${what.slice(1)} can’t be below 0.`)
  return n
}

function userName(data, id) {
  return [...(data.staff ?? []), ...(data.riders ?? [])].find((u) => u.id === id)?.name ?? null
}

function cleanName(name, what) {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ')
  if (!n) throw new Error(`Enter the ${what} name.`)
  if (n.length > 80) throw new Error(`The ${what} name is too long (80 letters at most).`)
  return n
}

// ── supplies ─────────────────────────────────────────────────────────

const withStatus = (s) => ({ ...s, status: stockStatus(s), categoryLabel: labelOf(SUPPLY_CATEGORIES, s.category) })

function logSupply(data, supply, { kind, change, note = '', by = null, orderId = null }) {
  const entry = {
    id: newId('sl'),
    supplyId: supply.id,
    kind,
    change,
    qtyAfter: supply.qty,
    note: String(note ?? '').trim().slice(0, 200),
    by,
    orderId,
    at: new Date().toISOString(),
  }
  data.supplyLog.push(entry)
  return entry
}

/** All supplies, the ones to buy first at the top (out, then low, then A–Z). */
export async function listSupplies() {
  const data = ensure(getData())
  const order = { out: 0, low: 1, ok: 2 }
  const list = data.supplies.map(withStatus).sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name))
  return respond(list)
}

/**
 * Add a supply with what is on the shelf now.
 * @param {{ name, category?, unit?, qty?, lowAt? }} input
 */
export async function addSupply({ name, category = 'other', unit = 'pcs', qty = 0, lowAt = 0, perSession = 0 }, { by = null } = {}) {
  const supply = mutate((d) => {
    const data = ensure(d)
    const clean = cleanName(name, 'supply')
    if (data.supplies.some((s) => s.name.toLowerCase() === clean.toLowerCase())) throw new Error('That supply is already in the list.')
    if (!SUPPLY_CATEGORIES.some((c) => c.value === category)) throw new Error('Choose a category.')
    const now = new Date().toISOString()
    const s = {
      id: newId('sp'),
      name: clean,
      category,
      unit: String(unit ?? '').trim().slice(0, 20) || 'pcs',
      qty: toCount(qty, 'the amount in stock'),
      lowAt: toCount(lowAt || 0, 'the reorder level'),
      perSession: toCount(perSession || 0, 'the amount used per session'),
      createdAt: now,
      updatedAt: now,
    }
    data.supplies.push(s)
    if (s.qty > 0) logSupply(data, s, { kind: 'start', change: s.qty, note: 'Added to the list', by })
    return s
  })
  return respond(withStatus(supply))
}

/** Change a supply's name, category, unit, reorder level or amount used per session (not its count: use adjustStock). */
export async function updateSupply(id, patch) {
  const supply = mutate((d) => {
    const data = ensure(d)
    const s = data.supplies.find((x) => x.id === id)
    if (!s) throw new Error('Supply not found')
    if (patch.name !== undefined) {
      const clean = cleanName(patch.name, 'supply')
      if (data.supplies.some((x) => x.id !== id && x.name.toLowerCase() === clean.toLowerCase())) throw new Error('That supply is already in the list.')
      s.name = clean
    }
    if (patch.category !== undefined) {
      if (!SUPPLY_CATEGORIES.some((c) => c.value === patch.category)) throw new Error('Choose a category.')
      s.category = patch.category
    }
    if (patch.unit !== undefined) s.unit = String(patch.unit).trim().slice(0, 20) || 'pcs'
    if (patch.lowAt !== undefined) s.lowAt = toCount(patch.lowAt || 0, 'the reorder level')
    if (patch.perSession !== undefined) s.perSession = toCount(patch.perSession || 0, 'the amount used per session')
    s.updatedAt = new Date().toISOString()
    return s
  })
  return respond(withStatus(supply))
}

/**
 * Record stock moving.
 *   restock → bought or delivered: adds `qty`
 *   used    → taken from the shelf: removes `qty` (never below 0)
 *   count   → a shelf count: the amount in stock becomes `qty`
 * `cost` (restock only, optional): what was paid in total; it is saved as a supplies expense for the profit report.
 * @param {{ kind: 'restock'|'used'|'count', qty: number|string, note?: string, cost?: number|string }} input
 */
export async function adjustStock(id, { kind, qty, note = '', cost = null }, { by = null } = {}) {
  const supply = mutate((d) => {
    const data = ensure(d)
    const s = data.supplies.find((x) => x.id === id)
    if (!s) throw new Error('Supply not found')
    if (!['restock', 'used', 'count'].includes(kind)) throw new Error('Choose restock, used or count.')
    const amount = toCount(qty, 'the amount')
    if (kind !== 'count' && amount === 0) throw new Error('Enter an amount above 0.')
    let next
    if (kind === 'restock') next = s.qty + amount
    else if (kind === 'used') {
      if (amount > s.qty) throw new Error(`Only ${s.qty} ${s.unit} left. You can’t use ${amount}.`)
      next = s.qty - amount
    } else next = amount
    next = Math.round(next * 100) / 100
    const change = Math.round((next - s.qty) * 100) / 100
    if (kind === 'count' && change === 0) throw new Error('That is the same as the count already saved.')
    s.qty = next
    s.updatedAt = new Date().toISOString()
    const entry = logSupply(data, s, { kind, change, note, by })
    const paid = kind === 'restock' ? cleanCost(cost) : null
    if (paid) recordExpense(data, { category: 'supplies', amount: paid, note: `${s.name}: ${amount} ${s.unit}`, by, source: 'restock', refId: entry.id })
    return s
  })
  return respond(withStatus(supply))
}

/** Remove a supply and its history. */
export async function deleteSupply(id) {
  mutate((d) => {
    const data = ensure(d)
    if (!data.supplies.some((s) => s.id === id)) throw new Error('Supply not found')
    data.supplies = data.supplies.filter((s) => s.id !== id)
    data.supplyLog = data.supplyLog.filter((l) => l.supplyId !== id)
  })
  return respond(null)
}

/** Latest first. */
export async function listSupplyLog(id, { limit = 30 } = {}) {
  const data = ensure(getData())
  if (!data.supplies.some((s) => s.id === id)) throw new Error('Supply not found')
  const rows = data.supplyLog
    .filter((l) => l.supplyId === id)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit)
    .map((l) => ({ ...l, byName: userName(data, l.by) }))
  return respond(rows)
}

// ── automatic use: taken off when washing starts ─────────────────────

/** What this order's washing took from each supply and has not given back yet. */
function takenForOrder(data, orderId) {
  const taken = new Map()
  for (const l of data.supplyLog) {
    if (l.orderId === orderId && (l.kind === 'auto' || l.kind === 'return')) taken.set(l.supplyId, (taken.get(l.supplyId) ?? 0) - l.change)
  }
  return taken
}

/**
 * Washing started: take each supply's "per session" amount × the order's washing sessions off the shelf.
 * Never blocks washing: if the shelf has less than needed it takes what is left and the log says how much was short.
 * Runs inside the order's status change (so it is saved, or undone, with it). Does nothing twice for one order.
 */
export function deductForOrder(data, order, { by = null } = {}) {
  ensure(data)
  const auto = data.supplies.filter((s) => s.perSession > 0)
  if (!auto.length) return
  const already = takenForOrder(data, order.id)
  const sessions = sessionsNeeded(order)
  for (const s of auto) {
    if ((already.get(s.id) ?? 0) > 0) continue
    const want = Math.round(s.perSession * sessions * 100) / 100
    const take = Math.min(want, s.qty)
    if (take <= 0 && want > 0) {
      logSupply(data, s, { kind: 'auto', change: 0, orderId: order.id, by, note: `Order ${order.id}: needed ${want} ${s.unit} but none was left` })
      continue
    }
    s.qty = Math.round((s.qty - take) * 100) / 100
    s.updatedAt = new Date().toISOString()
    const short = Math.round((want - take) * 100) / 100
    logSupply(data, s, {
      kind: 'auto',
      change: -take,
      orderId: order.id,
      by,
      note: `Order ${order.id}: ${sessions} ${sessions === 1 ? 'session' : 'sessions'}${short > 0 ? `, only ${take} ${s.unit} was left (short ${short})` : ''}`,
    })
  }
}

/** Washing was undone (set back by mistake): put back exactly what was taken for this order. */
export function returnForOrder(data, order, { by = null } = {}) {
  ensure(data)
  for (const [supplyId, qty] of takenForOrder(data, order.id)) {
    const s = data.supplies.find((x) => x.id === supplyId)
    if (!s || qty <= 0) continue
    s.qty = Math.round((s.qty + qty) * 100) / 100
    s.updatedAt = new Date().toISOString()
    logSupply(data, s, { kind: 'return', change: qty, orderId: order.id, by, note: `Order ${order.id}: washing undone` })
  }
}

// ── machines ─────────────────────────────────────────────────────────

const withMachineInfo = (m) => ({ ...m, kindLabel: labelOf(MACHINE_KINDS, m.kind) })

function logMachine(data, machine, { note = '', by = null }) {
  const entry = {
    id: newId('ml'),
    machineId: machine.id,
    status: machine.status,
    note: String(note ?? '').trim().slice(0, 300),
    by,
    at: new Date().toISOString(),
  }
  data.machineLog.push(entry)
  return entry
}

/** All machines, the broken ones first. */
export async function listMachines() {
  const data = ensure(getData())
  const order = { needs_repair: 0, under_repair: 1, working: 2 }
  const list = data.machines.map(withMachineInfo).sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name))
  return respond(list)
}

/** @param {{ name, kind?, status?, note? }} input */
export async function addMachine({ name, kind = 'washer', status = 'working', note = '' }, { by = null } = {}) {
  const machine = mutate((d) => {
    const data = ensure(d)
    const clean = cleanName(name, 'machine')
    if (data.machines.some((m) => m.name.toLowerCase() === clean.toLowerCase())) throw new Error('A machine with that name is already in the list.')
    if (!MACHINE_KINDS.some((k) => k.value === kind)) throw new Error('Choose the kind of machine.')
    if (!MACHINE_STATUSES[status]) throw new Error('Choose the machine’s state.')
    const now = new Date().toISOString()
    const m = { id: newId('mc'), name: clean, kind, status, note: String(note ?? '').trim().slice(0, 300), lastServicedAt: null, createdAt: now, updatedAt: now }
    data.machines.push(m)
    logMachine(data, m, { note: m.note || 'Added to the list', by })
    return m
  })
  return respond(withMachineInfo(machine))
}

/** Rename a machine or change its kind (its state changes with setMachineStatus). */
export async function updateMachine(id, patch) {
  const machine = mutate((d) => {
    const data = ensure(d)
    const m = data.machines.find((x) => x.id === id)
    if (!m) throw new Error('Machine not found')
    if (patch.name !== undefined) {
      const clean = cleanName(patch.name, 'machine')
      if (data.machines.some((x) => x.id !== id && x.name.toLowerCase() === clean.toLowerCase())) throw new Error('A machine with that name is already in the list.')
      m.name = clean
    }
    if (patch.kind !== undefined) {
      if (!MACHINE_KINDS.some((k) => k.value === patch.kind)) throw new Error('Choose the kind of machine.')
      m.kind = patch.kind
    }
    m.updatedAt = new Date().toISOString()
    return m
  })
  return respond(withMachineInfo(machine))
}

/**
 * Report a machine's state: working, needs repair, or being repaired.
 * A problem needs a note (what is wrong), so the next person knows.
 * Going back to "working" counts as serviced today.
 * `cost` (when repair starts or ends, optional): what the repair cost; it is saved as a repairs expense.
 * @param {{ status: 'working'|'needs_repair'|'under_repair', note?: string, cost?: number|string }} input
 */
export async function setMachineStatus(id, { status, note = '', cost = null }, { by = null } = {}) {
  const machine = mutate((d) => {
    const data = ensure(d)
    const m = data.machines.find((x) => x.id === id)
    if (!m) throw new Error('Machine not found')
    if (!MACHINE_STATUSES[status]) throw new Error('Choose the machine’s state.')
    if (status === m.status) throw new Error(`This machine is already marked “${MACHINE_STATUSES[status].label}”.`)
    if (status === 'needs_repair' && !String(note).trim()) throw new Error('Say what is wrong, so the repairer knows.')
    const now = new Date().toISOString()
    m.status = status
    m.note = status === 'working' ? '' : String(note).trim().slice(0, 300) || m.note
    if (status === 'working') m.lastServicedAt = now
    m.updatedAt = now
    const entry = logMachine(data, m, { note: status === 'working' && !String(note).trim() ? 'Fixed' : note, by })
    const paid = status === 'needs_repair' ? null : cleanCost(cost)
    if (paid) recordExpense(data, { category: 'repairs', amount: paid, note: `${m.name}${String(note).trim() ? `: ${String(note).trim()}` : ''}`, by, source: 'repair', refId: entry.id })
    return m
  })
  return respond(withMachineInfo(machine))
}

export async function deleteMachine(id) {
  mutate((d) => {
    const data = ensure(d)
    if (!data.machines.some((m) => m.id === id)) throw new Error('Machine not found')
    data.machines = data.machines.filter((m) => m.id !== id)
    data.machineLog = data.machineLog.filter((l) => l.machineId !== id)
  })
  return respond(null)
}

/** Latest first. */
export async function listMachineLog(id, { limit = 30 } = {}) {
  const data = ensure(getData())
  if (!data.machines.some((m) => m.id === id)) throw new Error('Machine not found')
  const rows = data.machineLog
    .filter((l) => l.machineId === id)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit)
    .map((l) => ({ ...l, byName: userName(data, l.by) }))
  return respond(rows)
}

// ── summary (Dashboard, Inventory header) ────────────────────────────

/** What needs attention: supplies out or low, machines not working. */
export async function getInventorySummary() {
  const data = ensure(getData())
  const supplies = data.supplies.map(withStatus)
  const machines = data.machines
  return respond({
    supplyCount: supplies.length,
    machineCount: machines.length,
    outSupplies: supplies.filter((s) => s.status === 'out').map((s) => ({ id: s.id, name: s.name })),
    lowSupplies: supplies.filter((s) => s.status === 'low').map((s) => ({ id: s.id, name: s.name, qty: s.qty, unit: s.unit })),
    brokenMachines: machines.filter((m) => m.status !== 'working').map((m) => ({ id: m.id, name: m.name, status: m.status })),
    workingMachines: machines.filter((m) => m.status === 'working').length,
  })
}
