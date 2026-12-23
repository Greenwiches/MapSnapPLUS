import { useEffect, useRef } from 'react';
import { formatDuration } from '../geo/distance';
import { isRouteStale } from '../geo/routeState';
import { MapController, type RouteOptionRenderItem } from '../map/MapController';
import { getActiveTripPoisSorted, useAppStore } from '../store/useAppStore';
import type { CachedRoute } from '../types/models';

export const activeMapControllerRef: { current: MapController | null } = { current: null };

export function MapCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MapController | null>(null);

  const settings = useAppStore((s) => s.settings);
  const layers = useAppStore((s) => s.layers);
  const pois = useAppStore((s) => s.pois);
  const activeTripId = useAppStore((s) => s.activeTripId);
  const selectedPoiId = useAppStore((s) => s.selectedPoiId);
  const searchedPois = useAppStore((s) => s.searchedPois);
  const pinnedAois = useAppStore((s) => s.pinnedAois);
  const activePoiEnrichment = useAppStore((s) => s.activePoiEnrichment);
  const customOverlays = useAppStore((s) => s.customOverlays);
  const georefDraft = useAppStore((s) => s.georefDraft);
  const georefDraftBlob = useAppStore((s) => s.georefDraftBlob);
  const georefDragMode = useAppStore((s) => s.georefDragMode);
  const pickRoutePointMode = useAppStore((s) => s.pickRoutePointMode);
  const cachedRoutes = useAppStore((s) => s.cachedRoutes);
  const routeMode = useAppStore((s) => s.routeMode);
  const previewCandidate = useAppStore((s) => s.previewCandidate);
  const singleRoutePreview = useAppStore((s) => s.singleRoutePreview);
  const navigationSession = useAppStore((s) => s.navigationSession);
  const gpsPosition = useAppStore((s) => s.gpsPosition);
  const drawBoxMode = useAppStore((s) => s.drawBoxMode);
  const pendingBbox = useAppStore((s) => s.pendingBbox);
  const mapCommand = useAppStore((s) => s.mapCommand);

  const setSelectedPoiId = useAppStore((s) => s.setSelectedPoiId);
  const openSearchedPoi = useAppStore((s) => s.openSearchedPoi);
  const selectRelatedGate = useAppStore((s) => s.selectRelatedGate);
  const selectSingleRouteOption = useAppStore((s) => s.selectSingleRouteOption);
  const openTripRouteInspector = useAppStore((s) => s.openTripRouteInspector);
  const handleMapPickedRoutePoint = useAppStore((s) => s.handleMapPickedRoutePoint);
  const updateGeorefDraft = useAppStore((s) => s.updateGeorefDraft);
  const collapseAllSheets = useAppStore((s) => s.collapseAllSheets);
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
      onSelectSearchedPoi: (sid) => openSearchedPoi(sid),
      onSelectGate: (gate) => selectRelatedGate(gate),
      onSelectRouteOption: (optionId, scope) => {
        if (scope === 'preview') {
          if (optionId) selectSingleRouteOption(optionId);
        } else {
          void openTripRouteInspector(optionId);
        }
      },
      onPickRoutePoint: (coord) => void handleMapPickedRoutePoint(coord),
      onDragGeorefCenter: (center) => updateGeorefDraft({ centerWgs84: center }),
      onTransformGeorefDraft: (patch) => updateGeorefDraft(patch),
      onClickBlankMap: () => collapseAllSheets(),
      onLongPressMap: (coord) =>
        setPendingPin({ lonWgs84: coord.lon, latWgs84: coord.lat }),
      onBoxDrawn: (bbox) => {
        setPendingBbox(bbox);
        setDrawBoxMode(false);
        showToast('已框选离线区域，调整缩放级别即可永久下载', 'success');
      },
      onViewChange: (center, zoom, rotation) => setMapViewState(center, zoom, rotation),
    });
    controllerRef.current = controller;
    activeMapControllerRef.current = controller;

    const ro = new ResizeObserver(() => {
      controller.updateSize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      controller.dispose();
      controllerRef.current = null;
      activeMapControllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeBaseDatum =
    layers.find((l) => l.role === 'base' && l.visible)?.datum ?? 'WGS84';

  useEffect(() => {
    controllerRef.current?.syncLayers(layers, settings);
  }, [layers, settings]);

  useEffect(() => {
    const activeTripRoute = cachedRoutes.find((r) => r.id === `route_${activeTripId}_${routeMode}`);
    const orderedTripPois = getActiveTripPoisSorted(pois, activeTripId);
    const stale = isRouteStale(activeTripRoute, orderedTripPois);

    let tripRouteOptions: RouteOptionRenderItem[] | undefined;
    if (activeTripRoute?.alternatives && activeTripRoute.alternatives.length > 0) {
      const selectedId =
        activeTripRoute.selectedOptionId ?? activeTripRoute.alternatives[0].id;
      tripRouteOptions = activeTripRoute.alternatives.map((opt, idx) => {
        const isSel = opt.id === selectedId;
        const km = (opt.distanceM / 1000).toFixed(1);
        const dur = formatDuration(opt.durationS).replace(/\s+/g, '');
        return {
          id: opt.id,
          label: opt.label,
          shortLabel: isSel ? `主选 · ${dur} · ${km}km` : `方案${idx + 1} · ${dur}`,
          segments: opt.segments,
          selected: isSel,
        };
      });
    }

    let previewRoute: CachedRoute | undefined;
    let previewRouteOptions: RouteOptionRenderItem[] | undefined;
    if (singleRoutePreview && singleRoutePreview.options.length > 0) {
      const opt =
        singleRoutePreview.options.find((o) => o.id === singleRoutePreview.selectedOptionId) ??
        singleRoutePreview.options[0];
      previewRoute = {
        id: 'preview_tmp',
        tripId: activeTripId,
        mode: singleRoutePreview.mode,
        waypointPoiIds: [singleRoutePreview.destPoiId],
        totalDistanceM: opt.distanceM,
        totalDurationS: opt.durationS,
        segments: opt.segments,
        selectedOptionId: opt.id,
        isSinglePoint: true,
        updatedAt: Date.now(),
      };
      previewRouteOptions = singleRoutePreview.options.map((o, idx) => {
        const isSel = o.id === opt.id;
        const km = (o.distanceM / 1000).toFixed(1);
        const dur = formatDuration(o.durationS).replace(/\s+/g, '');
        return {
          id: o.id,
          label: o.label,
          shortLabel: isSel ? `当前 · ${dur} · ${km}km` : `方案${idx + 1} · ${dur}`,
          segments: o.segments,
          selected: isSel,
        };
      });
    }

    controllerRef.current?.syncPoisAndRoute(
      pois,
      activeTripId,
      selectedPoiId,
      {
        activeTripRoute,
        activeTripRouteStale: stale,
        tripRouteOptions,
        previewRoute,
        previewRouteOptions,
        navRoute: navigationSession?.route,
        navDestPoiId: navigationSession?.destPoiId,
      },
      previewCandidate
    );
  }, [
    pois,
    activeTripId,
    selectedPoiId,
    cachedRoutes,
    routeMode,
    previewCandidate,
    singleRoutePreview,
    navigationSession,
    activeBaseDatum,
  ]);

  useEffect(() => {
    controllerRef.current?.syncSearchedPois(searchedPois);
  }, [searchedPois, activeBaseDatum]);

  useEffect(() => {
    controllerRef.current?.syncEnrichmentAndAois(pinnedAois, activePoiEnrichment);
  }, [pinnedAois, activePoiEnrichment, activeBaseDatum]);

  useEffect(() => {
    controllerRef.current?.syncCustomOverlays(
      customOverlays,
      georefDraft,
      georefDraftBlob,
      georefDragMode
    );
  }, [customOverlays, georefDraft, georefDraftBlob, georefDragMode, activeBaseDatum]);

  useEffect(() => {
    controllerRef.current?.setPickRoutePointActive(Boolean(pickRoutePointMode));
  }, [pickRoutePointMode]);

  useEffect(() => {
    controllerRef.current?.syncGps(gpsPosition);
  }, [gpsPosition, activeBaseDatum]);

  useEffect(() => {
    controllerRef.current?.syncPendingBbox(pendingBbox);
  }, [pendingBbox, activeBaseDatum]);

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
    } else if (mapCommand.type === 'zoomBy') {
      controllerRef.current.zoomBy(mapCommand.delta);
    } else if (mapCommand.type === 'resetNorth') {
      controllerRef.current.resetNorth();
    }
    clearMapCommand();
  }, [mapCommand, pois, activeTripId, clearMapCommand]);

  return (
    <div
      ref={containerRef}
      className={`w-full h-full relative bg-[#eae3d2] ${
        drawBoxMode || pickRoutePointMode ? 'cursor-crosshair' : ''
      }`}
      aria-label="主地图画布"
    />
  );
}
