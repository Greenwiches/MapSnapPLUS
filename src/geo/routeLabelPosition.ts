import { haversineDistanceM } from './distance';

/** 计算折线累计长度比例处的坐标 */
function pointAtRatio(coords: [number, number][], ratio: number): [number, number] {
  if (coords.length === 0) return [0, 0];
  if (coords.length === 1) return coords[0];
  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(
      cum[i - 1] +
        haversineDistanceM(
          { lon: coords[i - 1][0], lat: coords[i - 1][1] },
          { lon: coords[i][0], lat: coords[i][1] }
        )
    );
  }
  const total = cum[cum.length - 1];
  if (total <= 1e-6) return coords[Math.floor(coords.length * ratio)] ?? coords[0];
  const target = Math.max(0, Math.min(total, total * ratio));
  for (let i = 1; i < cum.length; i++) {
    if (cum[i] >= target) {
      const segLen = cum[i] - cum[i - 1];
      const t = segLen > 1e-6 ? (target - cum[i - 1]) / segLen : 0;
      return [
        coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]),
        coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1]),
      ];
    }
  }
  return coords[coords.length - 1];
}

/**
 * 为多条同屏路线挑选互不重叠的悬浮胶囊标签坐标：
 * - 主路线（无 otherLines）取折线累计长度 50% 中点
 * - 备选路线优先挑选距离其他已占位路线/主路线所有顶点最小距离最大的分叉点
 */
export function pickDistinctLabelCoord(
  candidateLine: [number, number][],
  otherLines: [number, number][][] = [],
  fallbackRatio = 0.5
): [number, number] {
  if (candidateLine.length === 0) return [0, 0];
  if (candidateLine.length === 1) return candidateLine[0];
  if (otherLines.length === 0) {
    return pointAtRatio(candidateLine, fallbackRatio);
  }

  // 均匀采样备选路线内部点（避开两端 12% 以防盖住起终点气泡）
  const refPoints: [number, number][] = [];
  for (const line of otherLines) {
    const stride = Math.max(1, Math.floor(line.length / 80));
    for (let i = 0; i < line.length; i += stride) {
      refPoints.push(line[i]);
    }
  }
  if (refPoints.length === 0) {
    return pointAtRatio(candidateLine, fallbackRatio);
  }

  const startIdx = Math.max(0, Math.floor(candidateLine.length * 0.12));
  const endIdx = Math.min(candidateLine.length - 1, Math.ceil(candidateLine.length * 0.88));
  let bestPt = pointAtRatio(candidateLine, fallbackRatio);
  let bestMinDist = -1;

  const candStride = Math.max(1, Math.floor((endIdx - startIdx) / 60));
  for (let i = startIdx; i <= endIdx; i += candStride) {
    const pt = candidateLine[i];
    let minDist = Infinity;
    for (let j = 0; j < refPoints.length; j++) {
      const rp = refPoints[j];
      const d = haversineDistanceM({ lon: pt[0], lat: pt[1] }, { lon: rp[0], lat: rp[1] });
      if (d < minDist) minDist = d;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestPt = pt;
    }
  }

  // 如果两条线几乎完全重合，按 fallbackRatio 错开
  if (bestMinDist < 40) {
    return pointAtRatio(candidateLine, fallbackRatio);
  }
  return bestPt;
}
