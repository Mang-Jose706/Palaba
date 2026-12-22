// Tiny persistence layer for the mock API. Data lives in localStorage (falls
// back to memory when storage is unavailable). Swap the API modules for real
// fetch() calls later — components only talk to src/api/*.

import mockData from '../data/mock.js'

const KEY = 'palaba:data:v3' // bump when the starting data changes (v3: empty shop)
const listeners = new Set()
let memory = null

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function storage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function getData() {
  if (memory) return memory
  const ls = storage()
  try {
    const saved = ls?.getItem(KEY)
    if (saved) {
      memory = JSON.parse(saved)
      // Settings added in later versions start at their defaults.
      memory.settings = { ...clone(mockData.settings), ...memory.settings, prices: { ...mockData.settings.prices, ...memory.settings?.prices } }
      for (const k of ['supplies', 'supplyLog', 'machines', 'machineLog', 'expenses']) memory[k] ??= [] // inventory (added later)
      return memory
    }
  } catch {
    // corrupted or blocked storage → start from mock data
  }
  memory = clone(mockData)
  persist()
  return memory
}

function persist() {
  try {
    storage()?.setItem(KEY, JSON.stringify(memory))
  } catch {
    // storage full or blocked — keep working in memory
  }
}

/**
 * Apply a change to the data, save it, and notify subscribers.
 * All-or-nothing: the change runs on a copy, so if it throws (a rule or
 * validation error) nothing is saved.
 */
export function mutate(fn) {
  const draft = clone(getData())
  const result = fn(draft)
  memory = draft
  persist()
  listeners.forEach((l) => l())
  return result
}

/** Call `listener` whenever data changes. Returns an unsubscribe function. */
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Start over with empty shop data, or with `seed` (tests use the sample shop). */
export function resetData(seed = mockData) {
  memory = clone(seed)
  persist()
  listeners.forEach((l) => l())
}

// Another tab saved: drop the cached copy and tell listeners to reload.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    memory = null
    listeners.forEach((l) => l())
  })
}

/** Return a copy so callers can't mutate stored data by accident. */
export function snapshot(value) {
  return value == null ? value : clone(value)
}

let latency = 80

/** The server sets this to 0: the network delay is real there. */
export function setLatency(ms) {
  latency = ms
}

/** Mimic network latency so components handle async from the start. */
export function respond(value, ms = latency) {
  return new Promise((resolve) => setTimeout(() => resolve(snapshot(value)), ms))
}

export function fail(message) {
  return Promise.reject(new Error(message))
}

export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}
