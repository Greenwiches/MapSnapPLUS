import { haversineDistanceM } from './distance';
import type { SavedPoi } from '../types/models';

/** 归一化 POI 名称：统一全半角括号/横杠、去空格并转小写 */
export function normalizePoiName(name: string): string {
  return name
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[－—–]/g, '-')
    .replace(/\s+/g, '')
    .toLowerCase();
}

/**
 * 判断候选 POI 是否与本地已收藏 POI 为同一地点，避免搜索与地图上出现两个重复 POI。
 */
export function findMatchingSavedPoi(
  candidate: { id?: string; name: string; lonWgs84: number; latWgs84: number },
  savedPois: SavedPoi[]
): SavedPoi | undefined {
  if (candidate.id) {
    const byAmapId = savedPois.find((p) => p.amapId && p.amapId === candidate.id);
    if (byAmapId) return byAmapId;
  }

  const candNorm = normalizePoiName(candidate.name);
  if (!candNorm) return undefined;

  let bestContain: { poi: SavedPoi; dist: number } | null = null;

  for (const p of savedPois) {
    const dist = haversineDistanceM(
      { lon: candidate.lonWgs84, lat: candidate.latWgs84 },
      { lon: p.lonWgs84, lat: p.latWgs84 }
    );
    const savedNorm = normalizePoiName(p.name);
    if (!savedNorm) continue;

    if (candNorm === savedNorm && dist <= 150) {
      return p;
    }

    if (dist <= 35) {
      const minLen = Math.min(candNorm.length, savedNorm.length);
      if (minLen >= 2 && (candNorm.includes(savedNorm) || savedNorm.includes(candNorm))) {
        if (!bestContain || dist < bestContain.dist) {
          bestContain = { poi: p, dist };
        }
      }
    }
  }

  return bestContain?.poi;
}

/**
 * 从子 POI / 门 / 功能区名称中提取主体地点名（用于检索其他门和主体 AOI 边界）。
 * 例如：
 * - "广州大学生活区" -> "广州大学"
 * - "广州大学(大学城校区)-东门" -> "广州大学"
 * - "中山大学南校园北门" -> "中山大学"
 * - "广东省博物馆东入口" -> "广东省博物馆"
 */
export function extractPoiSubjectName(name: string): string {
  const raw = name.trim();
  if (!raw) return '';

  // 先统一括号并去掉末尾 "-xx门" / "·xx门" / 括号补充说明
  let s = raw
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[－—–]/g, '-');

  const dashParts = s.split('-');
  if (dashParts.length > 1 && dashParts[0].trim().length >= 2) {
    s = dashParts[0].trim();
  }

  // 记录去括号后的基础名作为保底
  const withoutParen = s.replace(/\([^)]*\)/g, '').trim();
  s = withoutParen;

  // 循环剥离尾部常见的出入口、方位门、校园分区后缀
  const suffixPatterns = [
    /(生活区|教学区|办公区|南校园|北校园|东校园|西校园|南校区|北校区|东校区|西校区|大学城校区|老校区|新校区|本部)$/,
    /(东南|东北|西南|西北|正|主|侧|东|南|西|北|前|后|大|小|\d+号)?(校门|大门|门岗|门楼|正门|门|出入口|入口|出口|通道|岗亭)$/,
    /(游客中心|停车场|售票处|服务台|广场|一期|二期|三期|A区|B区|C区|D区)$/i,
  ];

  let changed = true;
  let guard = 0;
  while (changed && guard < 4) {
    changed = false;
    guard++;
    for (const re of suffixPatterns) {
      const next = s.replace(re, '').trim();
      if (next !== s && next.length >= 2) {
        s = next;
        changed = true;
      }
    }
  }

  // 防止剥离过短
  if (s.length < 2) {
    return withoutParen.length >= 2 ? withoutParen : raw;
  }
  return s;
}

/**
 * 简化地图上展示的关联门名称，避免胶囊过长遮挡。
 * 例如：
 * - ("广州大学(大学城校区)-东门", "广州大学") -> "东门"
 * - ("广州大学生活区北门", "广州大学") -> "生活区北门"
 */
export function simplifyGateLabel(gateName: string, subjectName: string): string {
  const raw = gateName
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[－—–]/g, '-')
    .trim();

  if (raw.includes('-')) {
    const tail = raw.split('-').slice(1).join('-').trim();
    if (tail) return tail;
  }

  let s = raw.replace(/\([^)]*\)/g, '').trim();
  const cleanSub = subjectName.replace(/（/g, '(').replace(/）/g, ')').replace(/\([^)]*\)/g, '').trim();
  if (cleanSub && s.startsWith(cleanSub)) {
    const rest = s.slice(cleanSub.length).replace(/^[·\-\s]+/, '').trim();
    if (rest) return rest;
  }

  if (s.length > 8) {
    const m = s.match(/((生活区|教学区|南区|北区|东区|西区)?(东南|东北|西南|西北|正|主|侧|东|南|西|北|\d+号)?(校门|大门|门|出入口|入口|出口))$/);
    if (m?.[1]) return m[1];
  }
  return s || raw;
}
