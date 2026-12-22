import { gcj02ToWgs84, wgs84ToGcj02 } from '../geo/crs';
import type {
  CachedRoute,
  CoordinateWgs84,
  RouteMode,
  RouteSegment,
  RouteStep,
  SavedPoi,
  SearchPoiCandidate,
} from '../types/models';

const AMAP_BASE = 'https://restapi.amap.com';

function ensureKey(apiKey: string): string {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('请先在“设置”中填入高德 Web 服务 API Key');
  }
  return key;
}

function parseAmapError(data: { status?: string; info?: string; infocode?: string }): string {
  const code = data.infocode ?? '';
  if (code === '10001') return '高德 API Key 无效或未开通 Web 服务权限';
  if (code === '10003' || code === '10004') return '高德 API 调用配额已超限，请稍后再试';
  if (code === '10009') return '高德 Key 与平台类型不匹配，请申请“Web服务”类型 Key';
  return `高德接口返回异常：${data.info || code || '未知错误'}`;
}

function parsePolyline(polylineStr: string | undefined): [number, number][] {
  if (!polylineStr) return [];
  const pts: [number, number][] = [];
  for (const pair of polylineStr.split(';')) {
    const [lonStr, latStr] = pair.split(',');
    const lon = Number(lonStr);
    const lat = Number(latStr);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const wgs = gcj02ToWgs84(lon, lat);
    pts.push([wgs.lon, wgs.lat]);
  }
  return pts;
}

/** 去重拼接相邻折线点 */
function appendCoords(target: [number, number][], next: [number, number][]): void {
  for (const pt of next) {
    const last = target[target.length - 1];
    if (last && Math.abs(last[0] - pt[0]) < 1e-7 && Math.abs(last[1] - pt[1]) < 1e-7) {
      continue;
    }
    target.push(pt);
  }
}

/**
 * 调用高德 Web 服务 POI 关键字搜索（返回结果已转为 WGS-84 并保留原始 GCJ-02）
 */
export async function searchAmapPoi(
  keyword: string,
  apiKey: string,
  options?: { city?: string; pageSize?: number }
): Promise<SearchPoiCandidate[]> {
  const key = ensureKey(apiKey);
  const q = keyword.trim();
  if (!q) return [];

  const params = new URLSearchParams({
    key,
    keywords: q,
    offset: String(options?.pageSize ?? 15),
    page: '1',
    extensions: 'base',
  });
  if (options?.city?.trim()) {
    params.set('city', options.city.trim());
  }

  let res: Response;
  try {
    res = await fetch(`${AMAP_BASE}/v3/place/text?${params.toString()}`);
  } catch {
    throw new Error('网络连接失败，请检查网络或切换离线模式');
  }
  if (!res.ok) {
    throw new Error(`高德 POI 请求失败 (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    status?: string;
    info?: string;
    infocode?: string;
    pois?: Array<{
      id: string;
      name: string;
      type?: string;
      address?: string | string[];
      cityname?: string;
      adname?: string;
      location?: string;
    }>;
  };

  if (data.status !== '1') {
    throw new Error(parseAmapError(data));
  }

  return (data.pois ?? [])
    .map((item) => {
      if (!item.location || !item.location.includes(',')) return null;
      const [lonStr, latStr] = item.location.split(',');
      const gLon = Number(lonStr);
      const gLat = Number(latStr);
      if (!Number.isFinite(gLon) || !Number.isFinite(gLat)) return null;
      const wgs = gcj02ToWgs84(gLon, gLat);
      const rawAddr = Array.isArray(item.address) ? item.address.join('') : item.address ?? '';
      const category = item.type ? item.type.split(';')[0] : '地点';
      const candidate: SearchPoiCandidate = {
        id: item.id,
        name: item.name,
        category,
        address: rawAddr || `${item.cityname ?? ''}${item.adname ?? ''}`,
        cityName: item.cityname ?? '',
        lonWgs84: wgs.lon,
        latWgs84: wgs.lat,
        rawGcj02: { lon: gLon, lat: gLat },
      };
      return candidate;
    })
    .filter((x): x is SearchPoiCandidate => x !== null);
}

/** 测试高德 Key 是否可用 */
export async function testAmapKey(apiKey: string): Promise<string> {
  const results = await searchAmapPoi('星海音乐厅', apiKey, { city: '广州', pageSize: 1 });
  return results.length > 0 ? `连通成功：${results[0].name}` : '连通成功（无匹配结果）';
}

/** 逆地理编码：长按地图扎针时可选自动补全地名（失败时返回 null） */
export async function reverseGeocodeAmap(
  lonWgs84: number,
  latWgs84: number,
  apiKey: string
): Promise<{ address: string; suggestedName: string } | null> {
  if (!apiKey.trim()) return null;
  const gcj = wgs84ToGcj02(lonWgs84, latWgs84);
  const params = new URLSearchParams({
    key: apiKey.trim(),
    location: `${gcj.lon.toFixed(6)},${gcj.lat.toFixed(6)}`,
    extensions: 'all',
  });
  try {
    const res = await fetch(`${AMAP_BASE}/v3/geocode/regeo?${params.toString()}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: string;
      regeocode?: {
        formatted_address?: string;
        pois?: Array<{ name?: string }>;
      };
    };
    if (data.status !== '1' || !data.regeocode) return null;
    const addr = data.regeocode.formatted_address ?? '';
    const poiName = data.regeocode.pois?.[0]?.name ?? '';
    return { address: addr, suggestedName: poiName || addr.slice(-14) };
  } catch {
    return null;
  }
}

