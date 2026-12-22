import { Link } from 'react-router-dom'
import { PackageOpen } from 'lucide-react'
import useApiData from './useApiData.js'
import { cx, focusRing } from './cx.js'
import { getInventorySummary } from '../api/index.js'

/** Dashboard strip: supplies running low or out, and machines that aren't working. Hidden when all is well. */
export default function InventoryAlert() {
  const summary = useApiData(() => getInventorySummary(), [])
  const s = summary.data
  if (!s) return null
  const low = s.outSupplies.length + s.lowSupplies.length
  const broken = s.brokenMachines.length
  if (!low && !broken) return null
  const parts = []
  if (s.outSupplies.length) parts.push(`${s.outSupplies.length} out of stock`)
  if (s.lowSupplies.length) parts.push(`${s.lowSupplies.length} running low`)
  const supplyText = parts.join(', ')
  const machineText = broken ? `${broken} ${broken === 1 ? 'machine needs' : 'machines need'} attention` : ''
  return (
    <Link
      to={broken && !low ? '/inventory?tab=machines' : '/inventory'}
      className={cx('flex items-center gap-3 rounded-card border border-warning-fg/30 bg-warning-bg px-4 py-3 text-sm text-warning-fg', focusRing)}
    >
      <PackageOpen className="size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <strong>Inventory:</strong> {[supplyText && `${supplyText} (supplies)`, machineText].filter(Boolean).join(' · ')}
      </span>
      <span className="shrink-0 font-semibold underline">Open</span>
    </Link>
  )
}
