import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  bearingToCardinalZh,
  formatDistance,
  formatDuration,
  haversineDistanceM,
} from '../distance';

describe('distance & bearing helpers', () => {
  it('computes distance between Guangzhou Tower and Xinghai Concert Hall (~2.1 km)', () => {
    const xinghai = { lon: 113.3079, lat: 23.1072 };
    const tower = { lon: 113.319, lat: 23.1065 };
    const d = haversineDistanceM(xinghai, tower);
    expect(d).toBeGreaterThan(1000);
    expect(d).toBeLessThan(1500);
  });

  it('computes cardinal bearings accurately', () => {
    const a = { lon: 113.3, lat: 23.1 };
    const north = { lon: 113.3, lat: 23.2 };
    const east = { lon: 113.4, lat: 23.1 };
    expect(bearingToCardinalZh(bearingDeg(a, north))).toBe('北');
    expect(bearingToCardinalZh(bearingDeg(a, east))).toBe('东');
  });

  it('formats distances and durations in Chinese friendly style', () => {
    expect(formatDistance(345)).toBe('345 m');
    expect(formatDistance(2340)).toBe('2.34 km');
    expect(formatDistance(15600)).toBe('15.6 km');
    expect(formatDuration(20)).toBe('< 1 分钟');
    expect(formatDuration(1500)).toBe('25 分钟');
    expect(formatDuration(4500)).toBe('1 小时 15 分钟');
  });
});