interface AmapRawStep {
  instruction?: string;
  road?: string | string[];
  distance?: string | number;
  duration?: string | number;
  polyline?: string;
  action?: string | string[];
}

function normalizeSteps(rawSteps: AmapRawStep[]): {
  coords: [number, number][];
  steps: RouteStep[];
} {
  const coords: [number, number][] = [];
  const steps: RouteStep[] = [];
  for (const s of rawSteps) {
    appendCoords(coords, parsePolyline(s.polyline));
    const roadStr = Array.isArray(s.road) ? s.road.join('/') : s.road ?? '';
    const actionStr = Array.isArray(s.action) ? s.action.join('/') : s.action;
    steps.push({
      instruction: s.instruction ?? '继续前行',
      road: roadStr,
      distanceM: Number(s.distance ?? 0) || 0,
      durationS: Number(s.duration ?? 0) || 0,
      action: actionStr || undefined,
    });
  }
  return { coords, steps };
}

async function planSegmentPair(
  from: { id: string; coord: CoordinateWgs84 },
  to: { id: string; coord: CoordinateWgs84 },
  mode: RouteMode,
  key: string
): Promise<RouteSegment> {
  const o = wgs84ToGcj02(from.coord.lon, from.coord.lat);
  const d = wgs84ToGcj02(to.coord.lon, to.coord.lat);
  const originStr = `${o.lon.toFixed(6)},${o.lat.toFixed(6)}`;
  const destStr = `${d.lon.toFixed(6)},${d.lat.toFixed(6)}`;

  let endpoint = '/v3/direction/driving';
  const params = new URLSearchParams({
    key,
    origin: originStr,
    destination: destStr,
  });

  if (mode === 'walking') {
    endpoint = '/v3/direction/walking';
  } else if (mode === 'bicycling') {
    endpoint = '/v4/direction/bicycling';
  } else {
    params.set('strategy', '0');
    params.set('extensions', 'base');
  }

  let res: Response;
  try {
    res = await fetch(`${AMAP_BASE}${endpoint}?${params.toString()}`);
  } catch {
    throw new Error('路径规划网络请求失败，请检查网络或使用已缓存路线');
  }
  if (!res.ok) {
    throw new Error(`高德路径规划请求失败 (HTTP ${res.status})`);
  }

  if (mode === 'bicycling') {
    const data = (await res.json()) as {
      errcode?: number;
      errmsg?: string;
      data?: {
        paths?: Array<{
          distance?: number;
          duration?: number;
          steps?: AmapRawStep[];
        }>;
      };
    };
    if (data.errcode !== 0) {
      throw new Error(`高德骑行规划失败：${data.errmsg || data.errcode}`);
    }
    const path = data.data?.paths?.[0];
    if (!path) throw new Error('未规划出可用骑行路线');
    const { coords, steps } = normalizeSteps(path.steps ?? []);
    return {
      fromPoiId: from.id,
      toPoiId: to.id,
      distanceM: Number(path.distance ?? 0),
      durationS: Number(path.duration ?? 0),
      polylineWgs84: coords,
      steps,
    };
  }

  const data = (await res.json()) as {
    status?: string;
    info?: string;
    infocode?: string;
    route?: {
      paths?: Array<{
        distance?: string;
        duration?: string;
        steps?: AmapRawStep[];
      }>;
    };
  };
  if (data.status !== '1') {
    throw new Error(parseAmapError(data));
  }
  const path = data.route?.paths?.[0];
  if (!path) throw new Error('未规划出可用路线');
  const { coords, steps } = normalizeSteps(path.steps ?? []);
  return {
    fromPoiId: from.id,
    toPoiId: to.id,
    distanceM: Number(path.distance ?? 0),
    durationS: Number(path.duration ?? 0),
    polylineWgs84: coords,
    steps,
  };
}

/**
 * 规划多点串行路网路线并统一转回 WGS-84（逐段规划确保每站里程/耗时/转向指引精确对应）
 */
export async function planAmapRoute(
  tripId: string,
  orderedPois: SavedPoi[],
  mode: RouteMode,
  apiKey: string,
  startOrigin?: CoordinateWgs84
): Promise<CachedRoute> {
  const key = ensureKey(apiKey);
  if (orderedPois.length === 0 || (orderedPois.length < 2 && !startOrigin)) {
    throw new Error('至少需要 2 个目标点（或开启定位后选 1 个目标点）才能规划路线');
  }

  const nodes: Array<{ id: string; coord: CoordinateWgs84 }> = [];
  if (startOrigin) {
    nodes.push({ id: '__gps_origin__', coord: startOrigin });
  }
  for (const p of orderedPois) {
    nodes.push({ id: p.id, coord: { lon: p.lonWgs84, lat: p.latWgs84 } });
  }

  const segments: RouteSegment[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const seg = await planSegmentPair(nodes[i], nodes[i + 1], mode, key);
    segments.push(seg);
  }

  const totalDistanceM = segments.reduce((s, seg) => s + seg.distanceM, 0);
  const totalDurationS = segments.reduce((s, seg) => s + seg.durationS, 0);

  return {
    id: `route_${tripId}_${mode}`,
    tripId,
    mode,
    waypointPoiIds: orderedPois.map((p) => p.id),
    totalDistanceM,
    totalDurationS,
    segments,
    updatedAt: Date.now(),
  };
}
