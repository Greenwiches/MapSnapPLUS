import type { RouteMode, RouteStep } from '../types/models';

const MAJOR_ACTION_RE = /(换乘|乘坐|左转|右转|掉头|过桥|天桥|隧道|进入|环岛|高架|出口)/;

function isTransitBoardStep(step: RouteStep): boolean {
  return step.instruction.trim().startsWith('乘坐 ');
}

function isWalkSummaryStep(step: RouteStep): boolean {
  return step.instruction.trim().startsWith('步行约 ');
}

function cleanRoadKey(road: string | undefined): string {
  const raw = (road ?? '').trim();
  if (!raw || raw === '无名道路' || raw === '内部道路' || raw === '人行道') return '';
  return raw.split('/')[0].trim();
}

function mergeConsecutiveSameRoad(steps: RouteStep[]): RouteStep[] {
  const out: RouteStep[] = [];
  for (const st of steps) {
    const prev = out[out.length - 1];
    const key = cleanRoadKey(st.road);
    const prevKey = prev ? cleanRoadKey(prev.road) : '';
    const isTransit = isTransitBoardStep(st) || isWalkSummaryStep(st);
    const prevIsTransit = prev ? isTransitBoardStep(prev) || isWalkSummaryStep(prev) : false;

    if (prev && key && key === prevKey && !isTransit && !prevIsTransit) {
      const totalDist = prev.distanceM + st.distanceM;
      const totalDur = prev.durationS + st.durationS;
      out[out.length - 1] = {
        ...prev,
        distanceM: totalDist,
        durationS: totalDur,
        endCoordWgs84: st.endCoordWgs84 ?? prev.endCoordWgs84,
        instruction:
          prev.instruction.includes(key) || !key
            ? prev.instruction
            : `沿 ${key} 前行`,
      };
      continue;
    }
    out.push({ ...st });
  }
  return out;
}

/**
 * 精简导航与路线卡片展示的步骤列表：
 * - transit（公交）：移除零碎步行转向步，仅保留乘车大段；长距离步行（> 400m）合并为 1 条摘要
 * - walking / bicycling：合并同路名、过滤微小噪点步，并收敛在最多 7 步核心节点
 * - driving：合并连续同路名并过滤 < 40m 无名微调步
 */
export function simplifyRouteSteps(steps: RouteStep[], mode: RouteMode): RouteStep[] {
  if (!steps || steps.length === 0) return [];

  if (mode === 'transit') {
    const out: RouteStep[] = [];
    let walkDist = 0;
    let walkDur = 0;
    let walkEnd: [number, number] | undefined;
    let hasBoardStep = false;

    const flushWalk = (force = false) => {
      if (walkDist > 400 || (force && walkDist > 0)) {
        out.push({
          instruction: `步行约 ${Math.round(walkDist)} 米`,
          road: '',
          distanceM: walkDist,
          durationS: walkDur,
          endCoordWgs84: walkEnd,
        });
      }
      walkDist = 0;
      walkDur = 0;
      walkEnd = undefined;
    };

    for (const st of steps) {
      if (isTransitBoardStep(st)) {
        hasBoardStep = true;
        flushWalk(false);
        out.push(st);
      } else {
        walkDist += st.distanceM || 0;
        walkDur += st.durationS || 0;
        if (st.endCoordWgs84) walkEnd = st.endCoordWgs84;
      }
    }
    flushWalk(!hasBoardStep);
    return out;
  }

  const merged = mergeConsecutiveSameRoad(steps);

  if (mode === 'driving') {
    const filtered: RouteStep[] = [];
    for (let i = 0; i < merged.length; i++) {
      const st = merged[i];
      const isEdge = i === 0 || i === merged.length - 1;
      const roadKey = cleanRoadKey(st.road);
      if (!isEdge && !roadKey && st.distanceM < 40 && filtered.length > 0) {
        const last = filtered[filtered.length - 1];
        filtered[filtered.length - 1] = {
          ...last,
          distanceM: last.distanceM + st.distanceM,
          durationS: last.durationS + st.durationS,
          endCoordWgs84: st.endCoordWgs84 ?? last.endCoordWgs84,
        };
        continue;
      }
      filtered.push(st);
    }
    return filtered;
  }

  // walking / bicycling
  const minKeepM = mode === 'walking' ? 60 : 100;
  const compacted: RouteStep[] = [];
  for (let i = 0; i < merged.length; i++) {
    const st = merged[i];
    const isEdge = i === 0 || i === merged.length - 1;
    const isMajor = MAJOR_ACTION_RE.test(st.instruction);
    if (!isEdge && !isMajor && st.distanceM < minKeepM && compacted.length > 0) {
      const prev = compacted[compacted.length - 1];
      compacted[compacted.length - 1] = {
        ...prev,
        distanceM: prev.distanceM + st.distanceM,
        durationS: prev.durationS + st.durationS,
        endCoordWgs84: st.endCoordWgs84 ?? prev.endCoordWgs84,
      };
      continue;
    }
    compacted.push(st);
  }

  if (compacted.length <= 7) return compacted;

  // 超过 7 步时：保留首步、末步 + 中间里程最大的 5 步（保持原顺序）
  const middle = compacted.slice(1, -1).map((st, idx) => ({
    st,
    idx: idx + 1,
    score: st.distanceM + (MAJOR_ACTION_RE.test(st.instruction) ? 80 : 0),
  }));
  middle.sort((a, b) => b.score - a.score);
  const keepIdx = new Set<number>([0, compacted.length - 1]);
  for (const item of middle.slice(0, 5)) {
    keepIdx.add(item.idx);
  }
  return compacted.filter((_, i) => keepIdx.has(i));
}
