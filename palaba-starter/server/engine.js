// Runs the business-rule code in src/api against the shop data held in
// memory, and writes every change to MySQL before answering.
//
// - One request at a time (a queue), so two staff can't overwrite each other.
// - All or nothing: if a rule fails or the database write fails, the data in
//   memory goes back to how it was and nothing is saved.
// - Reads come from memory (fast); MySQL is the permanent copy. This works for
//   one server per shop. Several servers would need each request to read MySQL.

import { getData, resetData, setLatency } from '../src/api/store.js'
import mockData from '../src/data/mock.js'

setLatency(0)

export function createEngine(repo) {
  let queue = Promise.resolve()

  async function init() {
    const data = await repo.loadAll()
    // Settings added in later versions start at their defaults.
    data.settings = { ...structuredClone(mockData.settings), ...data.settings, prices: { ...mockData.settings.prices, ...data.settings?.prices } }
    for (const k of ['supplies', 'supplyLog', 'machines', 'machineLog', 'expenses']) data[k] ??= []
    resetData(data)
  }

  /** Run `fn` (which calls src/api functions) and save what it changed. */
  function transact(fn) {
    const run = queue.then(async () => {
      const before = structuredClone(getData())
      try {
        const result = await fn(getData())
        await repo.saveChanges(before, getData())
        return result
      } catch (err) {
        resetData(before)
        throw err
      }
    })
    queue = run.catch(() => {})
    return run
  }

  return { init, transact, data: () => getData() }
}
