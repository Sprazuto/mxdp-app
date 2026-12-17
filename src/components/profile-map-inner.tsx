'use client'

/* Leaflet/OSM locator map — only ever imported client-side (parent wraps it
   in next/dynamic ssr:false). OSM raster tiles are already in the deployed
   CSP img-src (https://*.tile.openstreetmap.org); a Google Maps iframe would
   violate frame-src 'self', so Leaflet is the embed path that needs no CSP
   change and no API key. */
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { MapContainer, Marker, TileLayer } from 'react-leaflet'

/* Verified coordinate from the school's official Sekolah Kita Kemendikdasmen
   profile (matches siteSettings.mapsUrl CID 2532112295520695233). */
const CENTER: [number, number] = [-7.0906336, 107.7133233]

/* divIcon avoids Leaflet's default marker PNGs (broken under bundlers) and
   keeps the site palette — a deep-pink pin on the paper surface. */
const PIN = L.divIcon({
  className: 'profile-map__pin',
  html: '',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
})

export default function ProfileMapInner({ label }: { label: string }) {
  return (
    <MapContainer
      center={CENTER}
      zoom={16}
      className="profile-map__leaflet"
      attributionControl
      /* Locator map, not a navigation surface: wheel/double-tap/box zoom and
         drag panning are off so the section never traps page scroll —
         pinch (touchZoom) and the +/- control still work. */
      scrollWheelZoom={false}
      doubleClickZoom={false}
      boxZoom={false}
      keyboard={false}
      dragging={false}
      touchZoom
      zoomControl
    >
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <Marker position={CENTER} icon={PIN} title={label} />
    </MapContainer>
  )
}
