import JSZip from 'jszip';
import type { CachedRoute, SavedPoi, Trip } from '../../types/models';

/** 标准 ESRI GCS_WGS_1984 投影定义 */
export const WGS84_ESRI_PRJ =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

const utf8Encoder = new TextEncoder();

/** 将字符串按 UTF-8 字节长度安全截断（不破坏多字节字符），并右侧用空格补齐 */
function encodeUtf8Fixed(value: string, byteLen: number): Uint8Array {
  const out = new Uint8Array(byteLen);
  out.fill(0x20); // ASCII space
  let offset = 0;
  for (const ch of value) {
    const bytes = utf8Encoder.encode(ch);
    if (offset + bytes.length > byteLen) break;
    out.set(bytes, offset);
    offset += bytes.length;
  }
  return out;
}

interface DbfFieldDef {
  name: string; // max 10 ASCII chars
  type: 'C' | 'N' | 'L';
  length: number;
  decimals: number;
}

function buildDbf(
  fields: DbfFieldDef[],
  rows: Record<string, string | number | boolean | null | undefined>[]
): Uint8Array {
  const headerLength = 32 + fields.length * 32 + 1;
  const recordLength = 1 + fields.reduce((s, f) => s + f.length, 0);
  const totalLength = headerLength + rows.length * recordLength + 1; // +1 EOF 0x1A
  const buf = new ArrayBuffer(totalLength);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  const now = new Date();
  view.setUint8(0, 0x03); // dBASE III
  view.setUint8(1, now.getFullYear() - 1900);
  view.setUint8(2, now.getMonth() + 1);
  view.setUint8(3, now.getDate());
  view.setUint32(4, rows.length, true);
  view.setUint16(8, headerLength, true);
  view.setUint16(10, recordLength, true);

  let fieldOffset = 32;
  for (const f of fields) {
    const nameBytes = utf8Encoder.encode(f.name.slice(0, 10));
    bytes.set(nameBytes, fieldOffset);
    view.setUint8(fieldOffset + 11, f.type.charCodeAt(0));
    view.setUint8(fieldOffset + 16, f.length);
    view.setUint8(fieldOffset + 17, f.decimals);
    fieldOffset += 32;
  }
  view.setUint8(headerLength - 1, 0x0d); // header terminator

  let recOffset = headerLength;
  for (const row of rows) {
    view.setUint8(recOffset, 0x20); // not deleted
    let colOffset = recOffset + 1;
    for (const f of fields) {
      const raw = row[f.name];
      if (f.type === 'L') {
        const ch = raw === true ? 'T' : raw === false ? 'F' : '?';
        view.setUint8(colOffset, ch.charCodeAt(0));
      } else if (f.type === 'N') {
        const numStr =
          typeof raw === 'number' && Number.isFinite(raw)
            ? f.decimals > 0
              ? raw.toFixed(f.decimals)
              : String(Math.round(raw))
            : '';
        const padded = numStr.padStart(f.length, ' ').slice(-f.length);
        bytes.set(utf8Encoder.encode(padded), colOffset);
      } else {
        const str = raw == null ? '' : String(raw);
        bytes.set(encodeUtf8Fixed(str, f.length), colOffset);
      }
      colOffset += f.length;
    }
    recOffset += recordLength;
  }

  view.setUint8(totalLength - 1, 0x1a); // EOF
  return bytes;
}

function writeShpHeader(
  view: DataView,
  fileLengthBytes: number,
  shapeType: number,
  bbox: [number, number, number, number]
): void {
  view.setInt32(0, 9994, false); // big-endian file code
  view.setInt32(24, fileLengthBytes / 2, false); // big-endian 16-bit word length
  view.setInt32(28, 1000, true); // little-endian version
  view.setInt32(32, shapeType, true); // little-endian shape type
  view.setFloat64(36, bbox[0], true); // Xmin
  view.setFloat64(44, bbox[1], true); // Ymin
  view.setFloat64(52, bbox[2], true); // Xmax
  view.setFloat64(60, bbox[3], true); // Ymax
  // Zmin, Zmax, Mmin, Mmax remain 0
}

