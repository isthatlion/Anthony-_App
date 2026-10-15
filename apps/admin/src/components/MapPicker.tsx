import L from 'leaflet';
import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';

// Leaflet's default marker images don't survive bundling; use a simple SVG pin instead.
const pin = L.divIcon({
  className: '',
  html: `<svg width="30" height="42" viewBox="0 0 30 42" xmlns="http://www.w3.org/2000/svg"><path d="M15 0C6.7 0 0 6.7 0 15c0 11.2 15 27 15 27s15-15.8 15-27C30 6.7 23.3 0 15 0z" fill="#23407a"/><circle cx="15" cy="15" r="6" fill="#fff"/></svg>`,
  iconSize: [30, 42],
  iconAnchor: [15, 42],
});

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], Math.max(map.getZoom(), 16));
  }, [lat, lng, map]);
  return null;
}

function ClickToMove({ onChange }: { onChange: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onChange(e.latlng.lat, e.latlng.lng) });
  return null;
}

/** Map with a draggable pin. Click the map or drag the pin onto the church building. */
export function MapPicker({ lat, lng, onChange }: { lat: number; lng: number; onChange: (lat: number, lng: number) => void }) {
  const handlers = useMemo(
    () => ({
      dragend(e: L.DragEndEvent) {
        const p = (e.target as L.Marker).getLatLng();
        onChange(p.lat, p.lng);
      },
    }),
    [onChange],
  );
  return (
    <div className="map" aria-label="Map: click or drag the pin onto the church">
      <MapContainer center={[lat, lng]} zoom={16} style={{ height: '100%' }} scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={[lat, lng]} draggable eventHandlers={handlers} icon={pin} />
        <Recenter lat={lat} lng={lng} />
        <ClickToMove onChange={onChange} />
      </MapContainer>
    </div>
  );
}
