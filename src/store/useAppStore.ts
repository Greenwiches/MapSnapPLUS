import { create } from 'zustand';
import { optimizePoiOrder } from '../geo/tsp';
import { planAmapRoute } from '../services/amap';
import { buildDemoPois } from '../services/demoData';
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
  ActiveTab,
  AppSettings,
  BBoxWgs84,
  CachedRoute,
  CoordinateWgs84,
  GpsPosition,
  LayerConfig,
  NetworkMode,
  OfflineRegion,
  RouteMode,
  SavedPoi,
  SearchPoiCandidate,
  Trip,
} from '../types/models';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export interface PendingPinLocation {
  lonWgs84: number;
  latWgs84: number;
}

export interface AppState {
  initialized: boolean;
  settings: AppSettings;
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

  gpsPosition: GpsPosition | null;
  isTrackingGps: boolean;

  activeTab: ActiveTab;
  drawerExpanded: 'collapsed' | 'half' | 'full';
  drawBoxMode: boolean;
  pendingBbox: BBoxWgs84 | null;
  mapCenterWgs84: CoordinateWgs84;
  mapZoom: number;

  toast: ToastMessage | null;
  /** 一次性地图导航指令（由 MapCanvas 消费后清空） */
  mapCommand:
    | { type: 'flyTo'; lon: number; lat: number; zoom?: number; nonce: number }
    | { type: 'fitPois'; nonce: number }
    | { type: 'fitBbox'; bbox: BBoxWgs84; nonce: number }
    | null;

  // Actions
  init: () => Promise<void>;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  clearToast: () => void;
  clearMapCommand: () => void;
  flyTo: (lon: number, lat: number, zoom?: number) => void;
  fitToActivePois: () => void;
  fitToBbox: (bbox: BBoxWgs84) => void;
  setMapViewState: (center: CoordinateWgs84, zoom: number) => void;

  setActiveTab: (tab: ActiveTab) => void;
  setDrawerExpanded: (state: 'collapsed' | 'half' | 'full') => void;
  setSelectedPoiId: (id: string | null) => void;
  setPreviewCandidate: (c: SearchPoiCandidate | null) => void;
  setPendingPin: (pin: PendingPinLocation | null) => void;
  setDrawBoxMode: (enabled: boolean) => void;
  setPendingBbox: (bbox: BBoxWgs84 | null) => void;
  setGpsPosition: (pos: GpsPosition | null) => void;
  setIsTrackingGps: (tracking: boolean) => void;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  setNetworkMode: (mode: NetworkMode) => Promise<void>;

  createTrip: (name: string, color?: string) => Promise<Trip>;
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
  updatePoi: (id: string, patch: Partial<SavedPoi>) => Promise<void>;
  togglePoiVisited: (id: string) => Promise<void>;
  deletePoi: (id: string) => Promise<void>;
  addPoiPhoto: (poiId: string, blob: Blob, ext?: string) => Promise<string>;
  removePoiPhoto: (poiId: string, filename: string) => Promise<void>;
  movePoiOrder: (poiId: string, direction: 'up' | 'down') => Promise<void>;
  reorderPoisInTrip: (tripId: string, orderedIds: string[]) => Promise<void>;
  optimizeActiveTripOrder: () => Promise<void>;

  setRouteMode: (mode: RouteMode) => void;
  planActiveTripRoute: (useGpsOrigin?: boolean) => Promise<void>;
  clearActiveTripRoute: () => Promise<void>;

  selectBaseLayer: (layerId: string) => Promise<void>;
  toggleOverlayLayer: (layerId: string) => Promise<void>;
  setLayerOpacity: (layerId: string, opacity: number) => Promise<void>;
  addCustomLayer: (layer: Omit<LayerConfig, 'id' | 'builtin'>) => Promise<LayerConfig>;
  deleteCustomLayer: (layerId: string) => Promise<void>;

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

  loadDemoTripData: () => Promise<void>;
  clearDemoPois: () => Promise<void>;
}

let toastTimer: number | null = null;
const TRIP_COLORS = ['#f97316', '#0ea5e9', '#10b981', '#8b5cf6', '#ec4899', '#eab308'];

