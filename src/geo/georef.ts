import { fromLonLat, toLonLat } from 'ol/proj';
import type { CoordinateWgs84 } from '../types/models';

/** 标准 WGS-84 (EPSG:4326) .prj 文件内容 */
export const WGS84_PRJ_TEXT =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

/** 根据图片文件名推导标准 ESRI World File 扩展名 */
export function worldFileExtensionFor(filename: string): string {
  const low = filename.toLowerCase();
  if (low.endsWith('.jpg') || low.endsWith('.jpeg')) return '.jgw';
  if (low.endsWith('.png')) return '.pgw';
  if (low.endsWith('.tif') || low.endsWith('.tiff')) return '.tfw';
  if (low.endsWith('.bmp')) return '.bpw';
  if (low.endsWith('.gif')) return '.gfw';
  if (low.endsWith('.webp')) return '.wld';
  return '.wld';
}

export function buildSidecarFileNames(fileName: string): {
  worldFileName: string;
  prjFileName: string;
} {
  const clean = fileName.trim() || 'overlay.png';
  const dot = clean.lastIndexOf('.');
  const base = dot > 0 ? clean.slice(0, dot) : clean;
  return {
    worldFileName: `${base}${worldFileExtensionFor(clean)}`,
    prjFileName: `${base}.prj`,
  };
}

/**
 * 基于 EPSG:3857 正形投影计算配准图像的四个地理角点（顺时针旋转 rotationDeg）
 * 返回顺序：[TL, TR, BR, BL]，均为 WGS-84 [lon, lat]
 */
export function computeOverlayCornersWgs84(
  centerWgs84: CoordinateWgs84,
  widthMeters: number,
  heightMeters: number,
  rotationDeg: number
): [[number, number], [number, number], [number, number], [number, number]] {
  const [cx, cy] = fromLonLat([centerWgs84.lon, centerWgs84.lat]);
  const hw = widthMeters / 2;
  const hh = heightMeters / 2;
  // 顺时针旋转角度（数学角为负）
  const rad = (-rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rotatePt = (dx: number, dy: number): [number, number] => {
    const mx = cx + dx * cos - dy * sin;
    const my = cy + dx * sin + dy * cos;
    const [lon, lat] = toLonLat([mx, my]);
    return [lon, lat];
  };

  return [
    rotatePt(-hw, hh), // TL
    rotatePt(hw, hh), // TR
    rotatePt(hw, -hh), // BR
    rotatePt(-hw, -hh), // BL
  ];
}

/**
 * 由配准参数生成标准 ESRI 6 参数 World File（EPSG:4326 WGS-84）
 * 行顺序：A, D, B, E, C, F
 * x_geo = A * col + B * row + C
 * y_geo = D * col + E * row + F
 */
export function buildWorldFileText(
  centerWgs84: CoordinateWgs84,
  widthMeters: number,
  heightMeters: number,
  rotationDeg: number,
  imgWidth: number,
  imgHeight: number
): string {
  const w = Math.max(1, imgWidth);
  const h = Math.max(1, imgHeight);
  const [tl, tr, , bl] = computeOverlayCornersWgs84(
    centerWgs84,
    widthMeters,
    heightMeters,
    rotationDeg
  );

  // 每列增量 vector (TR - TL) / w；每行增量 vector (BL - TL) / h
  const A = (tr[0] - tl[0]) / w;
  const D = (tr[1] - tl[1]) / w;
  const B = (bl[0] - tl[0]) / h;
  const E = (bl[1] - tl[1]) / h;
  // 左上角像素中心 (0.5, 0.5)
  const C = tl[0] + 0.5 * A + 0.5 * B;
  const F = tl[1] + 0.5 * D + 0.5 * E;

  const fmt = (n: number) => n.toFixed(12);
  return [fmt(A), fmt(D), fmt(B), fmt(E), fmt(C), fmt(F)].join('\n');
}

/**
 * 解析标准 6 参数 World File，反推配准参数 { centerWgs84, widthMeters, heightMeters, rotationDeg }
 * 自动兼容 WGS-84 (|x| <= 180) 与 Web Mercator EPSG:3857 坐标
 */
export function parseWorldFileToOverlay(
  text: string,
  imgWidth: number,
  imgHeight: number
): {
  centerWgs84: CoordinateWgs84;
  widthMeters: number;
  heightMeters: number;
  rotationDeg: number;
} | null {
  const nums = text
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  if (nums.length < 6 || imgWidth <= 0 || imgHeight <= 0) return null;

  const [A, D, B, E, C, F] = nums;
  const isWgs = Math.abs(C) <= 180 && Math.abs(F) <= 90;

  // 角点偏移（还原到外边界而非像素中心）
  const cornerGeo = (col: number, row: number): [number, number] => [
    C + (col - 0.5) * A + (row - 0.5) * B,
    F + (col - 0.5) * D + (row - 0.5) * E,
  ];

  const to3857 = (pt: [number, number]): [number, number] =>
    isWgs ? (fromLonLat(pt) as [number, number]) : pt;

  const tlM = to3857(cornerGeo(0, 0));
  const trM = to3857(cornerGeo(imgWidth, 0));
  const blM = to3857(cornerGeo(0, imgHeight));
  const brM = to3857(cornerGeo(imgWidth, imgHeight));

  const cx = (tlM[0] + brM[0]) / 2;
  const cy = (tlM[1] + brM[1]) / 2;
  const [cLon, cLat] = toLonLat([cx, cy]);

  const widthMeters = Math.hypot(trM[0] - tlM[0], trM[1] - tlM[1]);
  const heightMeters = Math.hypot(blM[0] - tlM[0], blM[1] - tlM[1]);
  // 顺时针旋转角
  const rotationDeg = (-Math.atan2(trM[1] - tlM[1], trM[0] - tlM[0]) * 180) / Math.PI;

  if (!Number.isFinite(widthMeters) || !Number.isFinite(heightMeters) || widthMeters <= 0 || heightMeters <= 0) {
    return null;
  }

  return {
    centerWgs84: { lon: cLon, lat: cLat },
    widthMeters,
    heightMeters,
    rotationDeg: Number.isFinite(rotationDeg) ? rotationDeg : 0,
  };
}
