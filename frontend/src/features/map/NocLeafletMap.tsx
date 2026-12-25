import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  RESOURCE_STATUS_META,
  type NetworkResourceItem,
  type PopItem,
  type ResourceStatus,
} from '@/types/network';

export type MapLayerType = 'dark' | 'osm' | 'satellite';

const TILE_LAYERS: Record<MapLayerType, { url: string; attribution: string }> = {
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
};

function statusPriority(status: ResourceStatus): number {
  switch (status) {
    case 'DOWN':
      return 4;
    case 'DEGRADED':
      return 3;
    case 'MAINTENANCE':
      return 2;
    case 'UP':
      return 1;
    default:
      return 0;
  }
}

export function NocLeafletMap({
  pops,
  resources,
  layer,
  pickMode,
  selectedResourceId,
  onSelectResource,
  onSelectPop,
  onPickCoords,
}: {
  pops: PopItem[];
  resources: NetworkResourceItem[];
  layer: MapLayerType;
  pickMode: boolean;
  selectedResourceId: string | null;
  onSelectResource: (resource: NetworkResourceItem) => void;
  onSelectPop: (pop: PopItem) => void;
  onPickCoords: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);

  const callbacksRef = useRef({ onSelectResource, onSelectPop, onPickCoords, pickMode });
  callbacksRef.current = { onSelectResource, onSelectPop, onPickCoords, pickMode };

  // Inicializa o mapa
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-14.235, -51.925],
      zoom: 4,
      zoomControl: true,
    });

    tileRef.current = L.tileLayer(TILE_LAYERS[layer].url, {
      attribution: TILE_LAYERS[layer].attribution,
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (callbacksRef.current.pickMode) {
        callbacksRef.current.onPickCoords(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6)),
        );
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      markersLayerRef.current = null;
      fittedRef.current = false;
    };
  }, []);

  // Cursor em modo seleção
  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.style.cursor = pickMode ? 'crosshair' : '';
  }, [pickMode]);

  // Troca camada
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    tileRef.current = L.tileLayer(TILE_LAYERS[layer].url, {
      attribution: TILE_LAYERS[layer].attribution,
      maxZoom: 19,
    }).addTo(map);
  }, [layer]);

  // Atualiza marcadores de POPs e Recursos
  useEffect(() => {
    const map = mapRef.current;
    const group = markersLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: [number, number][] = [];

    // Agrupa recursos por POP para mostrar badge consolidado
    const resourcesByPop = new Map<string, NetworkResourceItem[]>();
    const standaloneResources: NetworkResourceItem[] = [];

    for (const r of resources) {
      if (r.effectiveLatitude === null || r.effectiveLongitude === null) continue;
      if (r.popId && r.latitude === null && r.longitude === null) {
        const list = resourcesByPop.get(r.popId) ?? [];
        list.push(r);
        resourcesByPop.set(r.popId, list);
      } else {
        standaloneResources.push(r);
      }
    }

    for (const pop of pops) {
      bounds.push([pop.latitude, pop.longitude]);
      const popResources = resourcesByPop.get(pop.id) ?? [];
      let worstStatus: ResourceStatus = 'UNKNOWN';
      for (const r of popResources) {
        if (statusPriority(r.status) > statusPriority(worstStatus)) {
          worstStatus = r.status;
        }
      }
      const meta = RESOURCE_STATUS_META[worstStatus];
      const pulse = worstStatus === 'DOWN' ? 'animation: noc-pulse 1.5s infinite;' : '';
      const countLabel = popResources.length > 0 ? String(popResources.length) : 'P';

      const icon = L.divIcon({
        className: 'noc-marker-wrapper',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `<div style="width:34px;height:34px;border-radius:9999px;background:${meta.color};border:3px solid #0b1120;box-shadow:0 0 12px ${meta.color}88;display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;${pulse}">${countLabel}</div>`,
      });

      const marker = L.marker([pop.latitude, pop.longitude], { icon });
      marker.on('click', () => {
        if (callbacksRef.current.pickMode) return;
        callbacksRef.current.onSelectPop(pop);
      });
      marker.addTo(group);
    }

    for (const res of standaloneResources) {
      if (res.effectiveLatitude === null || res.effectiveLongitude === null) continue;
      bounds.push([res.effectiveLatitude, res.effectiveLongitude]);
      const meta = RESOURCE_STATUS_META[res.status];
      const isSelected = res.id === selectedResourceId;
      const ring = isSelected ? 'outline:3px solid #38bdf8;outline-offset:2px;' : '';
      const pulse = res.status === 'DOWN' ? 'animation: noc-pulse 1.5s infinite;' : '';

      const icon = L.divIcon({
        className: 'noc-marker-wrapper',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `<div style="width:24px;height:24px;border-radius:6px;background:${meta.color};border:2px solid #0b1120;box-shadow:0 0 10px ${meta.color}88;${ring}${pulse}"></div>`,
      });

      const marker = L.marker([res.effectiveLatitude, res.effectiveLongitude], { icon });
      marker.on('click', () => {
        if (callbacksRef.current.pickMode) return;
        callbacksRef.current.onSelectResource(res);
      });
      marker.addTo(group);
    }

    if (!fittedRef.current && bounds.length > 0) {
      if (bounds.length === 1) {
        map.setView(bounds[0], 13);
      } else {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      }
      fittedRef.current = true;
    }
  }, [pops, resources, selectedResourceId]);

  return (
    <>
      <style>{`
        @keyframes noc-pulse {
          0% { transform: scale(1); }
          50% { transform: scale(1.16); }
          100% { transform: scale(1); }
        }
        .noc-marker-wrapper { background: transparent; border: none; }
        .leaflet-container { background: #0b1120; font-family: inherit; }
      `}</style>
      <div ref={containerRef} className="h-full w-full" />
    </>
  );
}
