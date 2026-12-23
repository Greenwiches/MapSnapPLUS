import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { gcj02ToWgs84, wgs84ToGcj02 } from '../geo/crs';
import { haversineDistanceM } from '../geo/distance';
import { extractPoiSubjectName, simplifyGateLabel } from '../geo/poiMatch';
import { db } from '../storage/db';
import type {
  AppSettings,
  CoordinateWgs84,
  PoiAoiGeometry,
  PoiEnrichmentData,
  PoiRelatedGate,
} from '../types/models';

const AMAP_BASE = 'https://restapi.amap.com';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const GATE_KEYWORD_RE = /(门|入口|出口|通道|校门|岗亭|正门|大门|出入口)/;

interface AmapDetailChild {
  id?: string;
  name?: string;
  sname?: string;
  address?: string | string[];
  location?: string | string[];
  subtype?: string;
}

interface AmapDetailPoi {
  id?: string;
  name?: string;
  parent?: string | string[];
  children?: AmapDetailChild[];
  address?: string | string[];
  location?: string;
  /** 某些高德企业账号/接口可能带多边形字符串 */
  shape?: string;
}

async function fetchJsonSmart<T>(
  url: string,
  headers?: Record<string, string>,
  timeoutMs = 8000
): Promise<T | null> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url,
        headers,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      });
      if (res.status < 200 || res.status >= 300) return null;
      return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
    }

    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

async function fetchAmapDetail(id: string, apiKey: string): Promise<AmapDetailPoi | null> {
  if (!id || !apiKey.trim()) return null;
  const params = new URLSearchParams({
    key: apiKey.trim(),
    id,
    extensions: 'all',
  });
  const data = await fetchJsonSmart<{ status?: string; pois?: AmapDetailPoi[] }>(
    `${AMAP_BASE}/v3/place/detail?${params.toString()}`
  );
  if (data?.status !== '1' || !data.pois?.[0]) return null;
  return data.pois[0];
}

function parseAmapLocationToWgs(loc: string | string[] | undefined): CoordinateWgs84 | null {
  if (!loc || Array.isArray(loc) || !loc.includes(',')) return null;
  const [lonStr, latStr] = loc.split(',');
  const gLon = Number(lonStr);
  const gLat = Number(latStr);
  if (!Number.isFinite(gLon) || !Number.isFinite(gLat)) return null;
  return gcj02ToWgs84(gLon, gLat);
}

function parseAmapShapeToAoi(shape: string | undefined, name: string): PoiAoiGeometry | undefined {
  if (!shape || !shape.includes(';')) return undefined;
  const ring: [number, number][] = [];
  for (const pair of shape.split(';')) {
    const [loStr, laStr] = pair.split(',');
    const lo = Number(loStr);
    const la = Number(laStr);
    if (!Number.isFinite(lo) || !Number.isFinite(la)) continue;
    const wgs = gcj02ToWgs84(lo, la);
    ring.push([wgs.lon, wgs.lat]);
  }
  if (ring.length < 3) return undefined;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return {
    name,
    polygonsWgs84: [[ring]],
    source: 'amap',
  };
}

function dedupeAndSortGates(
  rawGates: Array<{ id: string; name: string; lonWgs84: number; latWgs84: number; address?: string }>,
  center: CoordinateWgs84,
  subjectName: string
): PoiRelatedGate[] {
  const unique: PoiRelatedGate[] = [];
  for (const g of rawGates) {
    // 排除自身点
    if (haversineDistanceM(center, { lon: g.lonWgs84, lat: g.latWgs84 }) < 12) continue;
    const dup = unique.some(
      (u) => haversineDistanceM({ lon: u.lonWgs84, lat: u.latWgs84 }, { lon: g.lonWgs84, lat: g.latWgs84 }) < 25
    );
    if (dup) continue;
    unique.push({
      id: g.id,
      name: g.name,
      shortLabel: simplifyGateLabel(g.name, subjectName),
      lonWgs84: g.lonWgs84,
      latWgs84: g.latWgs84,
      address: g.address,
    });
  }
  unique.sort(
    (a, b) =>
      haversineDistanceM(center, { lon: a.lonWgs84, lat: a.latWgs84 }) -
      haversineDistanceM(center, { lon: b.lonWgs84, lat: b.latWgs84 })
  );
  return unique.slice(0, 12);
}

interface NominatimItem {
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  geojson?: {
    type?: string;
    coordinates?: unknown;
  };
}

function computePolygonsCenter(polygons: [number, number][][][]): CoordinateWgs84 | null {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let count = 0;
  for (const poly of polygons) {
    const outer = poly[0];
    if (!outer) continue;
    for (const [lon, lat] of outer) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      count++;
    }
  }
  if (count === 0) return null;
  return { lon: (minLon + maxLon) / 2, lat: (minLat + maxLat) / 2 };
}

