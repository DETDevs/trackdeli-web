import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { createRiderMarker } from 'map';
import { ActiveRiderItem } from '../../hooks/useRiders';
import { useAppTheme } from '../../lib/theme';

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN;

const getMapStyle = (resolvedTheme: 'light' | 'dark') =>
  resolvedTheme === 'dark'
    ? 'mapbox://styles/mapbox/dark-v11'
    : 'mapbox://styles/mapbox/light-v11';

interface MapboxRidersMapProps {
  riders: ActiveRiderItem[];
  centerLat?: number;
  centerLng?: number;
  height?: string;
}

export const MapboxRidersMap = ({
  riders,
  centerLat = 12.1364,
  centerLng = -86.2504,
  height = 'h-80',
}: MapboxRidersMapProps) => {
  const { resolvedTheme } = useAppTheme();
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const currentStyleRef = useRef<string>(getMapStyle(resolvedTheme));

  useEffect(() => {
    if (!mapContainer.current) return;

    const initialStyle = getMapStyle(resolvedTheme);
    currentStyleRef.current = initialStyle;

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: initialStyle,
      center: [centerLng, centerLat],
      zoom: 12,
    });

    map.current.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const nextStyle = getMapStyle(resolvedTheme);
    if (!map.current || currentStyleRef.current === nextStyle) return;
    currentStyleRef.current = nextStyle;
    map.current.setStyle(nextStyle);
  }, [resolvedTheme]);

  useEffect(() => {
    if (!map.current) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (riders.length === 0) return;

    const bounds = new mapboxgl.LngLatBounds();
    let hasValidCoords = false;

    riders.forEach((rider) => {
      if (!rider.currentLatitude || !rider.currentLongitude) return;

      hasValidCoords = true;
      bounds.extend([rider.currentLongitude, rider.currentLatitude]);

      const el = createRiderMarker({ vehicleType: rider.vehicleType, isLive: true });

      const popupContent = `
        <div style="font-family: Inter, sans-serif; padding: 2px;">
          <p style="font-weight: 600; font-size: 13px; margin: 0 0 2px 0; color: rgb(var(--nx-ink));">
            ${rider.name}
          </p>
          <p style="font-size: 12px; margin: 0; color: rgb(var(--nx-ink-2));">
            ${
              rider.currentOrder
                ? `En entrega: ${rider.currentOrder.businessName} (${rider.currentOrder.status})`
                : 'Disponible para pedidos'
            }
          </p>
        </div>
      `;

      const popup = new mapboxgl.Popup({ offset: 12, closeButton: false }).setHTML(
        popupContent
      );

      const marker = new mapboxgl.Marker({ element: el })
        .setLngLat([rider.currentLongitude, rider.currentLatitude])
        .setPopup(popup)
        .addTo(map.current!);

      markersRef.current.push(marker);
    });

    if (hasValidCoords && riders.length > 1) {
      map.current.fitBounds(bounds, {
        padding: { top: 40, bottom: 40, left: 40, right: 40 },
        maxZoom: 15,
      });
    } else if (hasValidCoords && riders.length === 1) {
      map.current.flyTo({
        center: [riders[0].currentLongitude!, riders[0].currentLatitude!],
        zoom: 14,
      });
    }
  }, [riders]);

  return (
    <div
      data-map-style={resolvedTheme === 'dark' ? 'dark-v11' : 'light-v11'}
      className={`w-full ${height} rounded-xl overflow-hidden relative border border-nx-border bg-nx-surface-2`}
    >
      <div ref={mapContainer} className="w-full h-full" />
    </div>
  );
};
