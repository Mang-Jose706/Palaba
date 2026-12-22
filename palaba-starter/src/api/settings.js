// Shop settings (owner only): service prices, fees, unclaimed days, text switches.

import { getData, mutate, respond } from './store.js'
import { discountSettings } from '../utils/pricing.js'

export async function getSettings() {
  return respond(getData().settings)
}

/**
 * Merge changes into Settings. Price and discount changes apply to NEW orders only —
 * existing orders keep the rates and discount percent they were created with.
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
    if (patch.discounts) {
      const d = { ...discountSettings(s), ...patch.discounts }
      for (const key of ['student', 'senior', 'pwd', 'loyaltyPercent']) {
        d[key] = Number(d[key])
        if (!(d[key] >= 0 && d[key] <= 100)) throw new Error('A discount must be between 0% and 100%')
      }
      d.loyaltyAfterOrders = Number(d.loyaltyAfterOrders)
      if (!Number.isInteger(d.loyaltyAfterOrders) || d.loyaltyAfterOrders < 1) throw new Error('Loyalty starts after a whole number of orders, 1 or more')
      s.discounts = {
        student: d.student, senior: d.senior, pwd: d.pwd, loyaltyPercent: d.loyaltyPercent, loyaltyAfterOrders: d.loyaltyAfterOrders,
      }
    }
    if ('bulkyItems' in patch) {
      // Bulky items priced per piece: [{ id?, label, price }]. Order = display order.
      const seen = new Set()
      s.bulkyItems = (patch.bulkyItems ?? []).map((item) => {
        const label = String(item.label ?? '').trim()
        if (!label) throw new Error('Each bulky item needs a name')
        const price = Number(item.price)
        if (!(price > 0)) throw new Error(`Enter a price for ${label}`)
        let id = item.id || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item'
        while (seen.has(id)) id += '_2'
        seen.add(id)
        return { id, label, price }
      })
    }
    if ('dailySessions' in patch) {
      const n = Number(patch.dailySessions)
      if (!Number.isInteger(n) || n < 0) throw new Error('Washing slots must be a whole number, 0 or more')
      s.dailySessions = n
    }
    if ('tempSlots' in patch) {
      const n = Number(patch.tempSlots)
      if (!Number.isInteger(n) || n < 0) throw new Error('Temporary slots must be a whole number, 0 or more')
      s.tempSlots = n
    }
    for (const [k, v] of Object.entries(s.prices)) {
      s.prices[k] = Number(v)
      if (!(s.prices[k] > 0)) throw new Error('Service prices must be more than 0')
    }
    return s
  })
  return respond(settings)
}
