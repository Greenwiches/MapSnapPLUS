import { describe, expect, it } from 'vitest';
import {
  gcj02ToWgs84,
  inverseFromLayerDatum,
  isInChina,
  transformForLayerDatum,
  wgs84ToGcj02,
} from '../crs';
import { haversineDistanceM } from '../distance';

describe('CRS WGS-84 <-> GCJ-02', () => {
  it('identifies China and outside-China coordinates', () => {
    expect(isInChina(113.307, 23.106)).toBe(true); // 广州
    expect(isInChina(-122.419, 37.774)).toBe(false); // 旧金山
  });

  it('produces realistic 300-700m offset inside China and round-trips within 0.1m', () => {
    // 广州星海音乐厅周边
    const wgs = { lon: 113.3079, lat: 23.1072 };
    const gcj = wgs84ToGcj02(wgs.lon, wgs.lat);
    const offset = haversineDistanceM(wgs, gcj);
    expect(offset).toBeGreaterThan(300);
    expect(offset).toBeLessThan(800);

    const recovered = gcj02ToWgs84(gcj.lon, gcj.lat);
    const err = haversineDistanceM(wgs, recovered);
    expect(err).toBeLessThan(0.1);
  });

  it('leaves coordinates outside China untouched', () => {
    const sf = { lon: -122.4194, lat: 37.7749 };
    expect(wgs84ToGcj02(sf.lon, sf.lat)).toEqual(sf);
    expect(gcj02ToWgs84(sf.lon, sf.lat)).toEqual(sf);
  });

  it('transforms according to layer datum', () => {
    const wgs = { lon: 116.397, lat: 39.908 };
    expect(transformForLayerDatum(wgs.lon, wgs.lat, 'WGS84')).toEqual(wgs);
    const shifted = transformForLayerDatum(wgs.lon, wgs.lat, 'GCJ02');
    expect(shifted.lon).not.toBe(wgs.lon);
    const back = inverseFromLayerDatum(shifted.lon, shifted.lat, 'GCJ02');
    expect(haversineDistanceM(wgs, back)).toBeLessThan(0.1);
  });
});
