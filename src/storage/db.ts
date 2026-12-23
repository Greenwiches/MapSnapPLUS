import Dexie, { type Table } from 'dexie';
import { DEFAULT_LAYERS } from '../services/wmts';
import type {
  AppSettings,
  CachedRoute,
  CustomImageOverlay,
  LayerConfig,
  OfflineRegion,
  PoiEnrichmentData,
  SavedPoi,
  Trip,
} from '../types/models';

export interface OverlayBlobRecord {
  key: string;
  blob: Blob;
  sizeBytes: number;
  createdAt: number;
}

export interface TileBlobRecord {
  key: string; // `${layerId}/${z}/${x}/${y}`
  layerId: string;
  z: number;
  x: number;
  y: number;
  ext: string;
  blob: Blob;
  sizeBytes: number;
  /** 1 = 永久离线下载瓦片（清理浏览缓存不会删除）；0 或缺省 = 临时浏览缓存 */
  pinned?: 0 | 1;
  updatedAt: number;
}

export interface PhotoBlobRecord {
  key: string; // filename
  poiId: string;
  blob: Blob;
  sizeBytes: number;
  createdAt: number;
}

export interface KvMetaRecord {
  key: string;
  value: unknown;
}

export class MapSnapDB extends Dexie {
  trips!: Table<Trip, string>;
  pois!: Table<SavedPoi, string>;
  cachedRoutes!: Table<CachedRoute, string>;
  offlineRegions!: Table<OfflineRegion, string>;
  layers!: Table<LayerConfig, string>;
  tileBlobs!: Table<TileBlobRecord, string>;
  photoBlobs!: Table<PhotoBlobRecord, string>;
  kvMeta!: Table<KvMetaRecord, string>;
  poiEnrichments!: Table<PoiEnrichmentData, string>;
  customOverlays!: Table<CustomImageOverlay, string>;
  overlayBlobs!: Table<OverlayBlobRecord, string>;

  constructor(name = 'mapsnap-plus-db') {
    super(name);
    this.version(1).stores({
      trips: 'id, createdAt',
      pois: 'id, tripId, orderIndex, visited, createdAt',
      cachedRoutes: 'id, tripId, mode, updatedAt',
      offlineRegions: 'id, status, createdAt',
      layers: 'id, role, builtin',
      tileBlobs: 'key, layerId, z, updatedAt',
      photoBlobs: 'key, poiId, createdAt',
      kvMeta: 'key',
    });
    this.version(2).stores({
      trips: 'id, createdAt',
      pois: 'id, tripId, orderIndex, visited, createdAt',
      cachedRoutes: 'id, tripId, mode, updatedAt',
      offlineRegions: 'id, status, createdAt',
      layers: 'id, role, builtin',
      tileBlobs: 'key, layerId, z, pinned, updatedAt',
      photoBlobs: 'key, poiId, createdAt',
      kvMeta: 'key',
      poiEnrichments: 'cacheKey, updatedAt',
    });
    this.version(3).stores({
      trips: 'id, createdAt',
      pois: 'id, tripId, orderIndex, visited, createdAt',
      cachedRoutes: 'id, tripId, mode, updatedAt',
      offlineRegions: 'id, status, createdAt',
      layers: 'id, role, builtin',
      tileBlobs: 'key, layerId, z, pinned, updatedAt',
      photoBlobs: 'key, poiId, createdAt',
      kvMeta: 'key',
      poiEnrichments: 'cacheKey, updatedAt',
      customOverlays: 'id, createdAt',
      overlayBlobs: 'key, createdAt',
    });
  }
}

export const db = new MapSnapDB();

export const DEFAULT_TRIP_ID = 'trip_today_default';

export const DEFAULT_SETTINGS: AppSettings = {
  amapWebKey: '',
  tiandituToken: '',
  networkMode: 'auto',
  autoCacheViewedTiles: true,
  storageLocationMode: 'app_data',
  customStoragePath: 'MapSnapPLUS',
  exportIncludeRoutes: true,
  onboardingCompleted: false,
  poiRevealZoom: 13,
  searchHistory: [],
  locationPermissionPrompted: false,
  showOverlayLabelsInLayerPanel: false,
  userMarkerColor: '#1a73e8',
};

/** 首次启动写入默认行程与内置图层（幂等，并同步更新内置合规字段） */
export async function ensureInitialData(database: MapSnapDB = db): Promise<void> {
  const tripCount = await database.trips.count();
  if (tripCount === 0) {
    await database.trips.put({
      id: DEFAULT_TRIP_ID,
      name: '今日出行',
      color: '#f97316',
      startTime: '09:00',
      createdAt: Date.now(),
    });
  }

  const existingLayers = await database.layers.toArray();
  if (existingLayers.length === 0) {
    await database.layers.bulkPut(DEFAULT_LAYERS);
  } else {
    // 补全旧版数据库缺少的 downloadPolicy / policyNote
    const existingMap = new Map(existingLayers.map((l) => [l.id, l]));
    const updates: LayerConfig[] = [];
    for (const def of DEFAULT_LAYERS) {
      const cur = existingMap.get(def.id);
      if (!cur) {
        updates.push(def);
      } else {
        let changed = false;
        let next = cur;
        if (!next.downloadPolicy && def.downloadPolicy) {
          next = {
            ...next,
            downloadPolicy: def.downloadPolicy,
            policyNote: def.policyNote,
          };
          changed = true;
        }
        // 平滑清理旧版天地图名称里的冗余 (WMTS) 后缀
        if (
          (def.id === 'tianditu-img-w' || def.id === 'tianditu-vec-w') &&
          next.name.includes('(WMTS)')
        ) {
          next = { ...next, name: def.name };
          changed = true;
        }
        if (changed) updates.push(next);
      }
    }
    if (updates.length > 0) {
      await database.layers.bulkPut(updates);
    }
  }
}

export async function loadSettingsFromDb(database: MapSnapDB = db): Promise<AppSettings> {
  const rec = await database.kvMeta.get('app_settings');
  if (!rec || typeof rec.value !== 'object' || rec.value === null) {
    return { ...DEFAULT_SETTINGS };
  }
  const raw = rec.value as Partial<AppSettings> & { networkMode?: string };
  const normalizedMode = raw.networkMode === 'offline' ? 'offline' : 'auto';
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    networkMode: normalizedMode,
    searchHistory: Array.isArray(raw.searchHistory) ? raw.searchHistory : [],
    locationPermissionPrompted: Boolean(raw.locationPermissionPrompted),
    lastKnownLocation:
      raw.lastKnownLocation &&
      typeof raw.lastKnownLocation.lonWgs84 === 'number' &&
      typeof raw.lastKnownLocation.latWgs84 === 'number'
        ? raw.lastKnownLocation
        : undefined,
    poiRevealZoom:
      typeof raw.poiRevealZoom === 'number' && raw.poiRevealZoom >= 10 && raw.poiRevealZoom <= 18
        ? raw.poiRevealZoom
        : DEFAULT_SETTINGS.poiRevealZoom,
  };
}

export async function saveSettingsToDb(
  settings: AppSettings,
  database: MapSnapDB = db
): Promise<void> {
  await database.kvMeta.put({ key: 'app_settings', value: settings });
}
