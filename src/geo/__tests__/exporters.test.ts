import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { CachedRoute, SavedPoi, Trip } from '../../types/models';
import { exportToCsv, exportToGeoJSON, exportToKml, exportToShapefileZip } from '../exporters';
import { WGS84_ESRI_PRJ } from '../exporters/shapefile';

const trip: Trip = { id: 't1', name: '广州一日游', color: '#f97316', createdAt: 1700000000000 };
const tripMap = new Map([[trip.id, trip]]);
const pois: SavedPoi[] = [
  {
    id: 'p1',
    name: '星海音乐厅',
    category: '文化场馆',
    address: '二沙岛晴波路33号',
    lonWgs84: 113.3079,
    latWgs84: 23.1072,
    rawGcj02: { lon: 113.3132, lat: 23.1046 },
    source: 'amap_search',
    tripId: 't1',
    orderIndex: 0,
    visited: true,
    visitedAt: 1700003600000,
    note: '晚场音乐会，风景极佳',
    photoRefs: ['p1_1.jpg'],
    createdAt: 1700000000000,
  },
  {
    id: 'p2',
    name: '广州塔',
    category: '地标',
    address: '阅江西路222号',
    lonWgs84: 113.319,
    latWgs84: 23.1065,
    source: 'manual_pin',
    tripId: 't1',
    orderIndex: 1,
    visited: false,
    note: '建议日落前抵达',
    photoRefs: [],
    createdAt: 1700000100000,
  },
];

const routes: CachedRoute[] = [
  {
    id: 'r1',
    tripId: 't1',
    mode: 'walking',
    waypointPoiIds: ['p1', 'p2'],
    totalDistanceM: 2100,
    totalDurationS: 1680,
    segments: [
      {
        fromPoiId: 'p1',
        toPoiId: 'p2',
        distanceM: 2100,
        durationS: 1680,
        polylineWgs84: [
          [113.3079, 23.1072],
          [113.3135, 23.1068],
          [113.319, 23.1065],
        ],
        steps: [{ instruction: '向东步行', road: '晴波路', distanceM: 2100, durationS: 1680 }],
      },
    ],
    updatedAt: 1700003700000,
  },
];

describe('ArcGIS exporters', () => {
  it('exports valid GeoJSON with points and route segments in WGS-84', () => {
    const json = exportToGeoJSON(pois, routes, tripMap, '广州一日游');
    const parsed = JSON.parse(json);
    expect(parsed.type).toBe('FeatureCollection');
    expect(parsed.features).toHaveLength(3);
    expect(parsed.features[0].geometry.type).toBe('Point');
    expect(parsed.features[0].properties.name).toBe('星海音乐厅');
    expect(parsed.features[0].properties.visited).toBe(true);
    expect(parsed.features[2].geometry.type).toBe('LineString');
  });

  it('exports Shapefile zip containing shp/shx/dbf/prj/cpg for both pois and routes', async () => {
    const zipBytes = await exportToShapefileZip(pois, routes, tripMap);
    const zip = await JSZip.loadAsync(zipBytes);
    const names = Object.keys(zip.files);
    expect(names).toEqual(
      expect.arrayContaining([
        'pois.shp',
        'pois.shx',
        'pois.dbf',
        'pois.prj',
        'pois.cpg',
        'routes.shp',
        'routes.shx',
        'routes.dbf',
        'routes.prj',
        'routes.cpg',
      ])
    );

    const prj = await zip.file('pois.prj')!.async('string');
    const cpg = await zip.file('pois.cpg')!.async('string');
    expect(prj).toBe(WGS84_ESRI_PRJ);
    expect(cpg).toBe('UTF-8');

    const shp = await zip.file('pois.shp')!.async('uint8array');
    const view = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
    expect(view.getInt32(0, false)).toBe(9994); // magic
    expect(view.getInt32(32, true)).toBe(1); // Point shape type
    expect(shp.byteLength).toBe(100 + 2 * 28);

    const rShp = await zip.file('routes.shp')!.async('uint8array');
    const rView = new DataView(rShp.buffer, rShp.byteOffset, rShp.byteLength);
    expect(rView.getInt32(32, true)).toBe(3); // PolyLine shape type
  });

  it('exports valid KML and UTF-8 BOM CSV', () => {
    const kml = exportToKml(pois, routes, tripMap, '广州一日游');
    expect(kml).toContain('<kml xmlns="http://www.opengis.net/kml/2.2">');
    expect(kml).toContain('星海音乐厅');
    expect(kml).toContain('<LineString>');

    const csv = exportToCsv(pois, tripMap);
    expect(csv.charCodeAt(0)).toBe(0xfeff); // UTF-8 BOM
    expect(csv).toContain('星海音乐厅');
    expect(csv).toContain('已打卡');
  });
});
