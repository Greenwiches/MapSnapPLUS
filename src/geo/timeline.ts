import type { CachedRoute, SavedPoi } from '../types/models';
import { haversineDistanceM } from './distance';

export interface TimelineStop {
  poiId: string;
  arriveMinutes: number;
  departMinutes: number;
  arriveTime: string;
  departTime: string;
  travelMinutesFromPrev: number;
  stayMinutes: number;
  closeWarning: boolean;
}

/** 将 "HH:MM" 解析为当日分钟数，异常时回退 defaultMinutes */
export function parseTimeToMinutes(timeStr: string | undefined, defaultMinutes = 540): number {
  if (!timeStr || !/^\d{1,2}:\d{2}$/.test(timeStr.trim())) return defaultMinutes;
  const [h, m] = timeStr.trim().split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return defaultMinutes;
  }
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * 计算行程各站预计抵达时间、离开时间与闭馆预警
 * - 有匹配且未过期的路网路线时使用真实分段耗时
 * - 否则按直线距离 × 1.3 折算（默认步行 4.5 km/h）估算交通分钟数
 */
export function computeTripTimeline(
  orderedPois: SavedPoi[],
  route: CachedRoute | undefined,
  tripStartTime = '09:00'
): TimelineStop[] {
  if (orderedPois.length === 0) return [];
  const startMin = parseTimeToMinutes(tripStartTime, 540);
  const useRoute =
    Boolean(route) &&
    !route!.isSinglePoint &&
    route!.waypointPoiIds.length === orderedPois.length &&
    route!.waypointPoiIds.every((id, i) => id === orderedPois[i].id);

  const legDistances = orderedPois.map((poi, idx) => {
    if (idx === 0) return 0;
    return haversineDistanceM(
      { lon: orderedPois[idx - 1].lonWgs84, lat: orderedPois[idx - 1].latWgs84 },
      { lon: poi.lonWgs84, lat: poi.latWgs84 }
    );
  });
  const totalStraightM = legDistances.reduce((s, d) => s + d, 0);

  const stops: TimelineStop[] = [];
  let cursorMin = startMin;

  orderedPois.forEach((poi, idx) => {
    let travelMin = 0;
    if (idx > 0) {
      if (useRoute && route) {
        const seg = route.segments.find(
          (s) => s.fromPoiId === orderedPois[idx - 1].id && s.toPoiId === poi.id
        );
        if (seg) {
          travelMin = Math.max(1, Math.round(seg.durationS / 60));
        } else if (route.totalDurationS > 0 && totalStraightM > 0) {
          // 驾车多途经点或公交合并为单段时，按真实路网总耗时与相邻直线距离占比分摊
          travelMin = Math.max(
            1,
            Math.round((route.totalDurationS / 60) * (legDistances[idx] / totalStraightM))
          );
        }
      }
      if (travelMin === 0) {
        // 直线距离 * 1.3，按平均 4.5km/h (75m/min) 估算
        travelMin = Math.max(3, Math.round((legDistances[idx] * 1.3) / 75));
      }
      cursorMin += travelMin;
    }

    const arriveMinutes = cursorMin;
    const stayMinutes = Math.max(0, poi.stayMinutes ?? 60);
    const departMinutes = arriveMinutes + stayMinutes;
    const closeMin = poi.closeTime ? parseTimeToMinutes(poi.closeTime, -1) : -1;
    const closeWarning = closeMin >= 0 && arriveMinutes >= closeMin;

    stops.push({
      poiId: poi.id,
      arriveMinutes,
      departMinutes,
      arriveTime: formatMinutesToHHMM(arriveMinutes),
      departTime: formatMinutesToHHMM(departMinutes),
      travelMinutesFromPrev: travelMin,
      stayMinutes,
      closeWarning,
    });

    cursorMin = departMinutes;
  });

  return stops;
}
