import { describe, expect, it } from 'vitest';
import type { SavedPoi } from '../../types/models';
import { optimizePoiOrder } from '../tsp';

function mkPoi(id: string, lon: number, lat: number, orderIndex: number): SavedPoi {
  return {
    id,
    name: id,
    category: '景点',
    address: '',
    lonWgs84: lon,
    latWgs84: lat,
    source: 'manual_pin',
    tripId: 't1',
    orderIndex,
    visited: false,
    note: '',
    photoRefs: [],
    createdAt: 0,
  };
}

describe('optimizePoiOrder', () => {
  it('reduces zigzag travel distance while keeping first stop fixed by default', () => {
    // 故意交错排列：A(0) -> D(3) -> B(1) -> E(4) -> C(2)
    const pois = [
      mkPoi('A', 113.20, 23.10, 0),
      mkPoi('D', 113.26, 23.10, 1),
      mkPoi('B', 113.22, 23.10, 2),
      mkPoi('E', 113.28, 23.10, 3),
      mkPoi('C', 113.24, 23.10, 4),
    ];
    const res = optimizePoiOrder(pois);
    expect(res.orderedPois.map((p) => p.id)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(res.afterDistanceM).toBeLessThan(res.beforeDistanceM);
    expect(res.savedDistanceM).toBeGreaterThan(0);
    expect(res.orderedPois.map((p) => p.orderIndex)).toEqual([0, 1, 2, 3, 4]);
  });

  it('starts from the stop closest to given startOrigin', () => {
    const pois = [
      mkPoi('far', 113.20, 23.10, 0),
      mkPoi('near', 113.30, 23.10, 1),
      mkPoi('mid', 113.25, 23.10, 2),
    ];
    const res = optimizePoiOrder(pois, { lon: 113.305, lat: 23.10 });
    expect(res.orderedPois.map((p) => p.id)).toEqual(['near', 'mid', 'far']);
  });
});
