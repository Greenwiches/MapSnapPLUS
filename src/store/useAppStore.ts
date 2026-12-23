import { create } from 'zustand';
import { isRouteStale } from '../geo/routeState';
import { optimizePoiOrder } from '../geo/tsp';
import { planAmapRoute, planAmapSingleRoute } from '../services/amap';
import { buildDemoMultiRoute, buildDemoPois } from '../services/demoData';
import { DEFAULT_LAYERS } from '../services/wmts';
import { deletePhotoBlob, putPhotoBlob } from '../storage/blobAdapter';
import {
  db,
  DEFAULT_SETTINGS,
  DEFAULT_TRIP_ID,
  ensureInitialData,
  loadSettingsFromDb,
  saveSettingsToDb,
} from '../storage/db';
import {
  deleteRegionWithTiles,
  pauseRegionDownload,
  runRegionDownload,
} from '../storage/tileDownloader';
import type {
  ActiveNavigationSession,
  ActiveTab,
  AppSettings,
  BBoxWgs84,
  CachedRoute,
  ConfirmDialogState,
  CoordinateWgs84,
  GpsPosition,
  LayerConfig,
  NetworkMode,
  OfflineRegion,
  RouteMode,
  SavedPoi,
  SearchPoiCandidate,
  SingleRoutePreviewState,
  Trip,
} from '../types/models';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface PendingPinLocation {
  lonWgs84: number;
  latWgs84: number;
}

export interface AppState {
  initialized: boolean;
  settings: AppSettings;
  isOnline: boolean;
  trips: Trip[];
  activeTripId: string;
  pois: SavedPoi[];
  cachedRoutes: CachedRoute[];
  layers: LayerConfig[];
  offlineRegions: OfflineRegion[];

  selectedPoiId: string | null;
  previewCandidate: SearchPoiCandidate | null;
  pendingPin: PendingPinLocation | null;
  routeMode: RouteMode;
  isPlanningRoute: boolean;

  singleRoutePreview: SingleRoutePreviewState | null;
  navigationSession: ActiveNavigationSession | null;
  shareModalOpen: boolean;

  gpsPosition: GpsPosition | null;
  isTrackingGps: boolean;

  /** v2 全屏地图优先：面板默认收起，通过底部轻 Dock 打开 */
  panelOpen: boolean;
  activeTab: ActiveTab;
  drawerExpanded: 'collapsed' | 'half' | 'full';
  drawBoxMode: boolean;
  pendingBbox: BBoxWgs84 | null;
  mapCenterWgs84: CoordinateWgs84;
  mapZoom: number;
  mapRotationRad: number;

  toast: ToastMessage | null;
  confirmDialog: ConfirmDialogState | null;

  mapCommand:
    | { type: 'flyTo'; lon: number; lat: number; zoom?: number; nonce: number }
    | { type: 'fitPois'; nonce: number }
    | { type: 'fitBbox'; bbox: BBoxWgs84; nonce: number }
    | { type: 'zoomBy'; delta: number; nonce: number }
    | { type: 'resetNorth'; nonce: number }
    | null;

  // Actions
  init: () => Promise<void>;
  setIsOnline: (online: boolean) => void;
  reloadFromDb: () => Promise<void>;
  showToast: (
    text: string,
    tone?: ToastMessage['tone'],
    action?: { label: string; onAction: () => void; durationMs?: number }
  ) => void;
  clearToast: () => void;
  openConfirm: (cfg: ConfirmDialogState) => void;
  closeConfirm: () => void;

  clearMapCommand: () => void;
  flyTo: (lon: number, lat: number, zoom?: number) => void;
  fitToActivePois: () => void;
  fitToBbox: (bbox: BBoxWgs84) => void;
  zoomBy: (delta: number) => void;
  resetNorth: () => void;
  setMapViewState: (center: CoordinateWgs84, zoom: number, rotationRad?: number) => void;

  openTab: (tab: ActiveTab) => void;
  closePanel: () => void;
  setActiveTab: (tab: ActiveTab) => void;
  setDrawerExpanded: (state: 'collapsed' | 'half' | 'full') => void;
  setSelectedPoiId: (id: string | null) => void;
  setPreviewCandidate: (c: SearchPoiCandidate | null) => void;
  setPendingPin: (pin: PendingPinLocation | null) => void;
  setDrawBoxMode: (enabled: boolean) => void;
  setPendingBbox: (bbox: BBoxWgs84 | null) => void;
  setGpsPosition: (pos: GpsPosition | null) => void;
  setIsTrackingGps: (tracking: boolean) => void;
  setShareModalOpen: (open: boolean) => void;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  setNetworkMode: (mode: NetworkMode) => Promise<void>;
  addSearchHistory: (keyword: string) => Promise<void>;
  clearSearchHistory: () => Promise<void>;

  createTrip: (name: string, color?: string) => Promise<Trip>;
  updateTrip: (id: string, patch: Partial<Trip>) => Promise<void>;
  setActiveTripId: (id: string) => void;
  deleteTrip: (id: string) => Promise<void>;

