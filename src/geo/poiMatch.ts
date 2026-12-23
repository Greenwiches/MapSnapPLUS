import { haversineDistanceM } from './distance';
import type { CoordinateWgs84, SavedPoi } from '../types/models';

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
 */
export function extractPoiSubjectName(name: string): string {
  const raw = name.trim();
  if (!raw) return '';

  let s = raw
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[－—–]/g, '-');

  const dashParts = s.split('-');
  if (dashParts.length > 1 && dashParts[0].trim().length >= 2) {
    s = dashParts[0].trim();
  }

  const withoutParen = s.replace(/\([^)]*\)/g, '').trim();
  s = withoutParen;

  const suffixPatterns = [
    /(生活区|教学区|办公区|南校园|北校园|东校园|西校园|南校区|北校区|东校区|西校区|大学城校区|老校区|新校区|本部)$/,
    /(东南|东北|西南|西北|正|主|侧|东|南|西|北|前|后|大|小|\d+号|[一二三四五六七八九十]+号)?(校门|大门|门岗|门楼|正门|门|出入口|入口|出口|检票口|安检口|通道|岗亭)$/,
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

  if (s.length < 2) {
    return withoutParen.length >= 2 ? withoutParen : raw;
  }
  return s;
}

/** 误判黑名单：绝不是“门/出入口”的含“门”词或无关邻近设施 */
const GATE_BLACKLIST_RE =
  /(门诊|急诊|门急诊|部门|门店|门市|门面|门窗|专门|澳门|阀门|快门|热门|冷门|门前|门卫室|传达室|医院|分院|诊所|药房|药店|商店|超市|便利店|餐厅|饭店|酒店|宾馆|咖啡|停车场|车库|泊车|卫生间|公厕|厕所|银行|atm|快递|驿站|宿舍楼|教学楼|办公楼|实验楼|病房|住院)/i;

/** 出入口真实后缀白名单：必须以明确门类词结尾 */
const GATE_SUFFIX_WHITELIST_RE =
  /(正门|大门|校门|北门|南门|东门|西门|东北门|东南门|西北门|西南门|侧门|后门|前门|主门|副门|新门|老门|小门|\d+号门|[一二三四五六七八九十]+号门|人行门|车行门|出入口|入口|出口|检票口|安检口|进站口|出站口|登塔口)$/;

/**
 * 严格校验某个候选点是否为目标主体的真实“门/出入口”。
 * 彻底杜绝「广州大学门诊部」「星海音乐厅门前停车场」「二沙岛分院门诊楼」等误配。
 */
export function isValidGateName(
  name: string,
  subjectName: string,
  isOfficialChild = false
): boolean {
  const raw = name.trim();
  if (!raw || GATE_BLACKLIST_RE.test(raw)) return false;

  // 去除末尾括号补充（如 "(人行)" "(仅车辆)"），校验主干结尾
  const core = raw
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[－—–]/g, '-')
    .replace(/\([^)]*\)\s*$/, '')
    .trim();

  if (!GATE_SUFFIX_WHITELIST_RE.test(core)) return false;

  // 非官方父子关系（周边检索结果）必须以完整主体名开头，防止混入邻近机构大门
  if (!isOfficialChild) {
    const cleanSub = normalizePoiName(subjectName).replace(/\([^)]*\)/g, '');
    const cleanCore = normalizePoiName(core);
    if (!cleanSub || cleanSub.length < 2) return false;
    if (!cleanCore.startsWith(cleanSub)) return false;
  }

  return true;
}

/**
 * 严格校验候选 AOI 名称是否真正对应目标地点/主体。
 * 防止搜「星海音乐厅」却错配为整个「二沙岛」等无关大范围多边形。
 */
export function isAoiNameMatchingTarget(
  aoiName: string,
  targetName: string,
  subjectName: string
): boolean {
  const clean = (s: string) =>
    normalizePoiName(s).replace(/\([^)]*\)/g, '');

  const aoi = clean(aoiName);
  const target = clean(targetName);
  const subject = clean(subjectName);
  if (!aoi || aoi.length < 2) return false;

  const refCandidates = [target, subject].filter((x) => x.length >= 2);
  for (const ref of refCandidates) {
    if (aoi === ref) return true;
    // 一方完整包含另一方，且长度差距不可过于悬殊（防止“岛”误配具体建筑）
    if (aoi.includes(ref) || ref.includes(aoi)) {
      const ratio = Math.min(aoi.length, ref.length) / Math.max(aoi.length, ref.length);
      if (ratio >= 0.5) return true;
    }
  }

  // 兜底：字符交集覆盖率（针对带简称/括号差异的同主体）
  const base = subject || target;
  if (!base) return false;
  const baseChars = new Set(base.split(''));
  let hit = 0;
  for (const ch of baseChars) {
    if (aoi.includes(ch)) hit++;
  }
  const coverage = hit / baseChars.size;
  const aoiSet = new Set(aoi.split(''));
  let revHit = 0;
  for (const ch of aoiSet) {
    if (base.includes(ch)) revHit++;
  }
  const revCoverage = revHit / aoiSet.size;
  return coverage >= 0.8 && revCoverage >= 0.65;
}

/**
 * 简化地图上展示的关联门名称，避免胶囊过长遮挡。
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
  const cleanSub = subjectName
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\([^)]*\)/g, '')
    .trim();
  if (cleanSub && s.startsWith(cleanSub)) {
    const rest = s.slice(cleanSub.length).replace(/^[·\-\s]+/, '').trim();
    if (rest) return rest;
  }

  if (s.length > 8) {
    const m = s.match(
      /((生活区|教学区|南区|北区|东区|西区)?(东南|东北|西南|西北|正|主|侧|东|南|西|北|\d+号)?(校门|大门|门|出入口|入口|出口))$/
    );
    if (m?.[1]) return m[1];
  }
  return s || raw;
}

/**
 * 单调链凸包 + 柔和外扩（米）—— 当国内无梯子访问不了 OSM 时，
 * 将高德官方 parent.children 多个子设施点合成为园区近似范围轮廓。
 */
export function computeConvexHullBufferWgs84(
  points: CoordinateWgs84[],
  bufferMeters = 35
): [number, number][] | null {
  if (points.length < 3) return null;

  const sorted = [...points].sort((a, b) => a.lon - b.lon || a.lat - b.lat);
  const cross = (o: CoordinateWgs84, a: CoordinateWgs84, b: CoordinateWgs84) =>
    (a.lon - o.lon) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lon - o.lon);

  const lower: CoordinateWgs84[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: CoordinateWgs84[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);
  if (hull.length < 3) return null;

  const cLon = hull.reduce((s, p) => s + p.lon, 0) / hull.length;
  const cLat = hull.reduce((s, p) => s + p.lat, 0) / hull.length;
  const metersPerDegLat = 111320;
  const metersPerDegLon = Math.max(20000, Math.cos((cLat * Math.PI) / 180) * metersPerDegLat);

  const buffered: [number, number][] = hull.map((p) => {
    const dx = (p.lon - cLon) * metersPerDegLon;
    const dy = (p.lat - cLat) * metersPerDegLat;
    const len = Math.hypot(dx, dy);
    if (len < 1) return [p.lon, p.lat];
    const nx = dx / len;
    const ny = dy / len;
    return [
      p.lon + (nx * bufferMeters) / metersPerDegLon,
      p.lat + (ny * bufferMeters) / metersPerDegLat,
    ];
  });

  buffered.push([buffered[0][0], buffered[0][1]]);
  return buffered;
}
