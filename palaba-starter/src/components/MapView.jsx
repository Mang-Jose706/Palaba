import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { DEFAULT_CENTER } from '../utils/location.js'

// A drawn pin (no image files, so nothing breaks when the app is bundled).
const pinIcon = L.divIcon({
  className: '',
  html: '<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#3D7BEA;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);transform:rotate(-45deg)"></div>',
  iconSize: [28, 28],
  iconAnchor: [14, 28],
})

/**
 * OpenStreetMap with the customer's pin.
 * @param {{ pin: { lat, lng, accuracy? } | null, editable?: boolean, onMove?: (lat, lng) => void, label?: string }} props
 *   editable: the pin can be dragged, and tapping the map moves it there.
 */
export default function MapView({ pin, editable = false, onMove, label = "Map of the customer's location" }) {
  const box = useRef(null)
  const layers = useRef(null)
  const moveRef = useRef(onMove)
  moveRef.current = onMove

  useEffect(() => {
    const start = pin ?? DEFAULT_CENTER
    const map = L.map(box.current, { zoomControl: true }).setView([start.lat, start.lng], pin ? 17 : DEFAULT_CENTER.zoom)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)
    const area = L.circle([start.lat, start.lng], { radius: 0, color: '#3D7BEA', weight: 1, fillOpacity: 0.1 }).addTo(map)
    // No pin yet: the marker stays hidden until the spot is placed.
    const marker = L.marker([start.lat, start.lng], { icon: pinIcon, draggable: editable, keyboard: false, opacity: pin ? 1 : 0 }).addTo(map)
    if (editable) {
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLatLng()
        moveRef.current?.(lat, lng)
      })
      map.on('click', (e) => moveRef.current?.(e.latlng.lat, e.latlng.lng))
    }
    layers.current = { map, area, marker }
    return () => map.remove()
    // The map is created once; the effect below moves the pin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!pin) return
    const { map, area, marker } = layers.current
    const at = [pin.lat, pin.lng]
    const far = map.distance(marker.getLatLng(), at) > 200 || marker.options.opacity === 0
    marker.setLatLng(at).setOpacity(1)
    area.setLatLng(at).setRadius(pin.accuracy ?? 0)
    if (far) map.setView(at, 17) // jumped (e.g. GPS found): zoom in on it
    else map.panTo(at)
  }, [pin?.lat, pin?.lng, pin?.accuracy]) // eslint-disable-line react-hooks/exhaustive-deps

  // isolate: keeps the map's z-index below dialogs.
  return <div ref={box} role="img" aria-label={label} className="isolate h-64 w-full rounded-control border border-line" />
}
