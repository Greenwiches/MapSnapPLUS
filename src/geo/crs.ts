import type { CoordinateGcj02, CoordinateWgs84, DatumType } from '../types/models';

const PI = Math.PI;
const A = 6378245.0; // Krasovsky 1940 长半轴
const EE = 0.00669342162296594323; // 偏心率平方

/** 粗略判断坐标是否落在中国大陆/港澳台 GCJ-02 加密范围内 */
export function isInChina(lon: number, lat: number): boolean {
  return lon >= 72.004 && lon <= 137.8347 && lat >= 0.8293 && lat <= 55.8271;
}

function transformLat(x: number, y: number): number {
  let ret =
    -100.0 +
    2.0 * x +
    3.0 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLon(x: number, y: number): number {
  let ret =
    300.0 +
    x +
    2.0 * y +
    0.1 * x * x +
    0.1 * x * y +
    0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
  return ret;
}

function delta(lon: number, lat: number): { dLon: number; dLat: number } {
  let dLat = transformLat(lon - 105.0, lat - 35.0);
  let dLon = transformLon(lon - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLon = (dLon * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return { dLon, dLat };
}

/** WGS-84 转 GCJ-02（中国境外原样返回） */
export function wgs84ToGcj02(lon: number, lat: number): CoordinateGcj02 {
  if (!isInChina(lon, lat)) {
    return { lon, lat };
  }
  const { dLon, dLat } = delta(lon, lat);
  return { lon: lon + dLon, lat: lat + dLat };
}

/**
 * GCJ-02 转 WGS-84（采用定点迭代法反演，往返误差 < 0.05 米）
 */
export function gcj02ToWgs84(lon: number, lat: number): CoordinateWgs84 {
  if (!isInChina(lon, lat)) {
    return { lon, lat };
  }
  let wLon = lon;
  let wLat = lat;
  for (let i = 0; i < 6; i++) {
    const g = wgs84ToGcj02(wLon, wLat);
    const errLon = g.lon - lon;
    const errLat = g.lat - lat;
    wLon -= errLon;
    wLat -= errLat;
    if (Math.abs(errLon) < 1e-9 && Math.abs(errLat) < 1e-9) {
      break;
    }
  }
  return { lon: wLon, lat: wLat };
}

/** 将内部 WGS-84 坐标转换为当前底图 datum 所需坐标 */
export function transformForLayerDatum(
  lonWgs84: number,
  latWgs84: number,
  datum: DatumType
): { lon: number; lat: number } {
  if (datum === 'GCJ02') {
    return wgs84ToGcj02(lonWgs84, latWgs84);
  }
  return { lon: lonWgs84, lat: latWgs84 };
}

/** 将地图点击坐标从当前底图 datum 转回内部 WGS-84 */
export function inverseFromLayerDatum(
  lon: number,
  lat: number,
  datum: DatumType
): CoordinateWgs84 {
  if (datum === 'GCJ02') {
    return gcj02ToWgs84(lon, lat);
  }
  return { lon, lat };
}

/** 格式化坐标为可读字符串 */
export function formatCoord(lon: number, lat: number, digits = 6): string {
  return `${lon.toFixed(digits)}, ${lat.toFixed(digits)}`;
}
