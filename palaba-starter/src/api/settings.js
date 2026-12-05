// Shop settings (owner only): service prices, fees, unclaimed days, text switches.

import { getData, mutate, respond } from './store.js'

export async function getSettings() {
  return respond(getData().settings)
}

/**
 * Merge changes into Settings. Price changes apply to NEW orders only —
 * existing orders keep the rates they were created with.
 */
export async function updateSettings(patch) {
  const settings = mutate((data) => {
    const s = data.settings
    if (patch.prices) s.prices = { ...s.prices, ...patch.prices }
    for (const key of ['shopName', 'shopPhone', 'shopAddress', 'ebankInfo', 'pickupFee', 'deliveryFee', 'rushFee', 'unclaimedAfterDays']) {
      if (key in patch) s[key] = patch[key]
    }
    for (const key of ['pickupFee', 'deliveryFee', 'rushFee', 'unclaimedAfterDays']) {
      s[key] = Number(s[key])
      if (!(s[key] >= 0)) throw new Error('Amounts must be 0 or more')
    }
    if ('dailySessions' in patch) {
      const n = Number(patch.dailySessions)
      if (!Number.isInteger(n) || n < 0) throw new Error('Washing slots must be a whole number, 0 or more')
      s.dailySessions = n
    }
    for (const [k, v] of Object.entries(s.prices)) {
      s.prices[k] = Number(v)
      if (!(s.prices[k] > 0)) throw new Error('Service prices must be more than 0')
    }
    return s
  })
  return respond(settings)
}
