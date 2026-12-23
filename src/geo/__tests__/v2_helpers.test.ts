import { describe, expect, it } from 'vitest';
import { computePoiRenderMode } from '../lod';
import { isArrivedAtTarget, isOffRoute, projectPositionOnRoute } from '../navigation';
import { findAncestorTileCrop } from '../overzoom';
import { pickDistinctLabelCoord } from '../routeLabelPosition';
import { isRouteStale } from '../routeState';
import { computeTripTimeline } from '../timeline';
import type { CachedRoute, SavedPoi } from '../../types/models';

function mkPoi(id: string, lon: number, lat: number, orderIndex: number, extra?: Partial<SavedPoi>): SavedPoi {
  return {
    id,
    name: id,
    category: '景点',
    address: '',
    lonWgs84: lon,
    latWgs84: lat,
    source: 'demo',
    tripId: 't1',
    orderIndex,
    visited: false,
    note: '',
    photoRefs: [],
    createdAt: 0,
    ...extra,
  };
}

describe('Phase 1-4 pure GIS helpers', () => {
  it('detects stale cached routes when waypoint order or membership changes', () => {
    const p1 = mkPoi('a', 113.3, 23.1, 0);
    const p2 = mkPoi('b', 113.31, 23.1, 1);
    const route: CachedRoute = {
      id: 'r1',
      tripId: 't1',
      mode: 'walking',
      waypointPoiIds: ['a', 'b'],
      totalDistanceM: 1000,
      totalDurationS: 800,
      segments: [],
      updatedAt: 0,
    };
    expect(isRouteStale(route, [p1, p2])).toBe(false);
    expect(isRouteStale(route, [p2, p1])).toBe(true);
    expect(isRouteStale(route, [p1])).toBe(true);
    expect(isRouteStale({ ...route, isSinglePoint: true }, [p1])).toBe(false);
  });

  it('computes LOD render mode for permanent POIs based on zoom', () => {
    expect(
      computePoiRenderMode({ zoom: 9, revealZoom: 13, isSelected: false, isActiveTrip: false })
    ).toBe('hidden');
    expect(
      computePoiRenderMode({ zoom: 11.5, revealZoom: 13, isSelected: false, isActiveTrip: false })
    ).toBe('dot');
    expect(
      computePoiRenderMode({ zoom: 13.5, revealZoom: 13, isSelected: false, isActiveTrip: false })
    ).toBe('full');
    expect(
      computePoiRenderMode({ zoom: 7, revealZoom: 13, isSelected: true, isActiveTrip: false })
    ).toBe('full');
    expect(
      computePoiRenderMode({ zoom: 12.2, revealZoom: 13, isSelected: false, isActiveTrip: true })
    ).toBe('full');
  });

  it('computes ancestor tile crop fractions for offline overzoom', () => {
    const crop = findAncestorTileCrop(13, 6674, 3570, 12);
    expect(crop).not.toBeNull();
    expect(crop!.z).toBe(12);
    expect(crop!.x).toBe(3337);
    expect(crop!.y).toBe(1785);
    expect(crop!.sx).toBe(0);
    expect(crop!.sy).toBe(0);
    expect(crop!.sw).toBe(0.5);
    expect(crop!.sh).toBe(0.5);

    const crop2 = findAncestorTileCrop(14, 1, 3, 12);
    expect(crop2!.sw).toBe(0.25);
    expect(crop2!.sx).toBe(0.25);
    expect(crop2!.sy).toBe(0.75);
    expect(findAncestorTileCrop(12, 1, 1, 12)).toBeNull();
  });

  it('projects navigation position, off-route, and arrival threshold', () => {
    const route: CachedRoute = {
      id: 'nav1',
      tripId: 't1',
      mode: 'walking',
      waypointPoiIds: ['a', 'b'],
      totalDistanceM: 1000,
      totalDurationS: 800,
      segments: [
        {
          fromPoiId: 'a',
          toPoiId: 'b',
          distanceM: 1000,
          durationS: 800,
          polylineWgs84: [
            [113.300, 23.100],
            [113.310, 23.100],
          ],
          steps: [
            { instruction: '向东直行 500m', road: 'A路', distanceM: 500, durationS: 400 },
            { instruction: '继续向东 500m 到达', road: 'B路', distanceM: 500, durationS: 400 },
          ],
        },
      ],
      updatedAt: 0,
    };

    const mid = projectPositionOnRoute({ lon: 113.305, lat: 23.100 }, route, 10000);
    expect(mid.distanceToRouteM).toBeLessThan(2);
    expect(mid.progressRatio).toBeCloseTo(0.5, 2);
    expect(mid.remainingM).toBeCloseTo(500, -1);
    expect(isOffRoute(mid.distanceToRouteM, 50)).toBe(false);

    const far = projectPositionOnRoute({ lon: 113.305, lat: 23.101 }, route, 10000);
    expect(isOffRoute(far.distanceToRouteM, 50)).toBe(true);

    expect(isArrivedAtTarget({ lon: 113.310, lat: 23.1002 }, { lon: 113.310, lat: 23.100 }, 80)).toBe(true);
    expect(isArrivedAtTarget({ lon: 113.312, lat: 23.100 }, { lon: 113.310, lat: 23.100 }, 80)).toBe(false);
  });

  it('computes trip timeline and warns when arrival exceeds closeTime', () => {
    const p1 = mkPoi('a', 113.30, 23.10, 0, { stayMinutes: 120 });
    const p2 = mkPoi('b', 113.31, 23.10, 1, { stayMinutes: 60, closeTime: '11:00' });
    const stops = computeTripTimeline([p1, p2], undefined, '09:00');
    expect(stops).toHaveLength(2);
    expect(stops[0].arriveTime).toBe('09:00');
    expect(stops[0].departTime).toBe('11:00');
    expect(stops[1].closeWarning).toBe(true);
  });

  it('prorates merged driving route duration proportionally instead of walking speed', () => {
    const p1 = mkPoi('a', 113.20, 23.10, 0, { stayMinutes: 0 });
    const p2 = mkPoi('b', 113.30, 23.10, 1, { stayMinutes: 0 });
    const p3 = mkPoi('c', 113.40, 23.10, 2, { stayMinutes: 0 });
    const mergedDrivingRoute: CachedRoute = {
      id: 'route_t1_driving',
      tripId: 't1',
      mode: 'driving',
      waypointPoiIds: ['a', 'b', 'c'],
      totalDistanceM: 25000,
      totalDurationS: 1800, // 30 minutes total
      segments: [
        {
          fromPoiId: 'a',
          toPoiId: 'c',
          distanceM: 25000,
          durationS: 1800,
          polylineWgs84: [
            [113.20, 23.10],
            [113.40, 23.10],
          ],
          steps: [],
        },
      ],
      updatedAt: 0,
    };
    const stops = computeTripTimeline([p1, p2, p3], mergedDrivingRoute, '09:00');
    expect(stops[1].travelMinutesFromPrev).toBe(15);
    expect(stops[2].travelMinutesFromPrev).toBe(15);
    expect(stops[2].arriveTime).toBe('09:30');
  });

  it('picks distinct non-overlapping label coordinate on diverging alternate route', () => {
    const primary: [number, number][] = [
      [113.20, 23.10],
      [113.25, 23.10],
      [113.30, 23.10],
    ];
    const alt: [number, number][] = [
      [113.20, 23.10],
      [113.25, 23.14], // 最大分叉偏移点
      [113.30, 23.10],
    ];
    const picked = pickDistinctLabelCoord(alt, [primary]);
    expect(picked[1]).toBeCloseTo(23.14, 3);
  });
});