function buildPointShpShx(points: [number, number][]): { shp: Uint8Array; shx: Uint8Array } {
  const n = points.length;
  const contentBytes = 20; // int32 type + float64 x + float64 y
  const recBytes = 8 + contentBytes; // 28 bytes
  const shpBytes = 100 + n * recBytes;
  const shxBytes = 100 + n * 8;

  const shpBuf = new ArrayBuffer(shpBytes);
  const shxBuf = new ArrayBuffer(shxBytes);
  const shpView = new DataView(shpBuf);
  const shxView = new DataView(shxBuf);

  let minX = n > 0 ? Infinity : 0;
  let minY = n > 0 ? Infinity : 0;
  let maxX = n > 0 ? -Infinity : 0;
  let maxY = n > 0 ? -Infinity : 0;

  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  writeShpHeader(shpView, shpBytes, 1, [minX, minY, maxX, maxY]);
  writeShpHeader(shxView, shxBytes, 1, [minX, minY, maxX, maxY]);

  for (let i = 0; i < n; i++) {
    const [x, y] = points[i];
    const shpOffset = 100 + i * recBytes;
    shpView.setInt32(shpOffset, i + 1, false); // record number (1-based)
    shpView.setInt32(shpOffset + 4, contentBytes / 2, false);
    shpView.setInt32(shpOffset + 8, 1, true); // Shape Type: Point
    shpView.setFloat64(shpOffset + 12, x, true);
    shpView.setFloat64(shpOffset + 20, y, true);

    const shxOffset = 100 + i * 8;
    shxView.setInt32(shxOffset, shpOffset / 2, false);
    shxView.setInt32(shxOffset + 4, contentBytes / 2, false);
  }

  return { shp: new Uint8Array(shpBuf), shx: new Uint8Array(shxBuf) };
}

function buildPolylineShpShx(lines: [number, number][][]): { shp: Uint8Array; shx: Uint8Array } {
  const recInfos = lines.map((pts) => {
    const contentBytes = 4 + 32 + 4 + 4 + 4 + pts.length * 16; // type + box + numParts + numPoints + part0 + pts
    return { pts, contentBytes, recBytes: 8 + contentBytes };
  });

  const shpBytes = 100 + recInfos.reduce((s, r) => s + r.recBytes, 0);
  const shxBytes = 100 + lines.length * 8;

  const shpBuf = new ArrayBuffer(shpBytes);
  const shxBuf = new ArrayBuffer(shxBytes);
  const shpView = new DataView(shpBuf);
  const shxView = new DataView(shxBuf);

  let gMinX = lines.length > 0 ? Infinity : 0;
  let gMinY = lines.length > 0 ? Infinity : 0;
  let gMaxX = lines.length > 0 ? -Infinity : 0;
  let gMaxY = lines.length > 0 ? -Infinity : 0;

  for (const pts of lines) {
    for (const [x, y] of pts) {
      if (x < gMinX) gMinX = x;
      if (y < gMinY) gMinY = y;
      if (x > gMaxX) gMaxX = x;
      if (y > gMaxY) gMaxY = y;
    }
  }

  writeShpHeader(shpView, shpBytes, 3, [gMinX, gMinY, gMaxX, gMaxY]);
  writeShpHeader(shxView, shxBytes, 3, [gMinX, gMinY, gMaxX, gMaxY]);

  let shpOffset = 100;
  recInfos.forEach(({ pts, contentBytes, recBytes }, i) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }

    shpView.setInt32(shpOffset, i + 1, false);
    shpView.setInt32(shpOffset + 4, contentBytes / 2, false);
    shpView.setInt32(shpOffset + 8, 3, true); // PolyLine
    shpView.setFloat64(shpOffset + 12, minX, true);
    shpView.setFloat64(shpOffset + 20, minY, true);
    shpView.setFloat64(shpOffset + 28, maxX, true);
    shpView.setFloat64(shpOffset + 36, maxY, true);
    shpView.setInt32(shpOffset + 44, 1, true); // NumParts
    shpView.setInt32(shpOffset + 48, pts.length, true); // NumPoints
    shpView.setInt32(shpOffset + 52, 0, true); // Parts[0] = 0

    let ptOffset = shpOffset + 56;
    for (const [x, y] of pts) {
      shpView.setFloat64(ptOffset, x, true);
      shpView.setFloat64(ptOffset + 8, y, true);
      ptOffset += 16;
    }

    const shxOffset = 100 + i * 8;
    shxView.setInt32(shxOffset, shpOffset / 2, false);
    shxView.setInt32(shxOffset + 4, contentBytes / 2, false);

    shpOffset += recBytes;
  });

  return { shp: new Uint8Array(shpBuf), shx: new Uint8Array(shxBuf) };
}

