import { gcj02ToWgs84, wgs84ToGcj02 } from '../geo/crs';
import { haversineDistanceM } from '../geo/distance';
import type {
  CachedRoute,
  CoordinateWgs84,
  InputTipCandidate,
  RouteMode,
  RouteOptionSummary,
  RouteSegment,
  RouteStep,
  SavedPoi,
  SearchPoiCandidate,
} from '../types/models';

const AMAP_BASE = 'https://restapi.amap.com';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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
  if (code === '10003' || code === '10004' || code === '10021') {
    return '高德 API 调用配额或 QPS 超限，请稍后再试';
  }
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

function appendCoords(target: [number, number][], next: [number, number][]): void {
  for (const pt of next) {
    const last = target[target.length - 1];
    if (last && Math.abs(last[0] - pt[0]) < 1e-7 && Math.abs(last[1] - pt[1]) < 1e-7) {
      continue;
    }
    target.push(pt);
  }
}

interface RawAmapPoiItem {
  id: string;
  name: string;
  type?: string;
  address?: string | string[];
  cityname?: string;
  adname?: string;
  location?: string;
  tel?: string | string[];
  biz_ext?: {
    rating?: string | string[];
    open_time?: string | string[];
  };
  photos?: Array<{ url?: string }>;
}

function mapRawPoiItem(item: RawAmapPoiItem): SearchPoiCandidate | null {
  if (!item.location || !item.location.includes(',')) return null;
  const [lonStr, latStr] = item.location.split(',');
  const gLon = Number(lonStr);
  const gLat = Number(latStr);
  if (!Number.isFinite(gLon) || !Number.isFinite(gLat)) return null;
  const wgs = gcj02ToWgs84(gLon, gLat);
  const rawAddr = Array.isArray(item.address) ? item.address.join('') : item.address ?? '';
  const category = item.type ? item.type.split(';')[0] : '地点';
  const telStr = Array.isArray(item.tel) ? item.tel.join(' / ') : item.tel;
  const ratingRaw = item.biz_ext?.rating;
  const ratingStr = Array.isArray(ratingRaw) ? ratingRaw[0] : ratingRaw;
  const openRaw = item.biz_ext?.open_time;
  const openStr = Array.isArray(openRaw) ? openRaw[0] : openRaw;
  const remotePhotos = (item.photos ?? [])
    .map((p) => p.url)
    .filter((u): u is string => Boolean(u && u.startsWith('http')))
    .slice(0, 4);

  return {
    id: item.id,
    name: item.name,
    category,
    address: rawAddr || `${item.cityname ?? ''}${item.adname ?? ''}`,
    cityName: item.cityname ?? '',
    lonWgs84: wgs.lon,
    latWgs84: wgs.lat,
    rawGcj02: { lon: gLon, lat: gLat },
    tel: telStr && telStr.length > 0 ? telStr : undefined,
    rating: ratingStr && ratingStr !== '0' ? String(ratingStr) : undefined,
    businessHours: openStr ? String(openStr) : undefined,
    remotePhotos: remotePhotos.length > 0 ? remotePhotos : undefined,
  };
}

