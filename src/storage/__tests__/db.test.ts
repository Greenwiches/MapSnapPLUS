import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  DEFAULT_TRIP_ID,
  ensureInitialData,
  loadSettingsFromDb,
  MapSnapDB,
  saveSettingsToDb,
} from '../db';

describe('MapSnapDB', () => {
  let testDb: MapSnapDB;

  beforeEach(async () => {
    testDb = new MapSnapDB(`test-mapsnap-${Math.random().toString(36).slice(2)}`);
  });

  it('seeds default trip and built-in layers idempotently', async () => {
    await ensureInitialData(testDb);
    await ensureInitialData(testDb);

    const trips = await testDb.trips.toArray();
    const layers = await testDb.layers.toArray();
    expect(trips).toHaveLength(1);
    expect(trips[0].id).toBe(DEFAULT_TRIP_ID);
    expect(layers.length).toBeGreaterThanOrEqual(6);
    expect(layers.some((l) => l.id === 'esri-imagery' && l.visible)).toBe(true);
    expect(layers.some((l) => l.id === 'tianditu-img-w')).toBe(true);
  });

  it('persists settings including user API keys and storage location mode', async () => {
    const initial = await loadSettingsFromDb(testDb);
    expect(initial).toEqual(DEFAULT_SETTINGS);

    const next = {
      ...initial,
      amapWebKey: 'my-amap-key',
      tiandituToken: 'my-tdt-token',
      storageLocationMode: 'documents' as const,
    };
    await saveSettingsToDb(next, testDb);
    const loaded = await loadSettingsFromDb(testDb);
    expect(loaded.amapWebKey).toBe('my-amap-key');
    expect(loaded.tiandituToken).toBe('my-tdt-token');
    expect(loaded.storageLocationMode).toBe('documents');
  });

  it('stores and retrieves POIs and offline tile blobs', async () => {
    await testDb.pois.put({
      id: 'p1',
      name: '星海音乐厅',
      category: '文化',
      address: '二沙岛',
      lonWgs84: 113.3079,
      latWgs84: 23.1072,
      source: 'amap_search',
      tripId: DEFAULT_TRIP_ID,
      orderIndex: 0,
      visited: false,
      note: '',
      photoRefs: [],
      createdAt: Date.now(),
    });
    const fetched = await testDb.pois.get('p1');
    expect(fetched?.name).toBe('星海音乐厅');

    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
    await testDb.tileBlobs.put({
      key: 'esri-imagery/12/3337/1785',
      layerId: 'esri-imagery',
      z: 12,
      x: 3337,
      y: 1785,
      ext: 'jpg',
      blob,
      sizeBytes: blob.size,
      updatedAt: Date.now(),
    });
    const tile = await testDb.tileBlobs.get('esri-imagery/12/3337/1785');
    expect(tile?.sizeBytes).toBe(4);
  });
});
