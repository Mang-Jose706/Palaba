/** New order page, pre-filled from an earlier order. */
export function rebookLink(order) {
  const type = order.type === 'home_pickup' ? 'type=pickup&' : ''
  return `/orders/new?${type}from=${encodeURIComponent(order.id)}`
}
