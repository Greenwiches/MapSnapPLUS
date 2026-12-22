import Dexie, { type Table } from 'dexie';
import { DEFAULT_LAYERS } from '../services/wmts';
import type {
  AppSettings,
  CachedRoute,
  LayerConfig,
  OfflineRegion,
  SavedPoi,
  Trip,
} from '../types/models';

export interface TileBlobRecord {
  key: string; // `${layerId}/${z}/${x}/${y}`
  layerId: string;
  z: number;
  x: number;
  y: number;
  ext: string;
  blob: Blob;
  sizeBytes: number;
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
  }
}

export const db = new MapSnapDB();

export const DEFAULT_TRIP_ID = 'trip_today_default';

export const DEFAULT_SETTINGS: AppSettings = {
  amapWebKey: '',
  tiandituToken: '',
  networkMode: 'hybrid',
  autoCacheViewedTiles: true,
  storageLocationMode: 'app_data',
  customStoragePath: 'MapSnapPLUS',
  exportIncludeRoutes: true,
  showAllTripsOnMap: false,
};

/** 首次启动写入默认行程与内置图层（幂等） */
export async function ensureInitialData(database: MapSnapDB = db): Promise<void> {
  const tripCount = await database.trips.count();
  if (tripCount === 0) {
    await database.trips.put({
      id: DEFAULT_TRIP_ID,
      name: '今日出行',
      color: '#f97316',
      createdAt: Date.now(),
    });
  }

  const layerCount = await database.layers.count();
  if (layerCount === 0) {
    await database.layers.bulkPut(DEFAULT_LAYERS);
  }
}

export async function loadSettingsFromDb(database: MapSnapDB = db): Promise<AppSettings> {
  const rec = await database.kvMeta.get('app_settings');
  if (!rec || typeof rec.value !== 'object' || rec.value === null) {
    return { ...DEFAULT_SETTINGS };
  }
  return { ...DEFAULT_SETTINGS, ...(rec.value as Partial<AppSettings>) };
}

export async function saveSettingsToDb(
  settings: AppSettings,
  database: MapSnapDB = db
): Promise<void> {
  await database.kvMeta.put({ key: 'app_settings', value: settings });
}
