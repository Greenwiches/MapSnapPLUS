import { useEffect, useRef } from 'react';
import { MapController } from '../map/MapController';
import { useAppStore } from '../store/useAppStore';

export function MapCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MapController | null>(null);

  const settings = useAppStore((s) => s.settings);
  const layers = useAppStore((s) => s.layers);
  const pois = useAppStore((s) => s.pois);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const selectedPoiId = useAppStore((s) => s.selectedPoiId);
  const cachedRoutes = useAppStore((s) => s.cachedRoutes);
  const routeMode = useAppStore((s) => s.routeMode);
  const previewCandidate = useAppStore((s) => s.previewCandidate);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const drawBoxMode = useAppStore((s) => s.drawBoxMode);
  const pendingBbox = useAppStore((s) => s.pendingBbox);
  const mapCommand = useAppStore((s) => s.mapCommand);

  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const setPendingPin = useAppStore((s) => s.setPendingPin);
  const setPendingBbox = useAppStore((s) => s.setPendingBbox);
  const setDrawBoxMode = useAppStore((s) => s.setDrawBoxMode);
  const setMapViewState = useAppStore((s) => s.setMapViewState);
  const clearMapCommand = useAppStore((s) => s.clearMapCommand);
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    if (!containerRef.current) return;
    const controller = new MapController(containerRef.current, settings, {
      onSelectPoi: (id) => setSelectedPoiId(id),
      onLongPressMap: (coord) =>
        setPendingPin({ lonWgs84: coord.lon, latWgs84: coord.lat }),
      onBoxDrawn: (bbox) => {
        setPendingBbox(bbox);
        setDrawBoxMode(false);
        showToast('已框选离线下载区域，请调整缩放层级后开始下载', 'success');
      },
      onViewChange: (center, zoom) => setMapViewState(center, zoom),
    });
    controllerRef.current = controller;

    const ro = new ResizeObserver(() => {
      controller.updateSize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      controller.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.syncLayers(layers, settings);
  }, [layers, settings]);

  useEffect(() => {
    const activeRoute = cachedRoutes.find((r) => r.id === `route_${activeTripId}_${routeMode}`);
    controllerRef.current?.syncPoisAndRoute(
      pois,
      activeTripId,
      settings.showAllTripsOnMap,
      selectedPoiId,
      activeRoute,
      previewCandidate
    );
  }, [pois, activeTripId, settings.showAllTripsOnMap, selectedPoiId, cachedRoutes, routeMode, previewCandidate]);

  useEffect(() => {
    controllerRef.current?.syncGps(gpsPosition);
  }, [gpsPosition]);

  useEffect(() => {
    controllerRef.current?.syncPendingBbox(pendingBbox);
  }, [pendingBbox]);

  useEffect(() => {
    controllerRef.current?.setDrawBoxActive(drawBoxMode);
  }, [drawBoxMode]);

  useEffect(() => {
    if (!mapCommand || !controllerRef.current) return;
    if (mapCommand.type === 'flyTo') {
      controllerRef.current.flyTo(mapCommand.lon, mapCommand.lat, mapCommand.zoom);
    } else if (mapCommand.type === 'fitPois') {
      const tripPois = pois.filter((p) => p.tripId === activeTripId);
      controllerRef.current.fitToPois(tripPois);
    } else if (mapCommand.type === 'fitBbox') {
      controllerRef.current.fitToBbox(mapCommand.bbox);
    }
    clearMapCommand();
  }, [mapCommand, pois, activeTripId, clearMapCommand]);

  return (
    <div
      ref={containerRef}
      className={`w-full h-full relative bg-slate-200 ${drawBoxMode ? 'cursor-crosshair' : ''}`}
      aria-label="主地图画布"
    />
  );
}