/**
 * 调用高德 Web 服务 POI 关键字搜索（extensions=all，自动转 WGS-84 并保留 rawGcj02）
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
    extensions: 'all',
  });
  if (options?.city?.trim()) {
    params.set('city', options.city.trim());
  }

  let res: Response;
  try {
    res = await fetch(`${AMAP_BASE}/v3/place/text?${params.toString()}`);
  } catch {
    throw new Error('网络连接失败，请检查网络或切换仅离线模式');
  }
  if (!res.ok) {
    throw new Error(`高德 POI 请求失败 (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    status?: string;
    info?: string;
    infocode?: string;
    pois?: RawAmapPoiItem[];
  };
  if (data.status !== '1') {
    throw new Error(parseAmapError(data));
  }

  return (data.pois ?? []).map(mapRawPoiItem).filter((x): x is SearchPoiCandidate => x !== null);
}

/** 周边分类搜索（如美食/停车/卫生间/地铁站） */
export async function searchAmapAround(
  centerWgs84: CoordinateWgs84,
  keyword: string,
  apiKey: string,
  radiusM = 2000
): Promise<SearchPoiCandidate[]> {
  const key = ensureKey(apiKey);
  const gcj = wgs84ToGcj02(centerWgs84.lon, centerWgs84.lat);
  const params = new URLSearchParams({
    key,
    location: `${gcj.lon.toFixed(6)},${gcj.lat.toFixed(6)}`,
    keywords: keyword,
    radius: String(radiusM),
    offset: '15',
    page: '1',
    extensions: 'all',
  });

  let res: Response;
  try {
    res = await fetch(`${AMAP_BASE}/v3/place/around?${params.toString()}`);
  } catch {
    throw new Error('周边搜索网络失败，请检查网络');
  }
  if (!res.ok) throw new Error(`周边搜索失败 (HTTP ${res.status})`);
  const data = (await res.json()) as {
    status?: string;
    info?: string;
    infocode?: string;
    pois?: RawAmapPoiItem[];
  };
  if (data.status !== '1') throw new Error(parseAmapError(data));
  return (data.pois ?? []).map(mapRawPoiItem).filter((x): x is SearchPoiCandidate => x !== null);
}

/** 高德输入联想（边输边出，带当前视野中心加权） */
export async function fetchAmapInputTips(
  keywords: string,
  apiKey: string,
  centerWgs84?: CoordinateWgs84,
  city?: string
): Promise<InputTipCandidate[]> {
  const key = apiKey.trim();
  const q = keywords.trim();
  if (!key || !q) return [];
  const params = new URLSearchParams({
    key,
    keywords: q,
    datatype: 'poi',
  });
  if (centerWgs84) {
    const gcj = wgs84ToGcj02(centerWgs84.lon, centerWgs84.lat);
    params.set('location', `${gcj.lon.toFixed(6)},${gcj.lat.toFixed(6)}`);
  }
  if (city?.trim()) {
    params.set('city', city.trim());
  }

  try {
    const res = await fetch(`${AMAP_BASE}/v3/assistant/inputtips?${params.toString()}`);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      status?: string;
      tips?: Array<{
        id?: string | string[];
        name?: string;
        district?: string;
        address?: string | string[];
        location?: string | string[];
      }>;
    };
    if (data.status !== '1' || !Array.isArray(data.tips)) return [];
    return data.tips
      .filter((t) => Boolean(t.name))
      .slice(0, 8)
      .map((t, idx) => {
        const locStr = Array.isArray(t.location) ? '' : t.location ?? '';
        let location: CoordinateWgs84 | undefined;
        let rawGcj02: { lon: number; lat: number } | undefined;
        if (locStr && locStr.includes(',')) {
          const [lo, la] = locStr.split(',').map(Number);
          if (Number.isFinite(lo) && Number.isFinite(la)) {
            rawGcj02 = { lon: lo, lat: la };
            location = gcj02ToWgs84(lo, la);
          }
        }
        const addr = Array.isArray(t.address) ? t.address.join('') : t.address ?? '';
        const idStr = Array.isArray(t.id) ? `tip_${idx}` : t.id || `tip_${idx}`;
        return {
          id: idStr,
          name: t.name!,
          district: t.district ?? '',
          address: addr,
          location,
          rawGcj02,
        };
      });
  } catch {
    return [];
  }
}

/** 测试高德 Key 是否可用 */
export async function testAmapKey(apiKey: string): Promise<string> {
  const results = await searchAmapPoi('星海音乐厅', apiKey, { city: '广州', pageSize: 1 });
  return results.length > 0 ? `连通成功：${results[0].name}` : '连通成功（无匹配结果）';
}

