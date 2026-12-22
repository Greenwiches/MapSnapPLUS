import type { BBoxWgs84, SavedPoi } from '../types/models';

export interface TileRange {
  z: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  count: number;
}

export interface DownloadEstimate {
  ranges: TileRange[];
  tilesPerLayer: number;
  totalTiles: number;
  estimatedBytes: number;
  estimatedMB: number;
  warnLarge: boolean;
}

const MAX_MERCATOR_LAT = 85.05112878;

/** WGS-84 经纬度转 Web Mercator (EPSG:3857) XYZ 瓦片索引 */
export function lonLatToTileXY(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = Math.pow(2, z);
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const clampedLon = Math.max(-180, Math.min(180, lon));
  const x = Math.min(n - 1, Math.max(0, Math.floor(((clampedLon + 180) / 360) * n)));
  const latRad = (clampedLat * Math.PI) / 180;
  const yRaw = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const y = Math.min(n - 1, Math.max(0, Math.floor(yRaw)));
  return { x, y };
}

/** 将 BBox 外扩指定千米数 */
export function expandBboxByKm(bbox: BBoxWgs84, bufferKm: number): BBoxWgs84 {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const centerLat = (minLat + maxLat) / 2;
  const dLat = bufferKm / 111.32;
  const cosLat = Math.max(0.15, Math.cos((centerLat * Math.PI) / 180));
  const dLon = bufferKm / (111.32 * cosLat);
  return [
    Math.max(-180, minLon - dLon),
    Math.max(-MAX_MERCATOR_LAT, minLat - dLat),
    Math.min(180, maxLon + dLon),
    Math.min(MAX_MERCATOR_LAT, maxLat + dLat),
  ];
}

/** 根据 POI 列表计算外接包围盒并外扩缓冲（千米） */
export function computePoisBbox(pois: SavedPoi[], bufferKm = 1.5): BBoxWgs84 | null {
  if (pois.length === 0) return null;
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const p of pois) {
    if (p.lonWgs84 < minLon) minLon = p.lonWgs84;
    if (p.latWgs84 < minLat) minLat = p.latWgs84;
    if (p.lonWgs84 > maxLon) maxLon = p.lonWgs84;
    if (p.latWgs84 > maxLat) maxLat = p.latWgs84;
  }
  return expandBboxByKm([minLon, minLat, maxLon, maxLat], bufferKm);
}

/** 计算包围盒在 [minZoom, maxZoom] 内的瓦片索引范围 */
export function bboxToTileRanges(bbox: BBoxWgs84, minZoom: number, maxZoom: number): TileRange[] {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const z0 = Math.max(0, Math.min(minZoom, maxZoom));
  const z1 = Math.min(20, Math.max(minZoom, maxZoom));
  const ranges: TileRange[] = [];

  for (let z = z0; z <= z1; z++) {
    const nw = lonLatToTileXY(minLon, maxLat, z);
    const se = lonLatToTileXY(maxLon, minLat, z);
    const minX = Math.min(nw.x, se.x);
    const maxX = Math.max(nw.x, se.x);
    const minY = Math.min(nw.y, se.y);
    const maxY = Math.max(nw.y, se.y);
    const count = (maxX - minX + 1) * (maxY - minY + 1);
    ranges.push({ z, minX, maxX, minY, maxY, count });
  }
  return ranges;
}

/** 估算多图层下载瓦片总数与磁盘占用 */
export function estimateDownloadStats(
  bbox: BBoxWgs84,
  minZoom: number,
  maxZoom: number,
  avgTileKbs: number[]
): DownloadEstimate {
  const ranges = bboxToTileRanges(bbox, minZoom, maxZoom);
  const tilesPerLayer = ranges.reduce((sum, r) => sum + r.count, 0);
  const layerCount = Math.max(0, avgTileKbs.length);
  const totalTiles = tilesPerLayer * layerCount;
  const totalKbPerTileSum = avgTileKbs.reduce((s, kb) => s + kb, 0);
  const estimatedBytes = Math.round(tilesPerLayer * totalKbPerTileSum * 1024);
  const estimatedMB = estimatedBytes / (1024 * 1024);
  return {
    ranges,
    tilesPerLayer,
    totalTiles,
    estimatedBytes,
    estimatedMB,
    warnLarge: estimatedMB >= 500,
  };
}

/** 生成包围盒内所有瓦片坐标（用于下载队列） */
export function* iterateTilesInBbox(
  bbox: BBoxWgs84,
  minZoom: number,
  maxZoom: number
): Generator<{ z: number; x: number; y: number }> {
  const ranges = bboxToTileRanges(bbox, minZoom, maxZoom);
  for (const r of ranges) {
    for (let x = r.minX; x <= r.maxX; x++) {
      for (let y = r.minY; y <= r.maxY; y++) {
        yield { z: r.z, x, y };
      }
    }
  }
}

/** 格式化字节数为人类可读大小 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
