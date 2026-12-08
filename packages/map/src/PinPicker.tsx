import React, { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { MagnifyingGlass, MapPin, Check, CircleNotch } from '@phosphor-icons/react';

export interface PinPickerProps {
  initialLat?: number;
  initialLng?: number;
  mapboxToken?: string;
  onConfirm?: (lat: number, lng: number, address: string) => void;
  onLocationChange?: (lat: number, lng: number, address: string) => void;
  hideConfirmButton?: boolean;
  onMapReady?: (map: mapboxgl.Map) => void;
  height?: string;
  flyToCoords?: { lat: number; lng: number } | null;
  className?: string;
}

const getIsDark = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

const getMapboxStyle = (isDark: boolean) =>
  isDark ? 'mapbox://styles/mapbox/dark-v11' : 'mapbox://styles/mapbox/light-v11';

export const PinPicker: React.FC<PinPickerProps> = ({
  initialLat = 12.1328,
  initialLng = -86.2504,
  mapboxToken,
  onConfirm,
  onLocationChange,
  hideConfirmButton = false,
  onMapReady,
  height = '380px',
  flyToCoords,
  className = '',
}) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const [isDark, setIsDark] = useState<boolean>(getIsDark);
  const currentStyleRef = useRef<string>(getMapboxStyle(getIsDark()));
  
  const [currentLat, setCurrentLat] = useState(initialLat);
  const [currentLng, setCurrentLng] = useState(initialLng);
  const [currentAddress, setCurrentAddress] = useState('Obteniendo dirección...');
  const [isGeocoding, setIsGeocoding] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const effectiveToken =
    mapboxToken ||
    (import.meta as any).env?.VITE_MAPBOX_TOKEN ||
    '';

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const html = document.documentElement;
    const sync = () => setIsDark(html.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mapContainer.current || !effectiveToken) return;

    mapboxgl.accessToken = effectiveToken;
    const initialStyle = getMapboxStyle(getIsDark());
    currentStyleRef.current = initialStyle;
    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: initialStyle,
      center: [initialLng, initialLat],
      zoom: 15,
      attributionControl: false,
    });
    
    mapRef.current = map;

    map.on('load', () => {
      map.resize();
      onMapReady?.(map);
    });

    const timer1 = setTimeout(() => map.resize(), 100);
    const timer2 = setTimeout(() => map.resize(), 300);
    const timer3 = setTimeout(() => map.resize(), 600);

    let resizeObserver: ResizeObserver | null = null;
    if (mapContainer.current && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.resize();
      });
      resizeObserver.observe(mapContainer.current);
    }

    map.on('move', () => {
      const center = map.getCenter();
      setCurrentLat(center.lat);
      setCurrentLng(center.lng);
    });

    map.on('moveend', () => {
      const center = map.getCenter();
      setCurrentLat(center.lat);
      setCurrentLng(center.lng);
      fetchReverseGeocode(center.lng, center.lat);
    });

    fetchReverseGeocode(initialLng, initialLat);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
      if (resizeObserver) resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [effectiveToken]);

  useEffect(() => {
    const nextStyle = getMapboxStyle(isDark);
    if (!mapRef.current || currentStyleRef.current === nextStyle) return;
    currentStyleRef.current = nextStyle;
    mapRef.current.setStyle(nextStyle);
  }, [isDark]);

  useEffect(() => {
    if (!mapRef.current || !flyToCoords) return;
    if (isNaN(flyToCoords.lat) || isNaN(flyToCoords.lng)) return;

    mapRef.current.flyTo({
      center: [flyToCoords.lng, flyToCoords.lat],
      zoom: 16,
      essential: true,
    });
    setCurrentLat(flyToCoords.lat);
    setCurrentLng(flyToCoords.lng);
    fetchReverseGeocode(flyToCoords.lng, flyToCoords.lat);
  }, [flyToCoords]);

  useEffect(() => {
    onLocationChange?.(currentLat, currentLng, currentAddress);
  }, [currentLat, currentLng, currentAddress, onLocationChange]);

  const fetchReverseGeocode = async (lng: number, lat: number) => {
    setIsGeocoding(true);
    try {
      const res = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${effectiveToken}`
      );
      const data = await res.json();
      if (data.features && data.features.length > 0) {
        setCurrentAddress(data.features[0].place_name);
      } else {
        setCurrentAddress('Ubicación seleccionada');
      }
    } catch {
      setCurrentAddress('Ubicación seleccionada');
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.trim().length < 3) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const res = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
          query
        )}.json?access_token=${effectiveToken}&country=ni`
      );
      const data = await res.json();
      setSearchResults(data.features || []);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const selectResult = (feature: any) => {
    const [lng, lat] = feature.center;
    if (mapRef.current) {
      mapRef.current.flyTo({ center: [lng, lat], zoom: 16, essential: true });
    }
    setCurrentLat(lat);
    setCurrentLng(lng);
    setCurrentAddress(feature.place_name || feature.text);
    setSearchQuery('');
    setSearchResults([]);
  };

  return (
    <div
      data-map-style={isDark ? 'dark-v11' : 'light-v11'}
      className={`relative w-full rounded-2xl overflow-hidden border shadow-xs flex flex-col ${className}`}
      style={{
        height,
        position: 'relative',
        borderColor: 'rgb(var(--nx-border-strong, 214 214 214))',
        backgroundColor: 'rgb(var(--nx-surface-2, 245 245 245))',
      }}
    >
      <div
        ref={mapContainer}
        className="w-full h-full"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100%',
          height: '100%',
        }}
      />

      <div
        style={{
          position: 'absolute',
          top: '10px',
          left: '10px',
          right: '10px',
          zIndex: 40,
        }}
      >
        <div
          className="relative shadow-md rounded-xl border flex items-center"
          style={{
            backgroundColor: 'rgb(var(--nx-surface, 255 255 255))',
            borderColor: 'rgb(var(--nx-border-strong, 214 214 214))',
          }}
        >
          <MagnifyingGlass
            size={16}
            className="pointer-events-none shrink-0"
            style={{ position: 'absolute', left: '12px', color: 'rgb(var(--nx-ink-3, 115 115 115))' }}
          />
          <input
            type="text"
            className="w-full bg-transparent rounded-xl pl-9 pr-8 py-2.5 text-xs focus:outline-none transition-all"
            style={{ color: 'rgb(var(--nx-ink, 15 15 15))' }}
            placeholder="Buscar calle, barrio o lugar..."
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
          />
          {isSearching && (
            <CircleNotch
              size={14}
              className="animate-spin shrink-0"
              style={{ position: 'absolute', right: '12px', color: 'rgb(var(--nx-ink-3, 115 115 115))' }}
            />
          )}
        </div>

        {searchResults.length > 0 && (
          <div
            className="mt-1.5 border rounded-xl shadow-xl max-h-48 overflow-y-auto"
            style={{
              position: 'relative',
              zIndex: 50,
              backgroundColor: 'rgb(var(--nx-surface, 255 255 255))',
              borderColor: 'rgb(var(--nx-border, 235 235 235))',
            }}
          >
            {searchResults.map((res) => (
              <button
                key={res.id}
                type="button"
                className="w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer border-b last:border-b-0"
                style={{ borderColor: 'rgb(var(--nx-border, 235 235 235))' }}
                onClick={() => selectResult(res)}
              >
                <MapPin
                  size={15}
                  className="shrink-0 mt-0.5"
                  weight="fill"
                  style={{ color: 'rgb(var(--nx-ink-3, 115 115 115))' }}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-xs" style={{ color: 'rgb(var(--nx-ink, 15 15 15))' }}>
                    {res.text}
                  </p>
                  <p className="text-xs leading-snug break-words" style={{ color: 'rgb(var(--nx-ink-2, 92 92 92))' }}>
                    {res.place_name}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        className="pointer-events-none select-none flex flex-col items-center justify-center"
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -100%)',
          zIndex: 35,
        }}
      >
        <div className="relative flex flex-col items-center">
          <div className="bg-gray-950/90 text-white text-xs font-bold px-2.5 py-0.5 rounded-md shadow-md mb-1 whitespace-nowrap tracking-wide flex items-center gap-1 border border-white/20">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
            <span>Fijar acá</span>
          </div>

          <div className="relative">
            <MapPin
              size={46}
              weight="fill"
              className="text-rose-600 drop-shadow-[0_6px_10px_rgba(225,29,72,0.5)]"
            />
          </div>

          <div className="relative flex items-center justify-center -mt-1">
            <span
              className="w-4 h-4 rounded-full bg-rose-500/35 ring-2 ring-rose-500 animate-ping"
              style={{ position: 'absolute' }}
            />
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 border-2 border-white shadow-xs" />
          </div>
        </div>
      </div>

      <div
        className="pointer-events-none"
        style={{
          position: 'absolute',
          bottom: '10px',
          left: '10px',
          right: '10px',
          zIndex: 30,
        }}
      >
        <div
          className="backdrop-blur-xs border rounded-xl px-3.5 py-2 shadow-md flex items-center gap-2.5"
          style={{
            backgroundColor: 'rgb(var(--nx-surface, 255 255 255) / 0.95)',
            borderColor: 'rgb(var(--nx-border-strong, 214 214 214))',
          }}
        >
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
          <p
            className="text-xs font-semibold flex-1 leading-snug break-words"
            style={{ color: 'rgb(var(--nx-ink, 15 15 15))' }}
          >
            {isGeocoding ? 'Obteniendo dirección del mapa...' : currentAddress}
          </p>
        </div>
      </div>

      {!hideConfirmButton && (
        <div
          className="border-t p-3.5 shrink-0"
          style={{
            position: 'relative',
            zIndex: 30,
            backgroundColor: 'rgb(var(--nx-surface, 255 255 255))',
            borderColor: 'rgb(var(--nx-border, 235 235 235))',
          }}
        >
          <button
            type="button"
            onClick={() => onConfirm?.(currentLat, currentLng, currentAddress)}
            className="w-full active:scale-[0.99] rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer hover:opacity-90"
            style={{
              backgroundColor: 'rgb(var(--nx-btn-primary-bg, 15 15 15))',
              color: 'rgb(var(--nx-btn-primary-ink, 255 255 255))',
            }}
          >
            <Check size={16} weight="bold" />
            Confirmar ubicación
          </button>
        </div>
      )}
    </div>
  );
};