function normalizeGeoJsonToMultiPolygon(
  geojson: NominatimItem['geojson']
): [number, number][][][] | null {
  if (!geojson?.coordinates) return null;
  if (geojson.type === 'Polygon') {
    return [geojson.coordinates as [number, number][][]];
  }
  if (geojson.type === 'MultiPolygon') {
    return geojson.coordinates as [number, number][][][];
  }
  return null;
}

function pointInRing(pt: CoordinateWgs84, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > pt.lat !== yj > pt.lat &&
      pt.lon < ((xj - xi) * (pt.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygons(pt: CoordinateWgs84, polygons: [number, number][][][]): boolean {
  return polygons.some((poly) => poly[0] && pointInRing(pt, poly[0]));
}

async function fetchAoiFromNominatim(
  subjectName: string,
  targetCoord: CoordinateWgs84
): Promise<PoiAoiGeometry | undefined> {
  if (!subjectName || subjectName.length < 2) return undefined;
  const params = new URLSearchParams({
    q: subjectName,
    format: 'jsonv2',
    polygon_geojson: '1',
    limit: '6',
    countrycodes: 'cn',
  });
  const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
  const items = await fetchJsonSmart<NominatimItem[]>(
    url,
    Capacitor.isNativePlatform()
      ? { 'User-Agent': 'MapSnapPLUS/3.0 (GIS Research App)' }
      : undefined,
    8000
  );
  if (!Array.isArray(items) || items.length === 0) return undefined;

  let best: { aoi: PoiAoiGeometry; score: number } | null = null;
  for (const item of items) {
    const polys = normalizeGeoJsonToMultiPolygon(item.geojson);
    if (!polys || polys.length === 0) continue;
    const center = computePolygonsCenter(polys);
    if (!center) continue;
    const dist = haversineDistanceM(targetCoord, center);
    const contains = pointInPolygons(targetCoord, polys);
    // 若点在多边形内或中心距 ≤ 3500m 视为有效候选（精准匹配如广州大学大学城校区）
    if (!contains && dist > 3500) continue;
    const score = contains ? dist - 10000 : dist;
    if (!best || score < best.score) {
      best = {
        aoi: {
          name: item.name || item.display_name?.split(',')[0] || subjectName,
          polygonsWgs84: polys,
          source: 'osm_nominatim',
        },
        score,
      };
    }
  }
  return best?.aoi;
}

async function fetchAoiFromOverpass(
  subjectName: string,
  targetCoord: CoordinateWgs84
): Promise<PoiAoiGeometry | undefined> {
  if (!subjectName || subjectName.length < 2) return undefined;
  const escaped = subjectName.replace(/["\\]/g, '');
  const query = `[out:json][timeout:6];(way["name"~"${escaped}"](around:900,${targetCoord.lat.toFixed(
    5
  )},${targetCoord.lon.toFixed(5)});relation["name"~"${escaped}"](around:900,${targetCoord.lat.toFixed(
    5
  )},${targetCoord.lon.toFixed(5)}););out geom;`;
  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
  const data = await fetchJsonSmart<{
    elements?: Array<{
      type?: string;
      tags?: { name?: string };
      geometry?: Array<{ lat: number; lon: number }>;
    }>;
  }>(url, undefined, 7000);
  if (!data?.elements?.length) return undefined;

  for (const el of data.elements) {
    if (el.type === 'way' && el.geometry && el.geometry.length >= 4) {
      const first = el.geometry[0];
      const last = el.geometry[el.geometry.length - 1];
      const isClosed =
        Math.abs(first.lat - last.lat) < 1e-5 && Math.abs(first.lon - last.lon) < 1e-5;
      if (!isClosed) continue;
      const ring: [number, number][] = el.geometry.map((p) => [p.lon, p.lat]);
      return {
        name: el.tags?.name || subjectName,
        polygonsWgs84: [[ring]],
        source: 'osm_overpass',
      };
    }
  }
  return undefined;
}

/**
 * 为指定 POI 检索关联的其他门/出入口以及主体 AOI 边界（结果永久缓存于 Dexie）。
 */
export async function fetchPoiEnrichment(
  target: {
    id?: string;
    amapId?: string;
    name: string;
    lonWgs84: number;
    latWgs84: number;
  },
  settings: AppSettings,
  isOnline = true
): Promise<PoiEnrichmentData> {
  const initialSubject = extractPoiSubjectName(target.name);
  const cacheKey =
    target.amapId ||
    `${initialSubject}_${target.lonWgs84.toFixed(3)}_${target.latWgs84.toFixed(3)}`;

  const cached = await db.poiEnrichments.get(cacheKey);
  const offlineMode = settings.networkMode === 'offline' || !isOnline;
  if (cached && (offlineMode || Date.now() - cached.updatedAt < CACHE_TTL_MS)) {
    return cached;
  }
  if (offlineMode) {
    return {
      cacheKey,
      subjectName: initialSubject,
      gates: [],
      updatedAt: Date.now(),
    };
  }

  let subjectName = initialSubject;
  let parentPoiId: string | undefined;
  let amapAoi: PoiAoiGeometry | undefined;
  const rawGates: Array<{
    id: string;
    name: string;
    lonWgs84: number;
    latWgs84: number;
    address?: string;
  }> = [];
  const center: CoordinateWgs84 = { lon: target.lonWgs84, lat: target.latWgs84 };
  const apiKey = settings.amapWebKey.trim();

  // 1) 若有高德 Key，优先通过 detail -> parent -> children 获取精准同园区其他门
  if (apiKey && target.amapId) {
    const detail = await fetchAmapDetail(target.amapId, apiKey);
    if (detail) {
      amapAoi = parseAmapShapeToAoi(detail.shape, subjectName);
      const rawParent = Array.isArray(detail.parent) ? detail.parent[0] : detail.parent;
      if (rawParent && typeof rawParent === 'string' && rawParent.trim()) {
        parentPoiId = rawParent.trim();
      }

      const collectFromChildren = (children: AmapDetailChild[] | undefined) => {
        for (const ch of children ?? []) {
          const chName = ch.name || ch.sname || '';
          const isGate =
            GATE_KEYWORD_RE.test(chName) ||
            (ch.subtype ?? '').toLowerCase().includes('gate') ||
            (ch.subtype ?? '').includes('门');
          if (!isGate) continue;
          const loc = parseAmapLocationToWgs(ch.location);
          if (!loc) continue;
          const addr = Array.isArray(ch.address) ? ch.address.join('') : ch.address;
          rawGates.push({
            id: ch.id || `gate_${rawGates.length}`,
            name: chName,
            lonWgs84: loc.lon,
            latWgs84: loc.lat,
            address: addr,
          });
        }
      };

      collectFromChildren(detail.children);

      if (parentPoiId) {
        const parentDetail = await fetchAmapDetail(parentPoiId, apiKey);
        if (parentDetail) {
          if (parentDetail.name) {
            const pSub = extractPoiSubjectName(parentDetail.name);
            if (pSub.length >= 2) subjectName = pSub;
          }
          if (!amapAoi) {
            amapAoi = parseAmapShapeToAoi(parentDetail.shape, subjectName);
          }
          collectFromChildren(parentDetail.children);
        }
      }
    }
  }

  // 2) 若门数量 < 2 且有高德 Key，补充周边检索 `${subjectName} 门`
  if (apiKey && rawGates.length < 2 && subjectName.length >= 2) {
    const gcj = wgs84ToGcj02(target.lonWgs84, target.latWgs84);
    const params = new URLSearchParams({
      key: apiKey,
      location: `${gcj.lon.toFixed(6)},${gcj.lat.toFixed(6)}`,
      keywords: `${subjectName} 门`,
      radius: '2200',
      offset: '20',
      page: '1',
      extensions: 'base',
    });
    const aroundData = await fetchJsonSmart<{
      status?: string;
      pois?: Array<{
        id?: string;
        name?: string;
        address?: string | string[];
        location?: string;
      }>;
    }>(`${AMAP_BASE}/v3/place/around?${params.toString()}`);

    const prefix = subjectName.slice(0, Math.min(4, subjectName.length));
    for (const item of aroundData?.pois ?? []) {
      const nm = item.name ?? '';
      if (!GATE_KEYWORD_RE.test(nm)) continue;
      if (!nm.includes(subjectName) && !nm.includes(prefix)) continue;
      const loc = parseAmapLocationToWgs(item.location);
      if (!loc) continue;
      const addr = Array.isArray(item.address) ? item.address.join('') : item.address;
      rawGates.push({
        id: item.id || `around_gate_${rawGates.length}`,
        name: nm,
        lonWgs84: loc.lon,
        latWgs84: loc.lat,
        address: addr,
      });
    }
  }

  const gates = dedupeAndSortGates(rawGates, center, subjectName);

  // 3) 若高德未提供 AOI，查询 OSM Nominatim（带 Overpass 回退）
  let aoi = amapAoi;
  if (!aoi && subjectName.length >= 2) {
    aoi = await fetchAoiFromNominatim(subjectName, center);
    if (!aoi) {
      aoi = await fetchAoiFromOverpass(subjectName, center);
    }
  }

  const result: PoiEnrichmentData = {
    cacheKey,
    subjectName,
    parentPoiId,
    gates,
    aoi,
    updatedAt: Date.now(),
  };

  // 若至少命中门或 AOI，写入本地缓存（避免反复联网；空结果短期也缓存防止重复请求）
  await db.poiEnrichments.put(result);
  return result;
}
