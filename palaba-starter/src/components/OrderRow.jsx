import { Link } from 'react-router-dom'
import Button from './Button.jsx'
import Badge, { OverdueBadge, PaymentBadge, StatusBadge, UnclaimedBadge } from './Badge.jsx'
import { cx, focusRing } from './cx.js'
import { isHomeDelivery, isOverdue, nextAction, openTripIssue } from '../utils/orderRules.js'
import { formatShortDate, fromDateKey, toDateKey } from '../utils/format.js'
import { bulkyCount, roundKg, serviceLabel } from '../utils/pricing.js'
import { timeLabel } from '../utils/orderDisplay.js'
import { overflowOf } from '../utils/capacity.js'
import { useFromHere } from './backTo.js'

/** "Wash, dry & fold · 6 kg" or "… · to weigh". */
export function serviceSummary(order) {
  const kg = roundKg(order.kg)
  const pieces = bulkyCount(order.bulky)
  const bulky = pieces ? (order.bulky.length === 1 ? `${order.bulky[0].qty} ${order.bulky[0].label.toLowerCase()}` : `${pieces} bulky items`) : ''
  if (pieces && order.kg === 0) return `${serviceLabel(order.service)} · ${bulky}`
  return `${serviceLabel(order.service)} · ${kg ? `${kg} kg` : 'to weigh'}${bulky ? ` + ${bulky}` : ''}`
}

/**
 * What happens next when staff have no button (the rider or customer acts):
 * "1:00–3:00 PM · Arnel" (pickup) / "With rider Arnel" (delivery).
 */
export function tripSummary(order) {
  const rider = order.rider?.name?.split(' ')[0]
  if (order.status === 'pickup_scheduled') {
    const date = order.pickup?.date
    const day = date && date !== toDateKey(new Date()) ? formatShortDate(fromDateKey(date)) : null
    return [day, rider].filter(Boolean).join(' · ')
  }
  if (order.status === 'picked_up') return rider ? `With rider ${rider}, on the way to the shop` : 'On the way to the shop'
  if (order.status === 'out_for_delivery') return rider ? `With rider ${rider}` : 'Out for delivery'
  return ''
}

/**
 * One order on the Dashboard board: customer + code, service, payment badge
 * and exactly ONE next-step button from orderRules.nextAction.
 *
 * @param {{ order: object, settings?: object, onAction?: (action: object, order: object) => void, showStatus?: boolean }} props
 *   `order` comes from the API (has `customer`).
 */
export default function OrderRow({ order, settings, onAction, showStatus = false, className }) {
  const fromHere = useFromHere()
  const action = nextAction(order)
  return (
    <div
      className={cx(
        // Phones: a card (name + code, service, badges, full-width button).
        'flex flex-col gap-2 p-4',
        // Urgent rows stand out: red edge for overdue, orange for rush.
        isOverdue(order) ? 'border-l-4 border-l-danger-fg' : order.rush ? 'border-l-4 border-l-warning-fg' : 'border-l-4 border-l-transparent',
        // Desktop: one row in four columns. Fixed customer column so the
        // service and badges start at the same x on every row.
        'md:grid md:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1.2fr)_10.5rem] md:items-center md:gap-6 md:px-5',
        className,
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-3 md:block">
        <Link
          to={`/orders/${order.id}`}
          state={fromHere}
          className={cx('block truncate rounded-sm font-medium text-navy hover:text-accent', focusRing)}
        >
          {order.customer?.name ?? 'Customer'}
        </Link>
        <span className="shrink-0 text-sm text-muted">{order.id}</span>
      </div>

      <div className="min-w-0 text-sm">
        <p className="truncate text-navy">{serviceSummary(order)}</p>
        <p className="truncate text-[13px] text-muted">{timeLabel(order)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showStatus && <StatusBadge status={order.status} />}
        {order.rush && <Badge tone="danger">Rush</Badge>}
        {overflowOf(order) > 0 && <Badge tone="warning">Temporary slot</Badge>}
        <OverdueBadge order={order} />
        <PaymentBadge order={order} />
        {order.status === 'received' && order.washDate > toDateKey(new Date()) && <Badge tone="neutral">Wash {formatShortDate(fromDateKey(order.washDate))}</Badge>}
        {isHomeDelivery(order) && ['received', 'in_progress', 'ready'].includes(order.status) && (
          <Badge tone="info">Delivery{order.rider?.name ? ` · ${order.rider.name.split(' ')[0]}` : ''}</Badge>
        )}
        <UnclaimedBadge order={order} settings={settings} />
        {openTripIssue(order) && (
          <Badge tone="danger">{openTripIssue(order).trip === 'pickup' ? 'Pickup' : 'Delivery'} not done</Badge>
        )}
        {order.status === 'pickup_scheduled' && order.pickup?.date < toDateKey(new Date()) && <Badge tone="danger">Overdue</Badge>}
      </div>

      <div className="flex md:justify-end">
        {action ? (
          <Button
            variant="secondary"
            className="mt-1 w-full md:mt-0 md:max-w-36"
            onClick={() => onAction?.(action, order)}
            aria-label={`${action.label}: ${order.id}`}
          >
            {action.label}
          </Button>
        ) : (
          <span className="text-[13px] leading-5 whitespace-nowrap text-muted md:text-right">{tripSummary(order)}</span>
        )}
      </div>
    </div>
  )
}

/**
 * Wrapper for OrderRows: separate cards on phones, one bordered list with
 * dividers on desktop.
 */
export function OrderList({ children, className }) {
  return (
    <div
      className={cx(
        'flex flex-col gap-3 max-md:[&>*]:rounded-card max-md:[&>*]:border max-md:[&>*]:border-line max-md:[&>*]:bg-surface',
        'md:gap-0 md:divide-y md:divide-line md:overflow-hidden md:rounded-card md:border md:border-line md:bg-surface',
        className,
      )}
    >
      {children}
    </div>
  )
}
