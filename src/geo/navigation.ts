import type { CachedRoute, CoordinateWgs84, RouteStep } from '../types/models';
import { haversineDistanceM } from './distance';

export interface RouteProjection {
  distanceToRouteM: number;
  traveledM: number;
  remainingM: number;
  remainingDurationS: number;
  etaTimestamp: number;
  currentStepIndex: number;
  nextStep: RouteStep | null;
  distanceToNextStepM: number;
  closestPointWgs84: CoordinateWgs84;
  progressRatio: number;
}

/** 将经纬度局部线性投影至平面米制坐标（以参考纬度为基准） */
function toLocalMeters(p: CoordinateWgs84, refLat: number): [number, number] {
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.max(0.2, Math.cos((refLat * Math.PI) / 180));
  return [p.lon * mPerDegLon, p.lat * mPerDegLat];
}

function projectPointToSegment(
  p: CoordinateWgs84,
  a: CoordinateWgs84,
  b: CoordinateWgs84
): { t: number; distM: number; closest: CoordinateWgs84 } {
  const refLat = (a.lat + b.lat) / 2;
  const [px, py] = toLocalMeters(p, refLat);
  const [ax, ay] = toLocalMeters(a, refLat);
  const [bx, by] = toLocalMeters(b, refLat);
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-6) {
    t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const distM = Math.hypot(px - cx, py - cy);
  return {
    t,
    distM,
    closest: {
      lon: a.lon + t * (b.lon - a.lon),
      lat: a.lat + t * (b.lat - a.lat),
    },
  };
}

/** Flatten route polyline and steps */
export function flattenRouteGeometry(route: CachedRoute): {
  points: CoordinateWgs84[];
  cumDistM: number[];
  totalLenM: number;
  stepsWithDist: Array<{ step: RouteStep; startDistM: number; endDistM: number }>;
} {
  const points: CoordinateWgs84[] = [];
  for (const seg of route.segments) {
    for (const [lon, lat] of seg.polylineWgs84) {
      const prev = points[points.length - 1];
      if (prev && Math.abs(prev.lon - lon) < 1e-7 && Math.abs(prev.lat - lat) < 1e-7) {
        continue;
      }
      points.push({ lon, lat });
    }
  }
  const cumDistM: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumDistM.push(cumDistM[i - 1] + haversineDistanceM(points[i - 1], points[i]));
  }
  const totalLenM = cumDistM[cumDistM.length - 1] || 0;

  const stepsWithDist: Array<{ step: RouteStep; startDistM: number; endDistM: number }> = [];
  let cursor = 0;
  for (const seg of route.segments) {
    for (const step of seg.steps) {
      const d = Math.max(0, step.distanceM || 0);
      stepsWithDist.push({ step, startDistM: cursor, endDistM: cursor + d });
      cursor += d;
    }
  }

  return { points, cumDistM, totalLenM, stepsWithDist };
}

/** 将当前 GPS 坐标投影到规划路线上，计算偏航距离、剩余里程、ETA 与下一步转向 */
export function projectPositionOnRoute(
  pos: CoordinateWgs84,
  route: CachedRoute,
  nowMs = Date.now()
): RouteProjection {
  const { points, cumDistM, totalLenM, stepsWithDist } = flattenRouteGeometry(route);
  if (points.length < 2) {
    return {
      distanceToRouteM: 0,
      traveledM: 0,
      remainingM: route.totalDistanceM,
      remainingDurationS: route.totalDurationS,
      etaTimestamp: nowMs + route.totalDurationS * 1000,
      currentStepIndex: 0,
      nextStep: stepsWithDist[0]?.step ?? null,
      distanceToNextStepM: route.totalDistanceM,
      closestPointWgs84: pos,
      progressRatio: 0,
    };
  }

  let bestDistM = Infinity;
  let bestTraveledM = 0;
  let bestClosest = points[0];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const proj = projectPointToSegment(pos, a, b);
    if (proj.distM < bestDistM) {
      bestDistM = proj.distM;
      const segLen = cumDistM[i + 1] - cumDistM[i];
      bestTraveledM = cumDistM[i] + proj.t * segLen;
      bestClosest = proj.closest;
    }
  }

  const ratio = totalLenM > 0 ? Math.max(0, Math.min(1, bestTraveledM / totalLenM)) : 0;
  const remainingM = Math.max(0, route.totalDistanceM * (1 - ratio));
  const remainingDurationS = Math.max(0, route.totalDurationS * (1 - ratio));

  // 根据已行进比例定位当前步骤
  const totalStepDist = stepsWithDist[stepsWithDist.length - 1]?.endDistM || 0;
  const stepCursorDist = totalStepDist > 0 ? ratio * totalStepDist : bestTraveledM;
  let currentStepIndex = 0;
  for (let i = 0; i < stepsWithDist.length; i++) {
    if (stepCursorDist <= stepsWithDist[i].endDistM) {
      currentStepIndex = i;
      break;
    }
    currentStepIndex = i;
  }

  const currentStepEntry = stepsWithDist[currentStepIndex];
  const nextStep = currentStepEntry?.step ?? null;
  const distanceToNextStepM = currentStepEntry
    ? Math.max(0, currentStepEntry.endDistM - stepCursorDist)
    : remainingM;

  return {
    distanceToRouteM: bestDistM,
    traveledM: route.totalDistanceM * ratio,
    remainingM,
    remainingDurationS,
    etaTimestamp: nowMs + remainingDurationS * 1000,
    currentStepIndex,
    nextStep,
    distanceToNextStepM,
    closestPointWgs84: bestClosest,
    progressRatio: ratio,
  };
}

/** 判断是否偏航（默认超过 50 m） */
export function isOffRoute(distanceToRouteM: number, thresholdM = 50): boolean {
  return distanceToRouteM > thresholdM;
}

/** 判断是否到达目标点附近（默认 80 m） */
export function isArrivedAtTarget(
  pos: CoordinateWgs84,
  target: CoordinateWgs84,
  thresholdM = 80
): boolean {
  return haversineDistanceM(pos, target) <= thresholdM;
}
