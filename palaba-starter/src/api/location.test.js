import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shareLocation, stopSharingLocation, completePickup, createOrder } from './index.js'
import { getOrder, getOrderByTrackingCode, updateOrder } from './orders.js'
import { resetData } from './store.js'
import sampleData from '../test/sampleData.js'
import { directionsUrl, liveLocation } from '../utils/location.js'
import { upcomingDays } from '../utils/format.js'

const here = { riderId: 'r-01', lat: 14.5995, lng: 120.9842, accuracy: 12 }
const newPickup = () =>
  createOrder({
    type: 'home_pickup',
    customer: { name: 'Test Customer', mobile: '0917 000 1111' },
    service: 'wash_dry',
    returnMethod: 'shop_pickup',
    paymentOption: 'after_weighing',
    riderId: 'r-01',
    pickup: { date: upcomingDays(1)[0].value, address: 'Purok 1' },
  })

beforeEach(() => {
  resetData(sampleData)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('rider GPS location', () => {
  it('is shown on public tracking without timestamps, and removed on stop', async () => {
    const o = await newPickup()
    await shareLocation(o.id, here)
    const t = await getOrderByTrackingCode(o.trackingCode)
    expect(t.location).toMatchObject({ lat: here.lat, lng: here.lng, stale: false })
    expect(JSON.stringify(t)).not.toMatch(/\d{4}-\d{2}-\d{2}T/)
    await stopSharingLocation(o.id, { riderId: 'r-01' })
    expect((await getOrderByTrackingCode(o.trackingCode)).location).toBeNull()
  })

  it('only the assigned rider can share, with real coordinates', async () => {
    const o = await newPickup()
    await expect(shareLocation(o.id, { ...here, riderId: 'r-02' })).rejects.toThrow(/not assigned/)
    await expect(shareLocation(o.id, { ...here, riderId: undefined })).rejects.toThrow(/not assigned/)
    await expect(shareLocation(o.id, { ...here, lat: 200 })).rejects.toThrow(/location/)
  })

  it('ends when the trip ends or the rider changes', async () => {
    const o = await newPickup()
    await shareLocation(o.id, here)
    await updateOrder(o.id, { riderId: 'r-02' })
    expect((await getOrder(o.id)).live).toBeNull()
    await shareLocation(o.id, { ...here, riderId: 'r-02' })
    await completePickup(o.id, { riderId: 'r-02' })
    expect((await getOrder(o.id)).live).toBeNull()
    await expect(shareLocation(o.id, { ...here, riderId: 'r-02' })).rejects.toThrow(/trip/)
  })

  it('builds a Google Maps directions link for the rider', () => {
    expect(directionsUrl('Purok 1, San Jose')).toBe('https://www.google.com/maps/dir/?api=1&destination=Purok%201%2C%20San%20Jose')
  })

  it('is marked paused when old', () => {
    const order = { status: 'out_for_delivery', live: { lat: 1, lng: 1, at: new Date(Date.now() - 600_000).toISOString() } }
    expect(liveLocation(order).stale).toBe(true)
  })
})