  addPoiFromCandidate: (c: SearchPoiCandidate) => Promise<SavedPoi>;
  addManualPoi: (input: {
    name: string;
    category: string;
    address: string;
    lonWgs84: number;
    latWgs84: number;
    note?: string;
  }) => Promise<SavedPoi>;
  addImportedPois: (newPois: SavedPoi[]) => Promise<void>;
  updatePoi: (id: string, patch: Partial<SavedPoi>) => Promise<void>;
  togglePoiVisited: (id: string) => Promise<void>;
  deletePoiWithUndo: (id: string) => Promise<void>;
  addPoiPhoto: (poiId: string, blob: Blob, ext?: string) => Promise<string>;
  removePoiPhoto: (poiId: string, filename: string) => Promise<void>;
  movePoiOrder: (poiId: string, direction: 'up' | 'down') => Promise<void>;
  reorderPoisInTrip: (tripId: string, orderedIds: string[]) => Promise<void>;
  optimizeActiveTripOrder: () => Promise<void>;

  setRouteMode: (mode: RouteMode) => void;
  planActiveTripRoute: (useGpsOrigin?: boolean) => Promise<void>;
  selectActiveTripRouteOption: (optionId: string) => Promise<void>;
  clearActiveTripRoute: () => Promise<void>;

  openSingleRoutePreview: (
    dest: { id: string; name: string; coord: CoordinateWgs84 },
    mode?: RouteMode
  ) => Promise<void>;
  switchSingleRouteMode: (mode: RouteMode) => Promise<void>;
  selectSingleRouteOption: (optionId: string) => void;
  closeSingleRoutePreview: () => void;

  startNavigationFromPreview: () => void;
  startNavigationForActiveTrip: () => void;
  updateNavigationSession: (patch: Partial<ActiveNavigationSession>) => void;
  recalculateNavigationRoute: () => Promise<void>;
  stopNavigation: () => void;

  selectBaseLayer: (layerId: string) => Promise<void>;
  toggleOverlayLayer: (layerId: string) => Promise<void>;
  setLayerOpacity: (layerId: string, opacity: number) => Promise<void>;
  addCustomLayer: (layer: Omit<LayerConfig, 'id' | 'builtin'>) => Promise<LayerConfig>;
  deleteCustomLayer: (layerId: string) => Promise<void>;
  activateTiandituDefault: () => Promise<void>;

  createAndStartOfflineRegion: (input: {
    name: string;
    layerIds: string[];
    bboxWgs84: BBoxWgs84;
    minZoom: number;
    maxZoom: number;
  }) => Promise<void>;
  pauseOfflineRegion: (regionId: string) => void;
  resumeOfflineRegion: (regionId: string) => Promise<void>;
  removeOfflineRegion: (regionId: string) => Promise<void>;
  addImportedOfflineRegion: (region: OfflineRegion) => void;

  loadDemoTripData: () => Promise<void>;
  clearDemoPois: () => Promise<void>;
}

let toastTimer: number | null = null;
const pendingDeleteTimers = new Map<string, number>();
const TRIP_COLORS = ['#f97316', '#0ea5e9', '#10b981', '#8b5cf6', '#ec4899', '#eab308'];