/**
 * 导出标准 ESRI Shapefile ZIP 包（含 WGS-84 .prj 与 UTF-8 .cpg，ArcGIS Pro 直接打开零乱码）
 */
export async function exportToShapefileZip(
  pois: SavedPoi[],
  routes: CachedRoute[],
  tripMap: Map<string, Trip>
): Promise<Uint8Array> {
  const zip = new JSZip();

  // 1) 点图层：pois.*
  const poiPts: [number, number][] = pois.map((p) => [p.lonWgs84, p.latWgs84]);
  const { shp: pShp, shx: pShx } = buildPointShpShx(poiPts);
  const poiFields: DbfFieldDef[] = [
    { name: 'NAME', type: 'C', length: 80, decimals: 0 },
    { name: 'CATEGORY', type: 'C', length: 40, decimals: 0 },
    { name: 'TRIP', type: 'C', length: 40, decimals: 0 },
    { name: 'ORDER_IDX', type: 'N', length: 6, decimals: 0 },
    { name: 'VISITED', type: 'L', length: 1, decimals: 0 },
    { name: 'VISIT_AT', type: 'C', length: 24, decimals: 0 },
    { name: 'ADDRESS', type: 'C', length: 120, decimals: 0 },
    { name: 'NOTE', type: 'C', length: 180, decimals: 0 },
    { name: 'PHOTOS', type: 'C', length: 120, decimals: 0 },
    { name: 'LON_WGS84', type: 'N', length: 13, decimals: 7 },
    { name: 'LAT_WGS84', type: 'N', length: 13, decimals: 7 },
    { name: 'SOURCE', type: 'C', length: 16, decimals: 0 },
  ];
  const poiRows = pois.map((p) => ({
    NAME: p.name,
    CATEGORY: p.category,
    TRIP: tripMap.get(p.tripId)?.name ?? '',
    ORDER_IDX: p.orderIndex + 1,
    VISITED: p.visited,
    VISIT_AT: p.visitedAt ? new Date(p.visitedAt).toISOString().slice(0, 19) : '',
    ADDRESS: p.address,
    NOTE: p.note,
    PHOTOS: p.photoRefs.join(';'),
    LON_WGS84: p.lonWgs84,
    LAT_WGS84: p.latWgs84,
    SOURCE: p.source,
  }));
  const pDbf = buildDbf(poiFields, poiRows);

  zip.file('pois.shp', pShp);
  zip.file('pois.shx', pShx);
  zip.file('pois.dbf', pDbf);
  zip.file('pois.prj', WGS84_ESRI_PRJ);
  zip.file('pois.cpg', 'UTF-8');

  // 2) 线图层（如存在路线）：routes.*
  const routeLines: [number, number][][] = [];
  const routeRows: Record<string, string | number | boolean | null>[] = [];
  for (const r of routes) {
    const tripName = tripMap.get(r.tripId)?.name ?? '';
    r.segments.forEach((seg, idx) => {
      if (seg.polylineWgs84.length < 2) return;
      routeLines.push(seg.polylineWgs84);
      routeRows.push({
        TRIP: tripName,
        MODE: r.mode,
        SEG_IDX: idx + 1,
        DIST_M: Math.round(seg.distanceM),
        DUR_S: Math.round(seg.durationS),
      });
    });
  }

  if (routeLines.length > 0) {
    const { shp: lShp, shx: lShx } = buildPolylineShpShx(routeLines);
    const routeFields: DbfFieldDef[] = [
      { name: 'TRIP', type: 'C', length: 40, decimals: 0 },
      { name: 'MODE', type: 'C', length: 16, decimals: 0 },
      { name: 'SEG_IDX', type: 'N', length: 6, decimals: 0 },
      { name: 'DIST_M', type: 'N', length: 10, decimals: 0 },
      { name: 'DUR_S', type: 'N', length: 10, decimals: 0 },
    ];
    const lDbf = buildDbf(routeFields, routeRows);
    zip.file('routes.shp', lShp);
    zip.file('routes.shx', lShx);
    zip.file('routes.dbf', lDbf);
    zip.file('routes.prj', WGS84_ESRI_PRJ);
    zip.file('routes.cpg', 'UTF-8');
  }

  return await zip.generateAsync({ type: 'uint8array' });
}