function genId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getActiveTripPoisSorted(pois: SavedPoi[], tripId: string): SavedPoi[] {
  return pois
    .filter((p) => p.tripId === tripId)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  settings: { ...DEFAULT_SETTINGS },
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

  gpsPosition: null,
  isTrackingGps: false,

  activeTab: 'trip',
  drawerExpanded: 'half',
  drawBoxMode: false,
  pendingBbox: null,
  mapCenterWgs84: { lon: 113.314, lat: 23.112 },
  mapZoom: 13,

  toast: null,
  mapCommand: null,

  init: async () => {
    if (get().initialized) return;
    await ensureInitialData();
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

    set({
      initialized: true,
      settings,
      trips,
      activeTripId: trips[0]?.id ?? DEFAULT_TRIP_ID,
      pois,
      cachedRoutes,
      layers,
      offlineRegions: normalizedRegions,
    });
  },

  showToast: (text, tone = 'info') => {
    if (toastTimer) window.clearTimeout(toastTimer);
    const id = Date.now();
    set({ toast: { id, text, tone } });
    toastTimer = window.setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3200);
  },
  clearToast: () => set({ toast: null }),
  clearMapCommand: () => set({ mapCommand: null }),
  flyTo: (lon, lat, zoom) => set({ mapCommand: { type: 'flyTo', lon, lat, zoom, nonce: Date.now() } }),
  fitToActivePois: () => set({ mapCommand: { type: 'fitPois', nonce: Date.now() } }),
  fitToBbox: (bbox) => set({ mapCommand: { type: 'fitBbox', bbox, nonce: Date.now() } }),
  setMapViewState: (center, zoom) => set({ mapCenterWgs84: center, mapZoom: zoom }),

  setActiveTab: (tab) => set({ activeTab: tab, drawerExpanded: 'half' }),
  setDrawerExpanded: (state) => set({ drawerExpanded: state }),
  setSelectedPoiId: (id) => set({ selectedPoiId: id }),
  setPreviewCandidate: (c) => set({ previewCandidate: c }),
  setPendingPin: (pin) => set({ pendingPin: pin }),
  setDrawBoxMode: (enabled) => set({ drawBoxMode: enabled }),
  setPendingBbox: (bbox) => set({ pendingBbox: bbox }),
  setGpsPosition: (pos) => set({ gpsPosition: pos }),
  setIsTrackingGps: (tracking) => set({ isTrackingGps: tracking }),

  updateSettings: async (patch) => {
    const next = { ...get().settings, ...patch };
    set({ settings: next });
    await saveSettingsToDb(next);
  },

  setNetworkMode: async (mode) => {
    await get().updateSettings({ networkMode: mode });
    const label = mode === 'offline' ? '纯离线模式' : mode === 'online' ? '纯在线模式' : '混合智能模式';
    get().showToast(`已切换为：${label}`, 'info');
  },

  createTrip: async (name, color) => {
    const trimmed = name.trim() || '新行程';
    const trip: Trip = {
      id: genId('trip'),
      name: trimmed,
      color: color || TRIP_COLORS[get().trips.length % TRIP_COLORS.length],
      createdAt: Date.now(),
    };
    await db.trips.put(trip);
    set((s) => ({ trips: [...s.trips, trip], activeTripId: trip.id }));
    get().showToast(`已创建行程「${trip.name}」`, 'success');
    return trip;
  },

  setActiveTripId: (id) => set({ activeTripId: id, selectedPoiId: null }),

  deleteTrip: async (id) => {
    const { trips, pois, cachedRoutes, activeTripId } = get();
    if (trips.length <= 1) {
      get().showToast('至少需要保留一个行程分组', 'error');
      return;
    }
    const delPois = pois.filter((p) => p.tripId === id).map((p) => p.id);
    const delRoutes = cachedRoutes.filter((r) => r.tripId === id).map((r) => r.id);
    await db.transaction('rw', db.trips, db.pois, db.cachedRoutes, async () => {
      await db.trips.delete(id);
      if (delPois.length) await db.pois.bulkDelete(delPois);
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
      createdAt: Date.now(),
    };
    await db.pois.put(poi);
    set((s) => ({
      pois: [...s.pois, poi],
      selectedPoiId: poi.id,
      previewCandidate: null,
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
      createdAt: Date.now(),
    };
    await db.pois.put(poi);
    set((s) => ({
      pois: [...s.pois, poi],
      selectedPoiId: poi.id,
      pendingPin: null,
    }));
    get().showToast(`已添加标点「${poi.name}」`, 'success');
    return poi;
  },

  updatePoi: async (id, patch) => {
    const existing = get().pois.find((p) => p.id === id);
    if (!existing) return;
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

  deletePoi: async (id) => {
    const { pois, settings } = get();
    const target = pois.find((p) => p.id === id);
    if (!target) return;
    for (const ref of target.photoRefs) {
      await deletePhotoBlob(ref, settings);
    }
    await db.pois.delete(id);
    const remaining = pois.filter((p) => p.id !== id);
    // 重排行程序号
    const sameTrip = getActiveTripPoisSorted(remaining, target.tripId).map((p, idx) => ({
      ...p,
      orderIndex: idx,
    }));
    await db.pois.bulkPut(sameTrip);
    const updatedMap = new Map(sameTrip.map((p) => [p.id, p]));
    set((s) => ({
      pois: remaining.map((p) => updatedMap.get(p.id) ?? p),
      selectedPoiId: s.selectedPoiId === id ? null : s.selectedPoiId,
    }));
    get().showToast(`已移除「${target.name}」`, 'info');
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
      get().showToast('当前为纯离线模式，请先切换为“混合”或“在线”以规划路网', 'error');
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
      get().showToast(`路线已规划并离线缓存（${(route.totalDistanceM / 1000).toFixed(2)} km）`, 'success');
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
    const target = get().layers.find((l) => l.id === layerId);
    if (!target || target.builtin) return;
    await db.layers.delete(layerId);
    set((s) => ({ layers: s.layers.filter((l) => l.id !== layerId) }));
    get().showToast(`已删除自定义图层「${target.name}」`, 'info');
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

  loadDemoTripData: async () => {
    const { activeTripId, pois } = get();
    const tripPois = getActiveTripPoisSorted(pois, activeTripId);
    const demoPois = buildDemoPois(activeTripId, tripPois.length);
    await db.pois.bulkPut(demoPois);
    set((s) => ({ pois: [...s.pois, ...demoPois] }));
    get().fitToActivePois();
    get().showToast('已载入广州一日游示例点位（5 个高亮目标点）', 'success');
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
