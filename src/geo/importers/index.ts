import { gcj02ToWgs84 } from '../crs';
import type { SavedPoi } from '../../types/models';

export interface ImportedPoiDraft {
  name: string;
  category: string;
  address: string;
  lonWgs84: number;
  latWgs84: number;
  visited: boolean;
  note: string;
  sourceCrsNote?: string;
}

export interface ImportParseResult {
  pois: ImportedPoiDraft[];
  skippedCount: number;
  warnings: string[];
}

function normalizeLonLat(
  lon: number,
  lat: number,
  assumeGcj02: boolean
): { lon: number; lat: number } {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    throw new Error('坐标包含非数值内容');
  }
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    throw new Error(
      `检测到非 WGS-84 经纬度坐标 (${lon.toFixed(1)}, ${lat.toFixed(1)})，请先在 ArcGIS 中投影转换为 WGS-84 (EPSG:4326) 后再导入`
    );
  }
  if (assumeGcj02) {
    return gcj02ToWgs84(lon, lat);
  }
  return { lon, lat };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

function parseGeoJsonImport(text: string, assumeGcj02: boolean): ImportParseResult {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('GeoJSON 文件解析失败：不是合法的 JSON');
  }

  const warnings: string[] = [];
  const data = obj as {
    type?: string;
    crs?: { properties?: { name?: string } };
    features?: Array<{
      type?: string;
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    }>;
    geometry?: { type?: string; coordinates?: unknown };
    properties?: Record<string, unknown>;
  };

  const crsName = data.crs?.properties?.name ?? '';
  if (crsName && !/4326|crs84|wgs/i.test(crsName)) {
    warnings.push(`检测到源 CRS 声明为「${crsName}」，系统默认按 WGS-84 读取，如偏移请核查投影。`);
  }

  const features =
    data.type === 'FeatureCollection' && Array.isArray(data.features)
      ? data.features
      : data.type === 'Feature'
      ? [data]
      : [];

  if (features.length === 0) {
    throw new Error('GeoJSON 中未找到任何要素 (Feature)');
  }

  const pois: ImportedPoiDraft[] = [];
  let skippedCount = 0;

  for (const feat of features) {
    const geomType = feat.geometry?.type;
    const rawCoords = feat.geometry?.coordinates;
    if (!rawCoords || !Array.isArray(rawCoords)) {
      skippedCount++;
      continue;
    }

    let coordList: [number, number][] = [];
    if (geomType === 'Point') {
      coordList = [rawCoords as [number, number]];
    } else if (geomType === 'MultiPoint') {
      coordList = (rawCoords as unknown[]).filter(
        (pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2
      );
    } else {
      skippedCount++;
      continue;
    }

    if (coordList.length === 0) {
      skippedCount++;
      continue;
    }

    const props = feat.properties ?? {};
    const baseName = String(props.name ?? props.NAME ?? props.title ?? props['名称'] ?? '').trim();
    const category = String(props.category ?? props.CATEGORY ?? props['分类'] ?? '导入点位');
    const address = String(props.address ?? props.ADDRESS ?? props['地址'] ?? '');
    const visited = Boolean(
      props.visited === true ||
        props.VISITED === true ||
        props.visited === 'true' ||
        props['状态'] === '已打卡'
    );
    const note = String(props.note ?? props.NOTE ?? props['备注'] ?? '');

    coordList.forEach(([rawLon, rawLat], subIdx) => {
      const norm = normalizeLonLat(Number(rawLon), Number(rawLat), assumeGcj02);
      const name = baseName
        ? coordList.length > 1
          ? `${baseName} #${subIdx + 1}`
          : baseName
        : `导入点 ${pois.length + 1}`;
      pois.push({
        name,
        category,
        address,
        lonWgs84: norm.lon,
        latWgs84: norm.lat,
        visited,
        note,
        sourceCrsNote: assumeGcj02 ? 'GCJ-02 已转 WGS-84' : undefined,
      });
    });
  }

  return { pois, skippedCount, warnings };
}

