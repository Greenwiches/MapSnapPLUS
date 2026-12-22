import { afterEach, describe, expect, it, vi } from 'vitest';
import { gcj02ToWgs84, wgs84ToGcj02 } from '../../geo/crs';
import { haversineDistanceM } from '../../geo/distance';
import type { SavedPoi } from '../../types/models';
import { planAmapRoute, searchAmapPoi } from '../amap';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('amap service', () => {
  it('throws clear Chinese error when API key is empty', async () => {
    await expect(searchAmapPoi('星海音乐厅', '')).rejects.toThrow('高德 Web 服务 API Key');
  });

  it('converts returned GCJ-02 POI coordinates to WGS-84 and preserves rawGcj02', async () => {
    const rawWgs = { lon: 113.3079, lat: 23.1072 };
    const rawGcj = wgs84ToGcj02(rawWgs.lon, rawWgs.lat);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: '1',
          pois: [
            {
              id: 'B00140U1',
              name: '星海音乐厅',
              type: '科教文化服务;文化宫;音乐厅',
              address: '晴波路33号',
              cityname: '广州市',
              location: `${rawGcj.lon.toFixed(6)},${rawGcj.lat.toFixed(6)}`,
            },
          ],
        }),
      })
    );

    const list = await searchAmapPoi('星海音乐厅', 'fake-key');
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('星海音乐厅');
    expect(list[0].rawGcj02.lon).toBeCloseTo(rawGcj.lon, 5);
    const err = haversineDistanceM(
      { lon: list[0].lonWgs84, lat: list[0].latWgs84 },
      rawWgs
    );
    expect(err).toBeLessThan(1);
  });

  it('plans walking route and converts polyline back to WGS-84', async () => {
    const p1Gcj = wgs84ToGcj02(113.3079, 23.1072);
    const p2Gcj = wgs84ToGcj02(113.3245, 23.1065);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: '1',
          route: {
            paths: [
              {
                distance: '2150',
                duration: '1720',
                steps: [
                  {
                    instruction: '沿晴波路向东步行',
                    road: '晴波路',
                    distance: '2150',
                    duration: '1720',
                    polyline: `${p1Gcj.lon.toFixed(6)},${p1Gcj.lat.toFixed(6)};${p2Gcj.lon.toFixed(6)},${p2Gcj.lat.toFixed(6)}`,
                  },
                ],
              },
            ],
          },
        }),
      })
    );

    const pois: SavedPoi[] = [
      {
        id: 'p1',
        name: 'A',
        category: '',
        address: '',
        lonWgs84: 113.3079,
        latWgs84: 23.1072,
        source: 'demo',
        tripId: 't1',
        orderIndex: 0,
        visited: false,
        note: '',
        photoRefs: [],
        createdAt: 0,
      },
      {
        id: 'p2',
        name: 'B',
        category: '',
        address: '',
        lonWgs84: 113.3245,
        latWgs84: 23.1065,
        source: 'demo',
        tripId: 't1',
        orderIndex: 1,
        visited: false,
        note: '',
        photoRefs: [],
        createdAt: 0,
      },
    ];

    const route = await planAmapRoute('t1', pois, 'walking', 'fake-key');
    expect(route.totalDistanceM).toBe(2150);
    expect(route.segments).toHaveLength(1);
    const first = route.segments[0].polylineWgs84[0];
    const expected = gcj02ToWgs84(p1Gcj.lon, p1Gcj.lat);
    expect(first[0]).toBeCloseTo(expected.lon, 5);
    expect(first[1]).toBeCloseTo(expected.lat, 5);
  });
});