/** 逆地理编码（获取地址、推荐名称及所在城市 adcode/city） */
export async function reverseGeocodeAmap(
  lonWgs84: number,
  latWgs84: number,
  apiKey: string
): Promise<{ address: string; suggestedName: string; city: string } | null> {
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
        addressComponent?: { city?: string | string[]; province?: string };
        pois?: Array<{ name?: string }>;
      };
    };
    if (data.status !== '1' || !data.regeocode) return null;
    const addr = data.regeocode.formatted_address ?? '';
    const poiName = data.regeocode.pois?.[0]?.name ?? '';
    const rawCity = data.regeocode.addressComponent?.city;
    const city =
      typeof rawCity === 'string' && rawCity
        ? rawCity
        : data.regeocode.addressComponent?.province ?? '';
    return { address: addr, suggestedName: poiName || addr.slice(-14), city };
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
    const segCoords = parsePolyline(s.polyline);
    appendCoords(coords, segCoords);
    const roadStr = Array.isArray(s.road) ? s.road.join('/') : s.road ?? '';
    const actionStr = Array.isArray(s.action) ? s.action.join('/') : s.action;
    steps.push({
      instruction: s.instruction ?? '继续前行',
      road: roadStr,
      distanceM: Number(s.distance ?? 0) || 0,
      durationS: Number(s.duration ?? 0) || 0,
      action: actionStr || undefined,
      endCoordWgs84: segCoords[segCoords.length - 1],
    });
  }
  return { coords, steps };
}

