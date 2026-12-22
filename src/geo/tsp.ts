import type { CoordinateWgs84, SavedPoi } from '../types/models';
import { haversineDistanceM, totalPathDistanceM } from './distance';

export interface TspResult {
  orderedPois: SavedPoi[];
  beforeDistanceM: number;
  afterDistanceM: number;
  savedDistanceM: number;
}

function poiCoord(p: SavedPoi): CoordinateWgs84 {
  return { lon: p.lonWgs84, lat: p.latWgs84 };
}

/**
 * 固定起点的顺路排序（最近邻构造 + 2-opt 开放路径局部优化）
 * - 若传入 startOrigin（例如当前 GPS 位置），会选离起点最近的 POI 作为第 1 站，并以该站开跑
 * - 否则固定当前第 1 站不变，优化后续访问顺序
 */
export function optimizePoiOrder(
  pois: SavedPoi[],
  startOrigin?: CoordinateWgs84
): TspResult {
  if (pois.length <= 2) {
    const dist = totalPathDistanceM(pois.map(poiCoord));
    return {
      orderedPois: pois.map((p, idx) => ({ ...p, orderIndex: idx })),
      beforeDistanceM: dist,
      afterDistanceM: dist,
      savedDistanceM: 0,
    };
  }

  const beforeDistanceM = totalPathDistanceM(pois.map(poiCoord));

  // 选择首站
  let startIdx = 0;
  if (startOrigin) {
    let bestD = Infinity;
    for (let i = 0; i < pois.length; i++) {
      const d = haversineDistanceM(startOrigin, poiCoord(pois[i]));
      if (d < bestD) {
        bestD = d;
        startIdx = i;
      }
    }
  }

  // 最近邻构造
  const remaining = pois.map((p, idx) => ({ p, idx })).filter((item) => item.idx !== startIdx);
  const route: SavedPoi[] = [pois[startIdx]];

  while (remaining.length > 0) {
    const last = poiCoord(route[route.length - 1]);
    let bestPos = 0;
    let bestD = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistanceM(last, poiCoord(remaining[i].p));
      if (d < bestD) {
        bestD = d;
        bestPos = i;
      }
    }
    route.push(remaining.splice(bestPos, 1)[0].p);
  }

  // 2-opt 局部优化（固定 route[0] 作为起点）
  const n = route.length;
  const distMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = haversineDistanceM(poiCoord(route[i]), poiCoord(route[j]));
      distMatrix[i][j] = d;
      distMatrix[j][i] = d;
    }
  }

  let order = Array.from({ length: n }, (_, i) => i);
  let improved = true;
  let iter = 0;
  while (improved && iter < 50) {
    improved = false;
    iter++;
    for (let i = 1; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = order[i - 1];
        const b = order[i];
        const c = order[j];
        const d = j + 1 < n ? order[j + 1] : -1;

        const oldCost = distMatrix[a][b] + (d === -1 ? 0 : distMatrix[c][d]);
        const newCost = distMatrix[a][c] + (d === -1 ? 0 : distMatrix[b][d]);

        if (newCost + 1e-6 < oldCost) {
          const reversed = order.slice(i, j + 1).reverse();
          order = [...order.slice(0, i), ...reversed, ...order.slice(j + 1)];
          improved = true;
        }
      }
    }
  }

  const orderedPois = order.map((idx, newOrder) => ({ ...route[idx], orderIndex: newOrder }));
  const afterDistanceM = totalPathDistanceM(orderedPois.map(poiCoord));

  return {
    orderedPois,
    beforeDistanceM,
    afterDistanceM,
    savedDistanceM: Math.max(0, beforeDistanceM - afterDistanceM),
  };
}
