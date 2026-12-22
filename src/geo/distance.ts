import type { CoordinateWgs84 } from '../types/models';

const EARTH_RADIUS_M = 6371008.8;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/** 使用 Haversine 公式计算两 WGS-84 点间的球面大圆距离（米） */
export function haversineDistanceM(a: CoordinateWgs84, b: CoordinateWgs84): number {
  const dLat = (b.lat - a.lat) * DEG2RAD;
  const dLon = (b.lon - a.lon) * DEG2RAD;
  const lat1 = a.lat * DEG2RAD;
  const lat2 = b.lat * DEG2RAD;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_M * c;
}

/** 计算从点 a 指向点 b 的初始方位角（0°~360°，正北为 0°，顺时针） */
export function bearingDeg(a: CoordinateWgs84, b: CoordinateWgs84): number {
  const lat1 = a.lat * DEG2RAD;
  const lat2 = b.lat * DEG2RAD;
  const dLon = (b.lon - a.lon) * DEG2RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * RAD2DEG) % 360 + 360) % 360;
}

const CARDINALS_ZH = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const;

/** 将方位角转换为 8 方位中文方向 */
export function bearingToCardinalZh(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return CARDINALS_ZH[idx];
}

/** 计算折线总长度（米） */
export function totalPathDistanceM(points: CoordinateWgs84[]): number {
  if (points.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += haversineDistanceM(points[i - 1], points[i]);
  }
  return sum;
}

/** 格式化距离为人类可读字符串 */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '--';
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  if (meters < 10000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

/** 格式化耗时（秒）为中文字符串 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--';
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 1) return '< 1 分钟';
  if (totalMin < 60) return `${totalMin} 分钟`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分钟`;
}
