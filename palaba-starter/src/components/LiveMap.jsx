import { Suspense, lazy } from 'react'
import { cx } from './cx.js'
import { ageLabel } from '../utils/location.js'

// The map library loads only when a map is shown.
const MapView = lazy(() => import('./MapView.jsx'))

export default function LiveMap({ location, className }) {
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <Suspense fallback={<p className="h-64 text-sm text-muted">Loading map…</p>}>
        <MapView location={location} />
      </Suspense>
      <p className="text-[13px] text-muted">
        {location.stale ? 'Location paused. Last seen ' : 'Rider location updated '}
        {ageLabel(location.ageSeconds)}.
      </p>
    </div>
  )
}