function genId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getActiveTripPoisSorted(pois: SavedPoi[], tripId: string): SavedPoi[] {
  return pois
    .filter((p) => p.tripId === tripId)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  settings: { ...DEFAULT_SETTINGS },
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  trips: [],
  activeTripId: DEFAULT_TRIP_ID,
  pois: [],
  cachedRoutes: [],
  layers: DEFAULT_LAYERS,
  offlineRegions: [],

  selectedPoiId: null,
  previewCandidate: null,
  pendingPin: null,
  routeMode: 'walking',
  isPlanningRoute: false,

  singleRoutePreview: null,
  navigationSession: null,
  shareModalOpen: false,

  gpsPosition: null,
  isTrackingGps: false,

  panelOpen: false,
  activeTab: 'trip',
  drawerExpanded: 'collapsed',
  drawBoxMode: false,
  pendingBbox: null,
  mapCenterWgs84: { lon: 113.314, lat: 23.112 },
  mapZoom: 13,
  mapRotationRad: 0,

  toast: null,
  confirmDialog: null,
  mapCommand: null,

  init: async () => {
    if (get().initialized) return;
    await ensureInitialData();
    await get().reloadFromDb();
    set({ initialized: true });
  },

  setIsOnline: (online) => set({ isOnline: online }),

  reloadFromDb: async () => {
    const [settings, trips, pois, cachedRoutes, layers, offlineRegions] = await Promise.all([
      loadSettingsFromDb(),
      db.trips.orderBy('createdAt').toArray(),
      db.pois.toArray(),
      db.cachedRoutes.toArray(),
      db.layers.toArray(),
      db.offlineRegions.orderBy('createdAt').reverse().toArray(),
    ]);

    const normalizedRegions = offlineRegions.map((r) =>
      r.status === 'downloading' ? { ...r, status: 'paused' as const } : r
    );

    const curTrip = get().activeTripId;
    const validTripId = trips.some((t) => t.id === curTrip)
      ? curTrip
      : trips[0]?.id ?? DEFAULT_TRIP_ID;

    set({
      settings,
      trips,
      activeTripId: validTripId,
      pois,
      cachedRoutes,
      layers,
      offlineRegions: normalizedRegions,
    });
  },

  showToast: (text, tone = 'info', action) => {
    if (toastTimer) window.clearTimeout(toastTimer);
    const id = Date.now();
    set({
      toast: {
        id,
        text,
        tone,
        actionLabel: action?.label,
        onAction: action?.onAction,
      },
    });
    toastTimer = window.setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, action?.durationMs ?? 3200);
  },
  clearToast: () => set({ toast: null }),
  openConfirm: (cfg) => set({ confirmDialog: cfg }),
  closeConfirm: () => set({ confirmDialog: null }),

  clearMapCommand: () => set({ mapCommand: null }),
  flyTo: (lon, lat, zoom) =>
    set({ mapCommand: { type: 'flyTo', lon, lat, zoom, nonce: Date.now() } }),
  fitToActivePois: () => set({ mapCommand: { type: 'fitPois', nonce: Date.now() } }),
  fitToBbox: (bbox) => set({ mapCommand: { type: 'fitBbox', bbox, nonce: Date.now() } }),
  zoomBy: (delta) => set({ mapCommand: { type: 'zoomBy', delta, nonce: Date.now() } }),
  resetNorth: () => set({ mapCommand: { type: 'resetNorth', nonce: Date.now() } }),
  setMapViewState: (center, zoom, rotationRad) =>
    set((s) => ({
      mapCenterWgs84: center,
      mapZoom: zoom,
      mapRotationRad: rotationRad ?? s.mapRotationRad,
    })),

  openTab: (tab) =>
    set({
      panelOpen: true,
      activeTab: tab,
      drawerExpanded: 'half',
      selectedPoiId: null,
    }),
  closePanel: () => set({ panelOpen: false, drawerExpanded: 'collapsed' }),
  setActiveTab: (tab) => set({ activeTab: tab, panelOpen: true, drawerExpanded: 'half' }),
  setDrawerExpanded: (state) =>
    set({ drawerExpanded: state, panelOpen: state !== 'collapsed' }),

  setSelectedPoiId: (id) =>
    set((s) => ({
      selectedPoiId: id,
      // 打开 POI 详情卡时自动收起工作台面板/抽屉，杜绝重叠
      panelOpen: id ? false : s.panelOpen,
      drawerExpanded: id ? 'collapsed' : s.drawerExpanded,
    })),
  setPreviewCandidate: (c) => set({ previewCandidate: c }),
  setPendingPin: (pin) => set({ pendingPin: pin }),
  setDrawBoxMode: (enabled) => set({ drawBoxMode: enabled }),
  setPendingBbox: (bbox) => set({ pendingBbox: bbox }),
  setGpsPosition: (pos) => set({ gpsPosition: pos }),
  setIsTrackingGps: (tracking) => set({ isTrackingGps: tracking }),
  setShareModalOpen: (open) => set({ shareModalOpen: open }),

  updateSettings: async (patch) => {
    const next = { ...get().settings, ...patch };
    set({ settings: next });
    await saveSettingsToDb(next);
  },

  setNetworkMode: async (mode) => {
    await get().updateSettings({ networkMode: mode });
    get().showToast(mode === 'offline' ? '已切换为：仅离线模式' : '已切换为：自动联网（优先缓存）', 'info');
  },

  addSearchHistory: async (keyword) => {
    const q = keyword.trim();
    if (!q) return;
    const prev = get().settings.searchHistory;
    const next = [q, ...prev.filter((item) => item !== q)].slice(0, 10);
    await get().updateSettings({ searchHistory: next });
  },

  clearSearchHistory: async () => {
    await get().updateSettings({ searchHistory: [] });
  },

  createTrip: async (name, color) => {
    const trimmed = name.trim() || '新行程';
    const trip: Trip = {
      id: genId('trip'),
      name: trimmed,
      color: color || TRIP_COLORS[get().trips.length % TRIP_COLORS.length],
      startTime: '09:00',
      createdAt: Date.now(),
    };
    await db.trips.put(trip);
    set((s) => ({ trips: [...s.trips, trip], activeTripId: trip.id }));
    get().showToast(`已创建行程「${trip.name}」`, 'success');
    return trip;
  },

  updateTrip: async (id, patch) => {
    const target = get().trips.find((t) => t.id === id);
    if (!target) return;
    const updated = { ...target, ...patch };
    await db.trips.put(updated);
    set((s) => ({ trips: s.trips.map((t) => (t.id === id ? updated : t)) }));
  },

  setActiveTripId: (id) => set({ activeTripId: id, selectedPoiId: null }),

  deleteTrip: async (id) => {
    const { trips, pois, cachedRoutes, activeTripId, settings } = get();
    if (trips.length <= 1) {
      get().showToast('至少需要保留一个行程分组', 'error');
      return;
    }
    const delPois = pois.filter((p) => p.tripId === id);
    const delRoutes = cachedRoutes.filter((r) => r.tripId === id).map((r) => r.id);
    for (const p of delPois) {
      for (const ref of p.photoRefs) {
        await deletePhotoBlob(ref, settings);
      }
    }
    await db.transaction('rw', db.trips, db.pois, db.cachedRoutes, async () => {
      await db.trips.delete(id);
      if (delPois.length) await db.pois.bulkDelete(delPois.map((p) => p.id));
      if (delRoutes.length) await db.cachedRoutes.bulkDelete(delRoutes);
    });
    const nextTrips = trips.filter((t) => t.id !== id);
    set({
      trips: nextTrips,
      pois: pois.filter((p) => p.tripId !== id),
      cachedRoutes: cachedRoutes.filter((r) => r.tripId !== id),
      activeTripId: activeTripId === id ? nextTrips[0].id : activeTripId,
      selectedPoiId: null,
    });
    get().showToast('已删除行程分组', 'info');
  },

  addPoiFromCandidate: async (c) => {
    const { activeTripId, pois } = get();
    const tripPois = getActiveTripPoisSorted(pois, activeTripId);
    const poi: SavedPoi = {
      id: genId('poi'),
      name: c.name,
      category: c.category || '地点',
      address: c.address || '',
      lonWgs84: c.lonWgs84,
      latWgs84: c.latWgs84,
      rawGcj02: c.rawGcj02,
      source: 'amap_search',
      tripId: activeTripId,
      orderIndex: tripPois.length,
      visited: false,
      note: '',
      photoRefs: [],
      tel: c.tel,
      businessHours: c.businessHours,
      rating: c.rating,
      remotePhotos: c.remotePhotos,
      stayMinutes: 60,
      createdAt: Date.now(),
    };
    await db.pois.put(poi);
    set((s) => ({
      pois: [...s.pois, poi],
      selectedPoiId: poi.id,
      previewCandidate: null,
      panelOpen: false,
      drawerExpanded: 'collapsed',
    }));
    get().flyTo(poi.lonWgs84, poi.latWgs84, Math.max(15, get().mapZoom));
    get().showToast(`已永久保存「${poi.name}」`, 'success');
    return poi;
  },

  addManualPoi: async (input) => {
    const { activeTripId, pois } = get();
    const tripPois = getActiveTripPoisSorted(pois, activeTripId);
    const poi: SavedPoi = {
      id: genId('pin'),
      name: input.name.trim() || '自定义标点',
      category: input.category.trim() || '手动标点',
      address: input.address.trim(),
      lonWgs84: input.lonWgs84,
      latWgs84: input.latWgs84,
      source: 'manual_pin',
      tripId: activeTripId,
      orderIndex: tripPois.length,
      visited: false,
      note: input.note?.trim() ?? '',
      photoRefs: [],
      stayMinutes: 45,
      createdAt: Date.now(),
    };
    await db.pois.put(poi);
    set((s) => ({
      pois: [...s.pois, poi],
      selectedPoiId: poi.id,
      pendingPin: null,
      panelOpen: false,
      drawerExpanded: 'collapsed',
    }));
    get().showToast(`已添加标点「${poi.name}」`, 'success');
    return poi;
  },

  addImportedPois: async (newPois) => {
    if (newPois.length === 0) return;
    await db.pois.bulkPut(newPois);
    set((s) => ({ pois: [...s.pois, ...newPois] }));
    get().fitToActivePois();
  },

  updatePoi: async (id, patch) => {
    const { pois } = get();
    const existing = pois.find((p) => p.id === id);
    if (!existing) return;

    // 跨行程转移时：置于目标行程末尾，并同步重排旧行程剩余点 orderIndex
    if (patch.tripId && patch.tripId !== existing.tripId) {
      const targetTripId = patch.tripId;
      const oldTripId = existing.tripId;
      const targetTripPois = getActiveTripPoisSorted(pois, targetTripId);
      const movedPoi: SavedPoi = {
        ...existing,
        ...patch,
        tripId: targetTripId,
        orderIndex: targetTripPois.length,
      };
      const oldTripRemaining = getActiveTripPoisSorted(
        pois.filter((p) => p.id !== id),
        oldTripId
      ).map((p, idx) => ({ ...p, orderIndex: idx }));

      const toPersist = [movedPoi, ...oldTripRemaining];
      await db.pois.bulkPut(toPersist);
      const updatedMap = new Map(toPersist.map((p) => [p.id, p]));
      set((s) => ({
        pois: s.pois.map((p) => updatedMap.get(p.id) ?? p),
      }));
      return;
    }

    const updated: SavedPoi = { ...existing, ...patch };
    await db.pois.put(updated);
    set((s) => ({
      pois: s.pois.map((p) => (p.id === id ? updated : p)),
    }));
  },

  togglePoiVisited: async (id) => {
    const existing = get().pois.find((p) => p.id === id);
    if (!existing) return;
    const nextVisited = !existing.visited;
    await get().updatePoi(id, {
      visited: nextVisited,
      visitedAt: nextVisited ? Date.now() : undefined,
    });
    get().showToast(
      nextVisited ? `已打卡「${existing.name}」` : `已取消打卡「${existing.name}」`,
      nextVisited ? 'success' : 'info'
    );
  },

  /** 删除单个 POI 并提供 4 秒撤销机会（快照原行程顺序，撤销时完整恢复 orderIndex 且无重复） */
  deletePoiWithUndo: async (id) => {
    const { pois, settings } = get();
    const target = pois.find((p) => p.id === id);
    if (!target) return;

    const snapshotTripOrder = getActiveTripPoisSorted(pois, target.tripId).map((p) => p.id);

    await db.pois.delete(id);
    const remaining = pois.filter((p) => p.id !== id);
    const reindexed = getActiveTripPoisSorted(remaining, target.tripId).map((p, idx) => ({
      ...p,
      orderIndex: idx,
    }));
    await db.pois.bulkPut(reindexed);
    const reindexedMap = new Map(reindexed.map((p) => [p.id, p]));

    set((s) => ({
      pois: remaining.map((p) => reindexedMap.get(p.id) ?? p),
      selectedPoiId: s.selectedPoiId === id ? null : s.selectedPoiId,
    }));

    const timer = window.setTimeout(async () => {
      pendingDeleteTimers.delete(id);
      for (const ref of target.photoRefs) {
        await deletePhotoBlob(ref, settings);
      }
    }, 4500);
    pendingDeleteTimers.set(id, timer);

    get().showToast(`已移除「${target.name}」`, 'info', {
      label: '撤销',
      durationMs: 4200,
      onAction: () => {
        const t = pendingDeleteTimers.get(id);
        if (t !== undefined) {
          window.clearTimeout(t);
          pendingDeleteTimers.delete(id);
        }
        void (async () => {
          const curPois = get().pois;
          const byId = new Map<string, SavedPoi>(curPois.map((p) => [p.id, p]));
          byId.set(target.id, target);

          // 按删除前快照顺序重排同行程所有点（若期间有新增点，排在末尾）
          const restoredOrdered: SavedPoi[] = [];
          const placed = new Set<string>();
          for (const snapId of snapshotTripOrder) {
            const p = byId.get(snapId);
            if (p && p.tripId === target.tripId) {
              restoredOrdered.push({ ...p, orderIndex: restoredOrdered.length });
              placed.add(snapId);
            }
          }
          for (const p of getActiveTripPoisSorted(Array.from(byId.values()), target.tripId)) {
            if (!placed.has(p.id)) {
              restoredOrdered.push({ ...p, orderIndex: restoredOrdered.length });
            }
          }

          await db.pois.bulkPut(restoredOrdered);
          const restoredMap = new Map(restoredOrdered.map((p) => [p.id, p]));
          const otherPois = curPois.filter((p) => p.tripId !== target.tripId);
          set({
            pois: [...otherPois, ...restoredOrdered.map((p) => restoredMap.get(p.id) ?? p)],
            selectedPoiId: target.id,
          });
          get().showToast(`已恢复「${target.name}」`, 'success');
        })();
      },
    });
  },

  addPoiPhoto: async (poiId, blob, ext = 'jpg') => {
    const existing = get().pois.find((p) => p.id === poiId);
    if (!existing) throw new Error('POI 不存在');
    const filename = `${poiId}_${Date.now()}.${ext}`;
    await putPhotoBlob(poiId, filename, blob, get().settings);
    await get().updatePoi(poiId, { photoRefs: [...existing.photoRefs, filename] });
    get().showToast('已保存现场照片', 'success');
    return filename;
  },

  removePoiPhoto: async (poiId, filename) => {
    const existing = get().pois.find((p) => p.id === poiId);
    if (!existing) return;
    await deletePhotoBlob(filename, get().settings);
    await get().updatePoi(poiId, {
      photoRefs: existing.photoRefs.filter((r) => r !== filename),
    });
  },

  movePoiOrder: async (poiId, direction) => {
    const { pois } = get();
    const target = pois.find((p) => p.id === poiId);
    if (!target) return;
    const list = getActiveTripPoisSorted(pois, target.tripId);
    const idx = list.findIndex((p) => p.id === poiId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
    const next = [...list];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    await get().reorderPoisInTrip(
      target.tripId,
      next.map((p) => p.id)
    );
  },

  reorderPoisInTrip: async (tripId, orderedIds) => {
    const { pois } = get();
    const byId = new Map(pois.map((p) => [p.id, p]));
    const updatedList: SavedPoi[] = [];
    orderedIds.forEach((id, idx) => {
      const p = byId.get(id);
      if (p && p.tripId === tripId) {
        updatedList.push({ ...p, orderIndex: idx });
      }
    });
    await db.pois.bulkPut(updatedList);
    const updatedMap = new Map(updatedList.map((p) => [p.id, p]));
    set((s) => ({
      pois: s.pois.map((p) => updatedMap.get(p.id) ?? p),
    }));
  },

  optimizeActiveTripOrder: async () => {
    const { activeTripId, pois, gpsPosition } = get();
    const tripPois = getActiveTripPoisSorted(pois, activeTripId);
    if (tripPois.length < 3) {
      get().showToast('至少 3 个目标点才需要顺路优化', 'info');
      return;
    }
    const startOrigin = gpsPosition
      ? { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 }
      : undefined;
    const res = optimizePoiOrder(tripPois, startOrigin);
    await db.pois.bulkPut(res.orderedPois);
    const updatedMap = new Map(res.orderedPois.map((p) => [p.id, p]));
    set((s) => ({
      pois: s.pois.map((p) => updatedMap.get(p.id) ?? p),
    }));
    const savedKm = (res.savedDistanceM / 1000).toFixed(2);
    if (res.savedDistanceM > 20) {
      get().showToast(`已顺路重排！直线总程缩短约 ${savedKm} km`, 'success');
    } else {
      get().showToast('当前顺序已接近最优顺路顺序', 'success');
    }
  },

  setRouteMode: (mode) => set({ routeMode: mode }),

  planActiveTripRoute: async (useGpsOrigin = false) => {
    const { activeTripId, pois, routeMode, settings, gpsPosition } = get();
    if (settings.networkMode === 'offline') {
      get().showToast('当前为仅离线模式，请切换为“自动”以规划路网', 'error');
      return;
    }
    const ordered = getActiveTripPoisSorted(pois, activeTripId);
    const origin =
      useGpsOrigin && gpsPosition
        ? { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 }
        : undefined;

    set({ isPlanningRoute: true });
    try {
      const route = await planAmapRoute(activeTripId, ordered, routeMode, settings.amapWebKey, origin);
      await db.cachedRoutes.put(route);
      set((s) => ({
        cachedRoutes: [...s.cachedRoutes.filter((r) => r.id !== route.id), route],
        isPlanningRoute: false,
      }));
      get().fitToActivePois();
      get().showToast(
        `路线已规划并离线缓存（${(route.totalDistanceM / 1000).toFixed(2)} km）`,
        'success'
      );
    } catch (err) {
      set({ isPlanningRoute: false });
      get().showToast(err instanceof Error ? err.message : '路径规划失败', 'error');
    }
  },

  clearActiveTripRoute: async () => {
    const { activeTripId, routeMode, cachedRoutes } = get();
    const targetId = `route_${activeTripId}_${routeMode}`;
    await db.cachedRoutes.delete(targetId);
    set({ cachedRoutes: cachedRoutes.filter((r) => r.id !== targetId) });
    get().showToast('已清除当前模式缓存路线', 'info');
  },

  selectActiveTripRouteOption: async (optionId) => {
    const { activeTripId, routeMode, cachedRoutes } = get();
    const route = cachedRoutes.find((r) => r.id === `route_${activeTripId}_${routeMode}`);
    if (!route?.alternatives?.length) return;
    const chosen = route.alternatives.find((o) => o.id === optionId);
    if (!chosen) return;
    const updated: CachedRoute = {
      ...route,
      selectedOptionId: chosen.id,
      totalDistanceM: chosen.distanceM,
      totalDurationS: chosen.durationS,
      segments: chosen.segments,
      transitSummary: chosen.transitSummary,
      updatedAt: Date.now(),
    };
    await db.cachedRoutes.put(updated);
    set((s) => ({
      cachedRoutes: s.cachedRoutes.map((r) => (r.id === updated.id ? updated : r)),
    }));
    get().showToast(`已切换至「${chosen.label}」`, 'info');
  },

  openSingleRoutePreview: async (dest, mode = 'walking') => {
    const { gpsPosition, mapCenterWgs84, settings } = get();
    const origin = gpsPosition
      ? { lon: gpsPosition.lonWgs84, lat: gpsPosition.latWgs84 }
      : mapCenterWgs84;

    set({
      selectedPoiId: null,
      drawerExpanded: 'collapsed',
      panelOpen: false,
      singleRoutePreview: {
        destPoiId: dest.id,
        destName: dest.name,
        destCoord: dest.coord,
        originCoord: origin,
        mode,
        options: [],
        selectedOptionId: '',
        loading: true,
      },
    });

    if (settings.networkMode === 'offline') {
      set((s) => ({
        singleRoutePreview: s.singleRoutePreview
          ? { ...s.singleRoutePreview, loading: false, error: '当前为仅离线模式，请切回“自动”规划路线' }
          : null,
      }));
      return;
    }

    try {
      const options = await planAmapSingleRoute(
        origin,
        dest.coord,
        dest.id,
        mode,
        settings.amapWebKey
      );
      set((s) => ({
        singleRoutePreview: s.singleRoutePreview
          ? {
              ...s.singleRoutePreview,
              options,
              selectedOptionId: options[0]?.id ?? '',
              loading: false,
            }
          : null,
      }));
      if (options[0]?.segments[0]?.polylineWgs84.length) {
        const pts = options[0].segments[0].polylineWgs84;
        const lons = pts.map((p) => p[0]);
        const lats = pts.map((p) => p[1]);
        get().fitToBbox([
          Math.min(...lons),
          Math.min(...lats),
          Math.max(...lons),
          Math.max(...lats),
        ]);
      }
    } catch (err) {
      set((s) => ({
        singleRoutePreview: s.singleRoutePreview
          ? {
              ...s.singleRoutePreview,
              loading: false,
              error: err instanceof Error ? err.message : '规划失败',
            }
          : null,
      }));
    }
  },

  switchSingleRouteMode: async (mode) => {
    const cur = get().singleRoutePreview;
    if (!cur) return;
    await get().openSingleRoutePreview(
      { id: cur.destPoiId, name: cur.destName, coord: cur.destCoord },
      mode
    );
  },

  selectSingleRouteOption: (optionId) =>
    set((s) => ({
      singleRoutePreview: s.singleRoutePreview
        ? { ...s.singleRoutePreview, selectedOptionId: optionId }
        : null,
    })),

  closeSingleRoutePreview: () => set({ singleRoutePreview: null }),

  startNavigationFromPreview: () => {
    const preview = get().singleRoutePreview;
    if (!preview) return;
    const chosen =
      preview.options.find((o) => o.id === preview.selectedOptionId) ?? preview.options[0];
    if (!chosen) return;
    const route: CachedRoute = {
      id: `single_${preview.destPoiId}_${preview.mode}`,
      tripId: get().activeTripId,
      mode: preview.mode,
      waypointPoiIds: [preview.destPoiId],
      totalDistanceM: chosen.distanceM,
      totalDurationS: chosen.durationS,
      segments: chosen.segments,
      isSinglePoint: true,
      transitSummary: chosen.transitSummary,
      updatedAt: Date.now(),
    };
    set({
      singleRoutePreview: null,
      panelOpen: false,
      drawerExpanded: 'collapsed',
      selectedPoiId: null,
      navigationSession: {
        route,
        destPoiId: preview.destPoiId,
        destName: preview.destName,
        destCoord: preview.destCoord,
        followGps: true,
        simulating: false,
        startedAt: Date.now(),
      },
    });
  },

  startNavigationForActiveTrip: () => {
    const { activeTripId, routeMode, cachedRoutes, pois } = get();
    const tripPois = getActiveTripPoisSorted(pois, activeTripId);
    const route = cachedRoutes.find((r) => r.id === `route_${activeTripId}_${routeMode}`);
    if (!route || tripPois.length === 0) {
      get().showToast('请先规划路线后再启动导航', 'error');
      return;
    }
    if (isRouteStale(route, tripPois)) {
      get().showToast('路线已过期，请先重新规划', 'error');
      return;
    }
    const lastPoi = tripPois[tripPois.length - 1];
    set({
      panelOpen: false,
      drawerExpanded: 'collapsed',
      selectedPoiId: null,
      navigationSession: {
        route,
        destPoiId: lastPoi.id,
        destName: lastPoi.name,
        destCoord: { lon: lastPoi.lonWgs84, lat: lastPoi.latWgs84 },
        followGps: true,
        simulating: false,
        startedAt: Date.now(),
      },
    });
  },

  updateNavigationSession: (patch) =>
    set((s) => ({
      navigationSession: s.navigationSession
        ? { ...s.navigationSession, ...patch }
        : null,
    })),

  recalculateNavigationRoute: async () => {
    const nav = get().navigationSession;
    const gps = get().gpsPosition;
    const { pois, settings } = get();
    if (!nav || !gps) return;

    const gpsCoord = { lon: gps.lonWgs84, lat: gps.latWgs84 };

    try {
      // 多点行程导航偏航重算：保留未打卡的中间途经点
      if (!nav.route.isSinglePoint) {
        const tripPois = getActiveTripPoisSorted(pois, nav.route.tripId);
        const remaining = tripPois.filter((p) => !p.visited);
        const fallbackDest = nav.destPoiId ? tripPois.find((p) => p.id === nav.destPoiId) : undefined;
        const targets = remaining.length > 0 ? remaining : fallbackDest ? [fallbackDest] : [];

        if (targets.length > 0) {
          const recalculated = await planAmapRoute(
            nav.route.tripId,
            targets,
            nav.route.mode,
            settings.amapWebKey,
            gpsCoord
          );
          set({
            navigationSession: {
              ...nav,
              route: recalculated,
            },
          });
          get().showToast(`已重算剩余 ${targets.length} 站路线`, 'success');
          return;
        }
      }

      const options = await planAmapSingleRoute(
        gpsCoord,
        nav.destCoord,
        nav.destPoiId ?? 'dest',
        nav.route.mode,
        settings.amapWebKey
      );
      if (options[0]) {
        set({
          navigationSession: {
            ...nav,
            route: {
              ...nav.route,
              totalDistanceM: options[0].distanceM,
              totalDurationS: options[0].durationS,
              segments: options[0].segments,
              updatedAt: Date.now(),
            },
          },
        });
        get().showToast('已根据当前位置重新规划路线', 'success');
      }
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '重算失败', 'error');
    }
  },

  stopNavigation: () => set({ navigationSession: null }),

  selectBaseLayer: async (layerId) => {
    const { layers, settings } = get();
    const target = layers.find((l) => l.id === layerId);
    if (!target) return;
    if (target.requiresTiandituToken && !settings.tiandituToken.trim()) {
      get().showToast('请先在“设置”中填入天地图 Token，否则瓦片无法加载', 'error');
    }
    const next = layers.map((l) =>
      l.role === 'base' ? { ...l, visible: l.id === layerId } : l
    );
    await db.layers.bulkPut(next);
    set({ layers: next });
  },

  toggleOverlayLayer: async (layerId) => {
    const { layers, settings } = get();
    const target = layers.find((l) => l.id === layerId);
    if (!target) return;
    if (!target.visible && target.requiresTiandituToken && !settings.tiandituToken.trim()) {
      get().showToast('请先在“设置”中填入天地图 Token', 'error');
    }
    const updated = { ...target, visible: !target.visible };
    await db.layers.put(updated);
    set({ layers: layers.map((l) => (l.id === layerId ? updated : l)) });
  },

  setLayerOpacity: async (layerId, opacity) => {
    const { layers } = get();
    const target = layers.find((l) => l.id === layerId);
    if (!target) return;
    const clamped = Math.max(0.05, Math.min(1, opacity));
    const updated = { ...target, opacity: clamped };
    await db.layers.put(updated);
    set({ layers: layers.map((l) => (l.id === layerId ? updated : l)) });
  },

  addCustomLayer: async (input) => {
    const layer: LayerConfig = {
      ...input,
      id: genId('layer'),
      builtin: false,
    };
    await db.layers.put(layer);
    set((s) => ({ layers: [...s.layers, layer] }));
    get().showToast(`已添加图层「${layer.name}」`, 'success');
    return layer;
  },

  deleteCustomLayer: async (layerId) => {
    const { layers, settings } = get();
    const target = layers.find((l) => l.id === layerId);
    if (!target || target.builtin) return;
    await db.layers.delete(layerId);

    let remaining = layers.filter((l) => l.id !== layerId);
    // 删除正在显示的自定义底图时自动回退至内置底图，防止地图空白
    if (target.role === 'base' && target.visible) {
      const preferredId = settings.tiandituToken.trim() ? 'tianditu-img-w' : 'esri-imagery';
      const fallback =
        remaining.find((l) => l.id === preferredId) ?? remaining.find((l) => l.role === 'base');
      if (fallback) {
        remaining = remaining.map((l) =>
          l.role === 'base' ? { ...l, visible: l.id === fallback.id } : l
        );
        await db.layers.bulkPut(remaining.filter((l) => l.role === 'base'));
      }
    }

    set({ layers: remaining });
    get().showToast(`已删除自定义图层「${target.name}」`, 'info');
  },

  /** 方案 A：填入天地图 Token 后自动切换为天地图影像 + 天地图中文注记 */
  activateTiandituDefault: async () => {
    const { layers } = get();
    const next = layers.map((l) => {
      if (l.role === 'base') return { ...l, visible: l.id === 'tianditu-img-w' };
      return { ...l, visible: l.id === 'tianditu-cia-w' };
    });
    await db.layers.bulkPut(next);
    set({ layers: next });
    get().showToast('已切换至天地图影像 + 中文注记 (WGS-84)', 'success');
  },

  createAndStartOfflineRegion: async (input) => {
    const { layers, settings } = get();
    const now = Date.now();
    const region: OfflineRegion = {
      id: genId('region'),
      name: input.name.trim() || `离线区域 ${new Date().toLocaleDateString('zh-CN')}`,
      layerIds: input.layerIds,
      bboxWgs84: input.bboxWgs84,
      minZoom: input.minZoom,
      maxZoom: input.maxZoom,
      tileCount: 0,
      downloadedCount: 0,
      failedCount: 0,
      sizeBytes: 0,
      status: 'downloading',
      createdAt: now,
      updatedAt: now,
    };
    await db.offlineRegions.put(region);
    set((s) => ({
      offlineRegions: [region, ...s.offlineRegions],
      drawBoxMode: false,
    }));
    get().showToast(`开始下载「${region.name}」`, 'info');

    void runRegionDownload(region, layers, settings, (updated) => {
      set((s) => ({
        offlineRegions: s.offlineRegions.map((r) => (r.id === updated.id ? updated : r)),
      }));
    }).then((finalRegion) => {
      if (finalRegion.status === 'completed') {
        get().showToast(
          `离线包「${finalRegion.name}」完成（${finalRegion.downloadedCount}/${finalRegion.tileCount} 张）`,
          'success'
        );
      } else if (finalRegion.status === 'error') {
        get().showToast(`「${finalRegion.name}」下载失败，请检查网络或跨域限制`, 'error');
      }
    });
  },

  pauseOfflineRegion: (regionId) => {
    pauseRegionDownload(regionId);
    get().showToast('正在暂停下载任务...', 'info');
  },

  resumeOfflineRegion: async (regionId) => {
    const { offlineRegions, layers, settings } = get();
    const region = offlineRegions.find((r) => r.id === regionId);
    if (!region) return;
    get().showToast(`继续下载「${region.name}」`, 'info');
    void runRegionDownload(region, layers, settings, (updated) => {
      set((s) => ({
        offlineRegions: s.offlineRegions.map((r) => (r.id === updated.id ? updated : r)),
      }));
    });
  },

  removeOfflineRegion: async (regionId) => {
    const { offlineRegions, layers, settings } = get();
    const target = offlineRegions.find((r) => r.id === regionId);
    if (!target) return;
    await deleteRegionWithTiles(target, offlineRegions, layers, settings);
    set((s) => ({
      offlineRegions: s.offlineRegions.filter((r) => r.id !== regionId),
    }));
    get().showToast(`已删除离线包「${target.name}」`, 'info');
  },

  addImportedOfflineRegion: (region) =>
    set((s) => ({ offlineRegions: [region, ...s.offlineRegions] })),

  loadDemoTripData: async () => {
    const { activeTripId, pois } = get();
    const hasDemo = pois.some((p) => p.source === 'demo');
    if (hasDemo) {
      get().fitToActivePois();
      get().showToast('演示点位已存在，已为你定位至行程视野', 'info');
      return;
    }
    const tripPois = getActiveTripPoisSorted(pois, activeTripId);
    const demoPois = buildDemoPois(activeTripId, tripPois.length);
    await db.pois.bulkPut(demoPois);

    // 同步载入 3 条不同走向的演示路线，方便未填 Key 时直接体验同屏多路线点击切换
    const demoRoute = buildDemoMultiRoute(activeTripId, demoPois);
    if (demoRoute) {
      await db.cachedRoutes.put(demoRoute);
      set((s) => ({
        pois: [...s.pois, ...demoPois],
        cachedRoutes: [...s.cachedRoutes.filter((r) => r.id !== demoRoute.id), demoRoute],
        routeMode: 'driving',
      }));
    } else {
      set((s) => ({ pois: [...s.pois, ...demoPois] }));
    }
    get().fitToActivePois();
    get().showToast('已载入广州示例与 3 条演示路线（点地图路线可切换）', 'success');
  },

  clearDemoPois: async () => {
    const { pois } = get();
    const demoIds = pois.filter((p) => p.source === 'demo').map((p) => p.id);
    if (demoIds.length === 0) {
      get().showToast('当前没有演示点位', 'info');
      return;
    }
    await db.pois.bulkDelete(demoIds);
    const delSet = new Set(demoIds);
    set((s) => ({
      pois: s.pois.filter((p) => !delSet.has(p.id)),
      selectedPoiId: s.selectedPoiId && delSet.has(s.selectedPoiId) ? null : s.selectedPoiId,
    }));
    get().showToast(`已清除 ${demoIds.length} 个演示点位`, 'info');
  },
}));
