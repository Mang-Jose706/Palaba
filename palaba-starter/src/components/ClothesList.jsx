import { countPieces } from '../utils/clothes.js'

/** Read-only list of clothes with the piece count. */
export default function ClothesList({ items = [], empty = null }) {
  if (!items.length) return empty ? <p className="text-sm text-muted">{empty}</p> : null
  const pieces = countPieces(items)
  return (
    <dl className="flex flex-col gap-1.5 text-sm">
      {items.map((i) => (
        <div key={i.name} className="flex justify-between gap-4">
          <dt className="text-muted">{i.name}</dt>
          <dd className="text-navy">× {i.qty}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-line pt-2 font-semibold text-navy">
        <dt>Total</dt>
        <dd>
          {pieces} {pieces === 1 ? 'piece' : 'pieces'}
        </dd>
      </div>
    </dl>
  )
}
