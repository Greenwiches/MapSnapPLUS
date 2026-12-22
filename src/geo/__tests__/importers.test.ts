import { describe, expect, it } from 'vitest';
import { wgs84ToGcj02 } from '../crs';
import { haversineDistanceM } from '../distance';
import { parseImportedGeoFile } from '../importers';

describe('GIS reverse importers', () => {
  it('parses GeoJSON Point features and rejects projected non-WGS84 coords', () => {
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [113.3079, 23.1072] },
          properties: { name: '星海音乐厅', category: '文化', visited: true, note: '绝美' },
        },
      ],
    });
    const res = parseImportedGeoFile('spots.geojson', geojson);
    expect(res.pois).toHaveLength(1);
    expect(res.pois[0].name).toBe('星海音乐厅');
    expect(res.pois[0].visited).toBe(true);

    const projected = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [12613377, 2644981] },
          properties: { name: 'WebMercator点' },
        },
      ],
    });
    expect(() => parseImportedGeoFile('bad.geojson', projected)).toThrow('WGS-84');
  });

  it('parses CSV with Chinese headers and optional GCJ-02 correction', () => {
    const origWgs = { lon: 113.3079, lat: 23.1072 };
    const gcj = wgs84ToGcj02(origWgs.lon, origWgs.lat);
    const csv = `\uFEFF名称,经度,纬度,分类,备注\n星海音乐厅,${gcj.lon.toFixed(6)},${gcj.lat.toFixed(6)},文化,夜景`;
    const res = parseImportedGeoFile('pois.csv', csv, true);
    expect(res.pois).toHaveLength(1);
    const err = haversineDistanceM(
      { lon: res.pois[0].lonWgs84, lat: res.pois[0].latWgs84 },
      origWgs
    );
    expect(err).toBeLessThan(1);
  });

  it('parses KML Placemark points', () => {
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>广州塔</name><description>已打卡</description>
  <Point><coordinates>113.3245,23.1065,0</coordinates></Point></Placemark>
</Document></kml>`;
    const res = parseImportedGeoFile('gz.kml', kml);
    expect(res.pois).toHaveLength(1);
    expect(res.pois[0].name).toBe('广州塔');
    expect(res.pois[0].visited).toBe(true);
  });

  it('parses MultiPoint GeoJSON features exported by ArcGIS', () => {
    const mp = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'MultiPoint',
            coordinates: [
              [113.3079, 23.1072],
              [113.3245, 23.1065],
            ],
          },
          properties: { name: '珠江监测点', category: '采样' },
        },
      ],
    });
    const res = parseImportedGeoFile('multi.geojson', mp);
    expect(res.pois).toHaveLength(2);
    expect(res.pois[0].name).toBe('珠江监测点 #1');
    expect(res.pois[1].name).toBe('珠江监测点 #2');
  });
});
