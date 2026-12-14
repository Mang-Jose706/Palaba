import { beforeEach, describe, expect, it, vi } from 'vitest'
import { completePickup, createOrder, getRiderTrip, pinCustomerLocation, setCustomerPin } from './index.js'
import { getOrder, getOrderByTrackingCode, pinLocationByTrackingCode } from './orders.js'
import { getData, resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { customerPin, directionsUrl } from '../utils/location.js'
import { upcomingDays } from '../utils/format.js'

const spot = { lat: 14.5995, lng: 120.9842, accuracy: 12 }
const mobile = '0917 000 1111'
const newPickup = (customer = { name: 'Test Customer', mobile }) =>
  createOrder({
    type: 'home_pickup',
    customer,
    service: 'wash_dry',
    returnMethod: 'shop_pickup',
    paymentOption: 'after_weighing',
    riderId: 'r-01',
    pickup: { date: upcomingDays(1)[0].value, address: 'Purok 1' },
  })
const pinOf = async (orderId) => customerPin((await getOrder(orderId)).customer)

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('customer location pin', () => {
  it('the customer pins from the tracking link; the page never shows the coordinates', async () => {
    const o = await newPickup()
    expect((await getOrderByTrackingCode(o.trackingCode)).pin).toEqual({ canPin: true, pinned: false, by: null })
    await pinLocationByTrackingCode(o.trackingCode, spot)
    const t = await getOrderByTrackingCode(o.trackingCode)
    expect(t.pin).toEqual({ canPin: true, pinned: true, by: 'customer' })
    expect(JSON.stringify(t)).not.toContain('120.98')
    expect(await pinOf(o.id)).toMatchObject({ lat: spot.lat, lng: spot.lng, accuracy: 12, by: 'customer' })
  })

  it('only for orders with a trip to the door, still ahead, with real coordinates', async () => {
    const dropOff = await createOrder({ type: 'drop_off', customer: { name: 'Walk In', mobile: '09170002222' }, service: 'wash_dry', kg: 3, paymentOption: 'pay_at_pickup' })
    expect((await getOrderByTrackingCode(dropOff.trackingCode)).pin.canPin).toBe(false)
    await expect(pinLocationByTrackingCode(dropOff.trackingCode, spot)).rejects.toThrow(/no pickup or delivery/)
    const o = await newPickup()
    await expect(pinLocationByTrackingCode(o.trackingCode, { lat: 200, lng: 1 })).rejects.toThrow(/not valid/)
    await expect(pinLocationByTrackingCode('nope', spot)).rejects.toThrow(/not found/)
  })

  it('the rider pins at the door only when the customer has no pin, during their own trip', async () => {
    const o = await newPickup()
    await expect(pinCustomerLocation(o.id, { ...spot, riderId: 'r-02' })).rejects.toThrow(/not assigned/)
    const trip = await pinCustomerLocation(o.id, { ...spot, riderId: 'r-01' })
    expect(customerPin(trip.customer).by).toBe('rider')
    await expect(pinCustomerLocation(o.id, { ...spot, riderId: 'r-01' })).rejects.toThrow(/already has a pinned/)
    await completePickup(o.id, { riderId: 'r-01' })
    await setCustomerPin(o.customerId, { remove: true })
    await expect(pinCustomerLocation(o.id, { ...spot, riderId: 'r-01' })).rejects.toThrow(/already done/)
  })

  it('is kept on the customer, so the next order goes straight there', async () => {
    const first = await newPickup()
    await pinLocationByTrackingCode(first.trackingCode, spot)
    const customerId = first.customerId
    const next = await createOrder({
      type: 'home_pickup',
      customerId,
      service: 'wash_dry',
      returnMethod: 'shop_pickup',
      paymentOption: 'after_weighing',
      riderId: 'r-01',
      pickup: { date: upcomingDays(2)[1].value, address: 'Purok 1' },
    })
    const trip = await getRiderTrip(next.id, 'r-01')
    expect(customerPin(trip.customer)).toMatchObject({ lat: spot.lat, by: 'customer' })
    expect((await getOrderByTrackingCode(next.trackingCode)).pin.pinned).toBe(true)
  })

  it('staff can place, move and remove a pin', async () => {
    const o = await newPickup()
    await setCustomerPin(o.customerId, { lat: 14.6, lng: 121 })
    expect(await pinOf(o.id)).toMatchObject({ lat: 14.6, lng: 121, by: 'staff' })
    await setCustomerPin(o.customerId, { remove: true })
    expect(await pinOf(o.id)).toBeNull()
    expect(getData().customers.find((c) => c.id === o.customerId).pinnedBy).toBeNull()
  })

  it('Navigate goes to the pin, or searches the address when there is none', () => {
    expect(directionsUrl('Purok 1, San Jose')).toBe('https://www.google.com/maps/dir/?api=1&destination=Purok%201%2C%20San%20Jose')
    expect(directionsUrl('Purok 1', { lat: 14.5995, lng: 120.9842 })).toBe('https://www.google.com/maps/dir/?api=1&destination=14.5995%2C120.9842')
  })
})
