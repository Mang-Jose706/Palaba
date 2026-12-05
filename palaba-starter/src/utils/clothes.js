// List of clothes per order. It is a record only: the price is always by weight.

export const COMMON_CLOTHES = ['Shirts', 'Pants', 'Shorts', 'Dresses', 'Underwear', 'Socks', 'Towels', 'Bedsheets']

/**
 * Tidy a list before saving: rows with no quantity or no name are dropped,
 * repeated names are added together. Throws on a quantity that isn't a whole number.
 * @param {{ name: string, qty: number|string }[]} [items]
 * @returns {{ name: string, qty: number }[]}
 */
export function cleanClothes(items = []) {
  const byName = new Map()
  for (const item of items) {
    const name = String(item.name ?? '').trim()
    if (!name || item.qty === '' || Number(item.qty) === 0) continue
    const qty = Number(item.qty)
    if (!Number.isInteger(qty) || qty < 0) throw new Error(`Enter a whole number for ${name}`)
    const key = name.toLowerCase()
    const saved = byName.get(key)
    if (saved) saved.qty += qty
    else byName.set(key, { name, qty })
  }
  return [...byName.values()]
}

export function countPieces(items = []) {
  return items.reduce((sum, i) => sum + Number(i.qty || 0), 0)
}
