import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

/** OpenStreetMap with the rider's position and its accuracy circle. */
export default function MapView({ location }) {
  const box = useRef(null)
  const layers = useRef(null)

  useEffect(() => {
    const map = L.map(box.current, { zoomControl: true }).setView([location.lat, location.lng], 16)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)
    const area = L.circle([location.lat, location.lng], { radius: 0, color: '#3D7BEA', weight: 1, fillOpacity: 0.12 }).addTo(map)
    const dot = L.circleMarker([location.lat, location.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#3D7BEA', fillOpacity: 1 }).addTo(map)
    layers.current = { map, area, dot }
    return () => map.remove()
    // The map is created once; the effect below moves the rider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const { map, area, dot } = layers.current
    const at = [location.lat, location.lng]
    dot.setLatLng(at)
    area.setLatLng(at).setRadius(location.accuracy ?? 0)
    map.panTo(at)
  }, [location.lat, location.lng, location.accuracy])

  // isolate: keeps the map's z-index below dialogs.
  return <div ref={box} role="img" aria-label="Map showing the rider's location" className="isolate h-64 w-full rounded-control border border-line" />
}