async function planSegmentPair(
  from: { id: string; coord: CoordinateWgs84 },
  to: { id: string; coord: CoordinateWgs84 },
  mode: Exclude<RouteMode, 'transit'>,
  key: string,
  strategy = 0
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
    params.set('strategy', String(strategy));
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

/** 从路线步骤中按累计里程提取 2–3 条最具辨识度的主要道路名 */
export function summarizeOptionViaRoads(steps: RouteStep[], maxCount = 3): string {
  const byRoad = new Map<string, number>();
  for (const st of steps) {
    const raw = (st.road ?? '').trim();
    if (!raw || raw === '无名道路' || raw === '内部道路' || raw === '人行道') continue;
    const primary = raw.split('/')[0].trim();
    if (!primary || primary === '无名道路') continue;
    byRoad.set(primary, (byRoad.get(primary) ?? 0) + (st.distanceM || 0));
  }
  const top = Array.from(byRoad.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxCount)
    .map(([name]) => name);
  return top.length > 0 ? `经 ${top.join('、')}` : '';
}

/** 公交地铁综合路径规划（返回最多 3 套换乘方案对比） */
async function planTransitOptions(
  origin: CoordinateWgs84,
  dest: CoordinateWgs84,
  key: string,
  city = '全国'
): Promise<RouteOptionSummary[]> {
  let cityParam = city;
  let cityDestParam = city;
  const straightDistM = haversineDistanceM(origin, dest);
  if (!cityParam || cityParam === '全国') {
    if (straightDistM >= 15000) {
      // 跨城规划同时逆地理获取起点 city 与终点 cityd
      const [oGeo, dGeo] = await Promise.all([
        reverseGeocodeAmap(origin.lon, origin.lat, key),
        reverseGeocodeAmap(dest.lon, dest.lat, key),
      ]);
      cityParam = oGeo?.city || '广州';
      cityDestParam = dGeo?.city || cityParam;
    } else {
      const geo = await reverseGeocodeAmap(origin.lon, origin.lat, key);
      cityParam = geo?.city || '广州';
      cityDestParam = cityParam;
    }
  }
  const o = wgs84ToGcj02(origin.lon, origin.lat);
  const d = wgs84ToGcj02(dest.lon, dest.lat);
  const params = new URLSearchParams({
    key,
    origin: `${o.lon.toFixed(6)},${o.lat.toFixed(6)}`,
    destination: `${d.lon.toFixed(6)},${d.lat.toFixed(6)}`,
    city: cityParam,
    cityd: cityDestParam,
    strategy: '0',
  });

  const res = await fetch(`${AMAP_BASE}/v3/direction/transit/integrated?${params.toString()}`);
  if (!res.ok) throw new Error(`公交地铁规划失败 (HTTP ${res.status})`);
  const data = (await res.json()) as {
    status?: string;
    info?: string;
    infocode?: string;
    route?: {
      transits?: Array<{
        cost?: string | string[];
        duration?: string;
        distance?: string;
        walking_distance?: string;
        segments?: Array<{
          walking?: { distance?: string; duration?: string; steps?: AmapRawStep[] };
          bus?: {
            buslines?: Array<{
              name?: string;
              distance?: string;
              duration?: string;
              via_num?: string | number;
              departure_stop?: { name?: string };
              arrival_stop?: { name?: string };
              polyline?: string;
            }>;
          };
          entrance?: { name?: string };
          exit?: { name?: string };
        }>;
      }>;
    };
  };
  if (data.status !== '1') throw new Error(parseAmapError(data));
  const transits = data.route?.transits ?? [];
  if (transits.length === 0) throw new Error('未找到可用公交/地铁换乘方案');

  return transits.slice(0, 3).map((tr, idx) => {
    const coords: [number, number][] = [];
    const steps: RouteStep[] = [];
    const lineNames: string[] = [];

    const hasAnyBus = (tr.segments ?? []).some((s) => Boolean(s.bus?.buslines?.[0]));

    for (const seg of tr.segments ?? []) {
      if (seg.walking?.steps?.length) {
        const w = normalizeSteps(seg.walking.steps);
        appendCoords(coords, w.coords);
        // 公交导航仅保留大步：仅当长距离步行 (>400m) 或纯步行方案时合并为单条摘要
        const segWalkDist = Number(seg.walking.distance ?? 0) || w.steps.reduce((s, st) => s + st.distanceM, 0);
        const segWalkDur = Number(seg.walking.duration ?? 0) || w.steps.reduce((s, st) => s + st.durationS, 0);
        if (!hasAnyBus || segWalkDist > 400) {
          steps.push({
            instruction: `步行约 ${Math.round(segWalkDist)} 米`,
            road: '',
            distanceM: segWalkDist,
            durationS: segWalkDur,
            endCoordWgs84: w.coords[w.coords.length - 1],
          });
        }
      }
      const line = seg.bus?.buslines?.[0];
      if (line) {
        const shortName = (line.name ?? '公交').split('(')[0];
        lineNames.push(shortName);
        const lCoords = parsePolyline(line.polyline);
        appendCoords(coords, lCoords);
        const viaNum = Number(line.via_num ?? 0);
        const stopCountNote = Number.isFinite(viaNum) && viaNum > 0 ? `（共 ${viaNum + 1} 站）` : '';
        const gateNote = [
          seg.entrance?.name ? `${seg.entrance.name}进站` : '',
          seg.exit?.name ? `${seg.exit.name}出站` : '',
        ]
          .filter(Boolean)
          .join('，');
        steps.push({
          instruction: `乘坐 ${shortName}：${line.departure_stop?.name ?? '起点站'} → ${
            line.arrival_stop?.name ?? '下车站'
          }${stopCountNote}${gateNote ? ` · ${gateNote}` : ''}`,
          road: shortName,
          distanceM: Number(line.distance ?? 0) || 0,
          durationS: Number(line.duration ?? 0) || 0,
          endCoordWgs84: lCoords[lCoords.length - 1],
        });
      }
    }

    const summary = lineNames.length > 0 ? lineNames.join(' → ') : '纯步行';
    const costRaw = Array.isArray(tr.cost) ? tr.cost[0] : tr.cost;
    const costYuan = costRaw && Number.isFinite(Number(costRaw)) ? Number(costRaw) : undefined;
    const distM = Number(tr.distance ?? 0) || 0;
    const durS = Number(tr.duration ?? 0) || 0;
    const walkM = Number(tr.walking_distance ?? 0) || 0;

    return {
      id: `transit_opt_${idx}`,
      label: idx === 0 ? `推荐 · ${summary}` : `方案 ${idx + 1} · ${summary}`,
      viaSummary: summary,
      distanceM: distM,
      durationS: durS,
      costYuan,
      walkingDistanceM: walkM,
      transitSummary: summary,
      segments: [
        {
          fromPoiId: '__origin__',
          toPoiId: '__dest__',
          distanceM: distM,
          durationS: durS,
          polylineWgs84: coords,
          steps,
          transitSummary: summary,
        },
      ],
    };
  });
}

function getPolylineMidpoint(coords: [number, number][]): CoordinateWgs84 | null {
  if (coords.length === 0) return null;
  const mid = coords[Math.floor(coords.length / 2)];
  return { lon: mid[0], lat: mid[1] };
}

/** 去除距离、耗时与中点均几乎相同的重复驾车方案，保留最多 3 条真实不同路线 */
export function dedupeDrivingOptions(options: RouteOptionSummary[]): RouteOptionSummary[] {
  const unique: RouteOptionSummary[] = [];
  for (const opt of options) {
    const mid = getPolylineMidpoint(opt.segments[0]?.polylineWgs84 ?? []);
    const isDup = unique.some((u) => {
      if (Math.abs(u.distanceM - opt.distanceM) > 120) return false;
      if (Math.abs(u.durationS - opt.durationS) > 45) return false;
      const uMid = getPolylineMidpoint(u.segments[0]?.polylineWgs84 ?? []);
      if (mid && uMid && haversineDistanceM(mid, uMid) > 120) return false;
      return true;
    });
    if (!isDup) {
      unique.push(opt);
    }
    if (unique.length >= 3) break;
  }

  if (unique.length === 0) return [];
  const minDist = Math.min(...unique.map((o) => o.distanceM));
  const minDur = Math.min(...unique.map((o) => o.durationS));

  return unique.map((opt, idx) => {
    let label = opt.label;
    if (idx === 0) {
      label = '推荐路线';
    } else if (opt.distanceM <= minDist + 80 && opt.distanceM < unique[0].distanceM - 80) {
      label = `方案${idx + 1} · 路程更短`;
    } else if (opt.durationS <= minDur + 30 && opt.durationS < unique[0].durationS - 30) {
      label = `方案${idx + 1} · 用时更短`;
    } else if (!label || label.startsWith('方案')) {
      label = `方案${idx + 1} · 备选`;
    }
    return { ...opt, label };
  });
}

async function fetchDrivingPathsByStrategy(
  origin: CoordinateWgs84,
  dest: CoordinateWgs84,
  key: string,
  strategy: number,
  waypoints?: CoordinateWgs84[]
): Promise<Array<{ distanceM: number; durationS: number; coords: [number, number][]; steps: RouteStep[] }>> {
  const o = wgs84ToGcj02(origin.lon, origin.lat);
  const d = wgs84ToGcj02(dest.lon, dest.lat);
  const params = new URLSearchParams({
    key,
    origin: `${o.lon.toFixed(6)},${o.lat.toFixed(6)}`,
    destination: `${d.lon.toFixed(6)},${d.lat.toFixed(6)}`,
    strategy: String(strategy),
    extensions: 'base',
  });
  if (waypoints && waypoints.length > 0) {
    params.set(
      'waypoints',
      waypoints
        .map((wp) => {
          const g = wgs84ToGcj02(wp.lon, wp.lat);
          return `${g.lon.toFixed(6)},${g.lat.toFixed(6)}`;
        })
        .join(';')
    );
  }

  const res = await fetch(`${AMAP_BASE}/v3/direction/driving?${params.toString()}`);
  if (!res.ok) throw new Error(`高德驾车规划请求失败 (HTTP ${res.status})`);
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
  return (data.route?.paths ?? []).slice(0, 3).map((p) => {
    const { coords, steps } = normalizeSteps(p.steps ?? []);
    return {
      distanceM: Number(p.distance ?? 0),
      durationS: Number(p.duration ?? 0),
      coords,
      steps,
    };
  });
}

/** 统一驾车多方案请求：先查 strategy=10，若少于 2 条则并发补查最短与躲避拥堵并去重 */
async function requestDrivingAlternatives(
  origin: { id: string; coord: CoordinateWgs84 },
  dest: { id: string; coord: CoordinateWgs84 },
  key: string,
  waypoints?: CoordinateWgs84[],
  idPrefix = 'drive'
): Promise<RouteOptionSummary[]> {
  const mainPaths = await fetchDrivingPathsByStrategy(origin.coord, dest.coord, key, 10, waypoints);
  const candidates: RouteOptionSummary[] = mainPaths.map((p, idx) => ({
    id: `${idPrefix}_10_${idx}`,
    label: idx === 0 ? '推荐路线' : `方案${idx + 1} · 备选`,
    viaSummary: summarizeOptionViaRoads(p.steps),
    distanceM: p.distanceM,
    durationS: p.durationS,
    segments: [
      {
        fromPoiId: origin.id,
        toPoiId: dest.id,
        distanceM: p.distanceM,
        durationS: p.durationS,
        polylineWgs84: p.coords,
        steps: p.steps,
      },
    ],
  }));

  if (candidates.length < 2) {
    const extras = await Promise.allSettled([
      fetchDrivingPathsByStrategy(origin.coord, dest.coord, key, 2, waypoints),
      fetchDrivingPathsByStrategy(origin.coord, dest.coord, key, 4, waypoints),
    ]);
    const strategyNames = ['距离最短', '躲避拥堵'];
    extras.forEach((result, i) => {
      if (result.status !== 'fulfilled' || !result.value[0]) return;
      const p = result.value[0];
      candidates.push({
        id: `${idPrefix}_s${i === 0 ? 2 : 4}`,
        label: `备选 · ${strategyNames[i]}`,
        viaSummary: summarizeOptionViaRoads(p.steps),
        distanceM: p.distanceM,
        durationS: p.durationS,
        segments: [
          {
            fromPoiId: origin.id,
            toPoiId: dest.id,
            distanceM: p.distanceM,
            durationS: p.durationS,
            polylineWgs84: p.coords,
            steps: p.steps,
          },
        ],
      });
    });
  }

  const deduped = dedupeDrivingOptions(candidates);
  if (deduped.length === 0) throw new Error('未规划出可用驾车路线');
  return deduped;
}

/** 步行/骑行多路径解析（高德若返回多条 paths 则全部保留供切换） */
async function requestActiveModeOptions(
  from: { id: string; coord: CoordinateWgs84 },
  to: { id: string; coord: CoordinateWgs84 },
  mode: 'walking' | 'bicycling',
  key: string
): Promise<RouteOptionSummary[]> {
  const o = wgs84ToGcj02(from.coord.lon, from.coord.lat);
  const d = wgs84ToGcj02(to.coord.lon, to.coord.lat);
  const endpoint = mode === 'walking' ? '/v3/direction/walking' : '/v4/direction/bicycling';
  const params = new URLSearchParams({
    key,
    origin: `${o.lon.toFixed(6)},${o.lat.toFixed(6)}`,
    destination: `${d.lon.toFixed(6)},${d.lat.toFixed(6)}`,
  });

  const res = await fetch(`${AMAP_BASE}${endpoint}?${params.toString()}`);
  if (!res.ok) throw new Error(`高德路径规划请求失败 (HTTP ${res.status})`);

  if (mode === 'bicycling') {
    const data = (await res.json()) as {
      errcode?: number;
      errmsg?: string;
      data?: { paths?: Array<{ distance?: number; duration?: number; steps?: AmapRawStep[] }> };
    };
    if (data.errcode !== 0) {
      throw new Error(`高德骑行规划失败：${data.errmsg || data.errcode}`);
    }
    const paths = (data.data?.paths ?? []).slice(0, 3);
    if (paths.length === 0) throw new Error('未规划出可用骑行路线');
    return paths.map((path, idx) => {
      const { coords, steps } = normalizeSteps(path.steps ?? []);
      const distM = Number(path.distance ?? 0);
      const durS = Number(path.duration ?? 0);
      return {
        id: `bicycling_${idx}`,
        label: idx === 0 ? '推荐骑行' : `备选骑行 ${idx + 1}`,
        viaSummary: summarizeOptionViaRoads(steps),
        distanceM: distM,
        durationS: durS,
        segments: [
          {
            fromPoiId: from.id,
            toPoiId: to.id,
            distanceM: distM,
            durationS: durS,
            polylineWgs84: coords,
            steps,
          },
        ],
      };
    });
  }

  const data = (await res.json()) as {
    status?: string;
    info?: string;
    infocode?: string;
    route?: { paths?: Array<{ distance?: string; duration?: string; steps?: AmapRawStep[] }> };
  };
  if (data.status !== '1') throw new Error(parseAmapError(data));
  const paths = (data.route?.paths ?? []).slice(0, 3);
  if (paths.length === 0) throw new Error('未规划出可用步行路线');
  return paths.map((path, idx) => {
    const { coords, steps } = normalizeSteps(path.steps ?? []);
    const distM = Number(path.distance ?? 0);
    const durS = Number(path.duration ?? 0);
    return {
      id: `walking_${idx}`,
      label: idx === 0 ? '推荐步行' : `备选步行 ${idx + 1}`,
      viaSummary: summarizeOptionViaRoads(steps),
      distanceM: distM,
      durationS: durS,
      segments: [
        {
          fromPoiId: from.id,
          toPoiId: to.id,
          distanceM: distM,
          durationS: durS,
          polylineWgs84: coords,
          steps,
        },
      ],
    };
  });
}

/** 单点“到这去”多方案路径规划 */
export async function planAmapSingleRoute(
  originWgs84: CoordinateWgs84,
  destWgs84: CoordinateWgs84,
  destPoiId: string,
  mode: RouteMode,
  apiKey: string,
  city?: string
): Promise<RouteOptionSummary[]> {
  const key = ensureKey(apiKey);
  if (mode === 'transit') {
    return planTransitOptions(originWgs84, destWgs84, key, city);
  }

  const from = { id: '__gps_origin__', coord: originWgs84 };
  const to = { id: destPoiId, coord: destWgs84 };

  if (mode === 'driving') {
    return requestDrivingAlternatives(from, to, key, undefined, 'drive');
  }

  return requestActiveModeOptions(from, to, mode, key);
}

/**
 * 规划多点串行行程路线并统一转回 WGS-84
 * - 驾车 2–18 站统一走 requestDrivingAlternatives 输出多条真实可选路线
 * - 步行 / 骑行 2 站解析全部返回路径；多站逐段请求并节流 250ms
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
    throw new Error('至少需要 2 个目标点（或提供起点后选 1 个目标点）才能规划路线');
  }

  const nodes: Array<{ id: string; coord: CoordinateWgs84 }> = [];
  if (startOrigin) {
    nodes.push({ id: '__gps_origin__', coord: startOrigin });
  }
  for (const p of orderedPois) {
    nodes.push({ id: p.id, coord: { lon: p.lonWgs84, lat: p.latWgs84 } });
  }

  if (mode === 'transit') {
    const opts = await planTransitOptions(
      nodes[0].coord,
      nodes[nodes.length - 1].coord,
      key
    );
    const first = opts[0];
    return {
      id: `route_${tripId}_transit`,
      tripId,
      mode: 'transit',
      waypointPoiIds: orderedPois.map((p) => p.id),
      totalDistanceM: first.distanceM,
      totalDurationS: first.durationS,
      segments: first.segments,
      transitSummary: first.transitSummary,
      selectedOptionId: first.id,
      alternatives: opts,
      updatedAt: Date.now(),
    };
  }

  // 驾车 2–18 个节点统一走多策略去重规划，确保多方案稳定呈现
  if (mode === 'driving' && nodes.length >= 2 && nodes.length <= 18) {
    const waypoints = nodes.length >= 3 ? nodes.slice(1, -1).map((n) => n.coord) : undefined;
    const alternatives = await requestDrivingAlternatives(
      nodes[0],
      nodes[nodes.length - 1],
      key,
      waypoints,
      'drive_multi'
    );
    const first = alternatives[0];
    return {
      id: `route_${tripId}_driving`,
      tripId,
      mode: 'driving',
      waypointPoiIds: orderedPois.map((p) => p.id),
      totalDistanceM: first.distanceM,
      totalDurationS: first.durationS,
      segments: first.segments,
      selectedOptionId: first.id,
      alternatives,
      updatedAt: Date.now(),
    };
  }

  if ((mode === 'walking' || mode === 'bicycling') && nodes.length === 2) {
    const alternatives = await requestActiveModeOptions(nodes[0], nodes[1], mode, key);
    const first = alternatives[0];
    return {
      id: `route_${tripId}_${mode}`,
      tripId,
      mode,
      waypointPoiIds: orderedPois.map((p) => p.id),
      totalDistanceM: first.distanceM,
      totalDurationS: first.durationS,
      segments: first.segments,
      selectedOptionId: first.id,
      alternatives,
      updatedAt: Date.now(),
    };
  }

  const segments: RouteSegment[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    if (i > 0) await sleep(250);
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