function parseKmlImport(text: string, assumeGcj02: boolean): ImportParseResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('KML XML 解析失败');
  }
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
  const pois: ImportedPoiDraft[] = [];
  let skippedCount = 0;

  for (const pm of placemarks) {
    const pointEl = pm.getElementsByTagName('Point')[0];
    const coordEl = pointEl?.getElementsByTagName('coordinates')[0];
    const coordText = coordEl?.textContent?.trim();
    if (!coordText) {
      skippedCount++;
      continue;
    }
    const [lonStr, latStr] = coordText.split(',');
    const norm = normalizeLonLat(Number(lonStr), Number(latStr), assumeGcj02);
    const name = pm.getElementsByTagName('name')[0]?.textContent?.trim() || `KML点 ${pois.length + 1}`;
    const desc = pm.getElementsByTagName('description')[0]?.textContent?.trim() ?? '';
    const visited = /已打卡|true/i.test(desc);
    pois.push({
      name,
      category: 'KML 导入',
      address: '',
      lonWgs84: norm.lon,
      latWgs84: norm.lat,
      visited,
      note: desc.slice(0, 180),
      sourceCrsNote: assumeGcj02 ? 'GCJ-02 已转 WGS-84' : undefined,
    });
  }

  return { pois, skippedCount, warnings: [] };
}

function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h));
    if (idx >= 0) return idx;
  }
  return -1;
}

function parseCsvImport(text: string, assumeGcj02: boolean): ImportParseResult {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV 至少需要表头和一行数据');
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const lonIdx = findColumnIndex(headers, [/^wgs84_?经度$/i, /经度/, /^lon$/i, /^lng$/i, /^longitude$/i, /^x$/i]);
  const latIdx = findColumnIndex(headers, [/^wgs84_?纬度$/i, /纬度/, /^lat$/i, /^latitude$/i, /^y$/i]);

  if (lonIdx < 0 || latIdx < 0) {
    throw new Error('未识别到经纬度列（请确保包含“经度/纬度”或“lon/lat”表头）');
  }

  const nameIdx = findColumnIndex(headers, [/名称/, /^name$/i, /^title$/i]);
  const catIdx = findColumnIndex(headers, [/分类/, /^category$/i, /^type$/i]);
  const addrIdx = findColumnIndex(headers, [/地址/, /^address$/i]);
  const noteIdx = findColumnIndex(headers, [/备注/, /^note$/i, /说明/]);
  const statusIdx = findColumnIndex(headers, [/状态/, /^visited$/i]);

  const pois: ImportedPoiDraft[] = [];
  let skippedCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const rawLon = Number((cols[lonIdx] ?? '').trim());
    const rawLat = Number((cols[latIdx] ?? '').trim());
    if (!Number.isFinite(rawLon) || !Number.isFinite(rawLat)) {
      skippedCount++;
      continue;
    }
    const norm = normalizeLonLat(rawLon, rawLat, assumeGcj02);
    const statusRaw = statusIdx >= 0 ? (cols[statusIdx] ?? '').trim() : '';
    pois.push({
      name: (nameIdx >= 0 ? cols[nameIdx]?.trim() : '') || `CSV点 ${i}`,
      category: (catIdx >= 0 ? cols[catIdx]?.trim() : '') || 'CSV 导入',
      address: addrIdx >= 0 ? cols[addrIdx]?.trim() ?? '' : '',
      lonWgs84: norm.lon,
      latWgs84: norm.lat,
      visited: statusRaw === '已打卡' || statusRaw.toLowerCase() === 'true',
      note: noteIdx >= 0 ? cols[noteIdx]?.trim() ?? '' : '',
      sourceCrsNote: assumeGcj02 ? 'GCJ-02 已转 WGS-84' : undefined,
    });
  }

  return { pois, skippedCount, warnings: [] };
}

/**
 * 统一解析导入的 GeoJSON / KML / CSV 文件，内部统一转换为 WGS-84
 */
export function parseImportedGeoFile(
  filename: string,
  content: string,
  assumeGcj02 = false
): ImportParseResult {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  if (ext === 'geojson' || ext === 'json') {
    return parseGeoJsonImport(content, assumeGcj02);
  }
  if (ext === 'kml') {
    return parseKmlImport(content, assumeGcj02);
  }
  if (ext === 'csv') {
    return parseCsvImport(content, assumeGcj02);
  }
  throw new Error(`不支持的文件格式 (.${ext})，请选择 GeoJSON / KML / CSV`);
}

/** 将导入草稿转换为可入库的 SavedPoi 列表 */
export function materializeImportedPois(
  drafts: ImportedPoiDraft[],
  tripId: string,
  startOrderIndex: number
): SavedPoi[] {
  const now = Date.now();
  return drafts.map((d, idx) => ({
    id: `imp_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    name: d.name,
    category: d.category,
    address: d.address,
    lonWgs84: d.lonWgs84,
    latWgs84: d.latWgs84,
    source: 'import',
    tripId,
    orderIndex: startOrderIndex + idx,
    visited: d.visited,
    visitedAt: d.visited ? now : undefined,
    note: d.note,
    photoRefs: [],
    createdAt: now + idx,
  }));
}
