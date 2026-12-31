import { createContext, useContext, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AlertTriangle } from 'lucide-react';

const MapContext = createContext({
  hasApiKey: false,
  mapError: null,
  setMapError: () => {},
});

export function useWmMapState() {
  return useContext(MapContext);
}

export function WmMapProvider({ children }) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const [mapError, setMapError] = useState(null);

  useEffect(() => {
    const prev = window.gm_authFailure;
    window.gm_authFailure = () => {
      setMapError('Google Maps authentication or quota error. Verify VITE_GOOGLE_MAPS_API_KEY and billing restrictions.');
      if (typeof prev === 'function') prev();
    };
    return () => {
      window.gm_authFailure = prev;
    };
  }, []);

  if (!apiKey) {
    return (
      <MapContext.Provider value={{ hasApiKey: false, mapError: 'Missing VITE_GOOGLE_MAPS_API_KEY', setMapError }}>
        {children}
      </MapContext.Provider>
    );
  }

  return (
    <MapContext.Provider value={{ hasApiKey: true, mapError, setMapError }}>
      <APIProvider
        apiKey={apiKey}
        libraries={['routes', 'places', 'marker']}
        onLoad={() => setMapError(null)}
        onError={() => setMapError('Unable to load Google Maps JavaScript API.')}
      >
        {mapError && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <AlertTriangle size={14} className="shrink-0 text-amber-700" />
            <span>{mapError} Dashboard KPIs and stock tables remain fully operational.</span>
          </div>
        )}
        {children}
      </APIProvider>
    </MapContext.Provider>
  );
}
