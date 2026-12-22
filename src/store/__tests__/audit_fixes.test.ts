import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { flattenRouteGeometry, projectPositionOnRoute } from '../../geo/navigation';
import { getTileBlobSize } from '../../storage/blobAdapter';
import { db } from '../../storage/db';
import type { CachedRoute, SavedPoi } from '../../types/models';
import { getActiveTripPoisSorted, useAppStore } from '../useAppStore';

function mkPoi(id: string, tripId: string, orderIndex: number): SavedPoi {
  return {
    id,
    name: id,
    category: '景点',
    address: '',
    lonWgs84: 113.3 + orderIndex * 0.01,
    latWgs84: 23.1,
    source: 'manual_pin',
    tripId,
    orderIndex,
    visited: false,
    note: '',
    photoRefs: [],
    createdAt: 1000 + orderIndex,
  };
}

describe('audit fixes regression tests', () => {
  beforeEach(async () => {
    await db.trips.clear();
    await db.pois.clear();
    await db.cachedRoutes.clear();
    await db.tileBlobs.clear();
    useAppStore.setState({
      trips: [
        { id: 't1', name: '行程1', color: '#f97316', createdAt: 1 },
        { id: 't2', name: '行程2', color: '#0ea5e9', createdAt: 2 },
      ],
      activeTripId: 't1',
      pois: [],
      selectedPoiId: null,
      panelOpen: true,
      drawerExpanded: 'half',
      toast: null,
    });
  });

  it('restores exact orderIndex without duplicates when undoing POI deletion', async () => {
    const initial = [mkPoi('A', 't1', 0), mkPoi('B', 't1', 1), mkPoi('C', 't1', 2)];
    await db.pois.bulkPut(initial);
    useAppStore.setState({ pois: initial });

    await useAppStore.getState().deletePoiWithUndo('B');
    const afterDelete = getActiveTripPoisSorted(useAppStore.getState().pois, 't1');
    expect(afterDelete.map((p) => `${p.id}:${p.orderIndex}`)).toEqual(['A:0', 'C:1']);

    const undo = useAppStore.getState().toast?.onAction;
    expect(undo).toBeDefined();
    undo!();

    // 等待撤销异步入库完成
    await new Promise((r) => setTimeout(r, 40));
    const afterUndo = getActiveTripPoisSorted(useAppStore.getState().pois, 't1');
    expect(afterUndo.map((p) => `${p.id}:${p.orderIndex}`)).toEqual(['A:0', 'B:1', 'C:2']);
  });

  it('reindexes both old and target trips when moving a POI across trips', async () => {
    const initial = [
      mkPoi('A', 't1', 0),
      mkPoi('B', 't1', 1),
      mkPoi('C', 't1', 2),
      mkPoi('X', 't2', 0),
    ];
    await db.pois.bulkPut(initial);
    useAppStore.setState({ pois: initial });

    await useAppStore.getState().updatePoi('B', { tripId: 't2' });
    const t1List = getActiveTripPoisSorted(useAppStore.getState().pois, 't1');
    const t2List = getActiveTripPoisSorted(useAppStore.getState().pois, 't2');
    expect(t1List.map((p) => `${p.id}:${p.orderIndex}`)).toEqual(['A:0', 'C:1']);
    expect(t2List.map((p) => `${p.id}:${p.orderIndex}`)).toEqual(['X:0', 'B:1']);
  });

  it('closes floating panel when adding a manual pin or candidate POI', async () => {
    await useAppStore.getState().addManualPoi({
      name: '测试扎针',
      category: '标点',
      address: '',
      lonWgs84: 113.31,
      latWgs84: 23.11,
    });
    expect(useAppStore.getState().panelOpen).toBe(false);
    expect(useAppStore.getState().drawerExpanded).toBe('collapsed');
  });

  it('returns exact byte size for cached tiles via getTileBlobSize (and null when missing)', async () => {
    const cfg = { storageLocationMode: 'app_data' as const, customStoragePath: 'MapSnapPLUS' };
    expect(await getTileBlobSize('esri-imagery', 12, 10, 20, 'jpg', cfg)).toBeNull();

    const data = new Uint8Array(1234);
    await db.tileBlobs.put({
      key: 'esri-imagery/12/10/20',
      layerId: 'esri-imagery',
      z: 12,
      x: 10,
      y: 20,
      ext: 'jpg',
      blob: new Blob([data], { type: 'image/jpeg' }),
      sizeBytes: data.byteLength,
      updatedAt: Date.now(),
    });
    expect(await getTileBlobSize('esri-imagery', 12, 10, 20, 'jpg', cfg)).toBe(1234);
  });

  it('reports full remaining distance when falling back to route start without GPS', () => {
    const route: CachedRoute = {
      id: 'r1',
      tripId: 't1',
      mode: 'walking',
      waypointPoiIds: ['a', 'b'],
      totalDistanceM: 1200,
      totalDurationS: 960,
      segments: [
        {
          fromPoiId: 'a',
          toPoiId: 'b',
          distanceM: 1200,
          durationS: 960,
          polylineWgs84: [
            [113.30, 23.10],
            [113.312, 23.10],
          ],
          steps: [],
        },
      ],
      updatedAt: Date.now(),
    };
    const { points } = flattenRouteGeometry(route);
    const proj = projectPositionOnRoute(points[0], route);
    expect(proj.remainingM).toBeCloseTo(1200, 1);
    expect(proj.progressRatio).toBe(0);
  });

  it('falls back to built-in base layer when deleting the active custom base layer', async () => {
    await db.layers.clear();
    const layers = [
      {
        id: 'esri-imagery',
        name: 'Esri 卫星影像',
        role: 'base' as const,
        protocol: 'xyz' as const,
        url: 'https://example.com/esri/{z}/{y}/{x}',
        datum: 'WGS84' as const,
        visible: false,
        opacity: 1,
        builtin: true,
      },
      {
        id: 'custom-1',
        name: '自定义底图',
        role: 'base' as const,
        protocol: 'xyz' as const,
        url: 'https://example.com/custom/{z}/{x}/{y}.png',
        datum: 'WGS84' as const,
        visible: true,
        opacity: 1,
        builtin: false,
      },
    ];
    await db.layers.bulkPut(layers);
    useAppStore.setState({ layers });

    await useAppStore.getState().deleteCustomLayer('custom-1');
    const after = useAppStore.getState().layers;
    expect(after.some((l) => l.id === 'custom-1')).toBe(false);
    expect(after.find((l) => l.id === 'esri-imagery')?.visible).toBe(true);
  });
});
