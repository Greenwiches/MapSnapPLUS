import WMTSCapabilities from 'ol/format/WMTSCapabilities';
import type { AppSettings, LayerConfig } from '../types/models';

/** 预设内置底图与注记叠加层 */
export const DEFAULT_LAYERS: LayerConfig[] = [
  {
    id: 'esri-imagery',
    name: 'Esri 卫星影像',
    role: 'base',
    protocol: 'xyz',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    datum: 'WGS84',
    visible: true,
    opacity: 1,
    builtin: true,
    tileExt: 'jpg',
    attribution: 'Tiles © Esri',
    avgTileKb: 22,
    maxZoom: 18,
    downloadPolicy: 'restricted',
    policyNote: 'Esri 免费影像限制大批量下载，离线限制 ≤ Z15 且单次 ≤ 400 张；大范围建议改用天地图或自有 WMTS',
  },
  {
    id: 'carto-voyager',
    name: 'Carto 清晰矢量',
    role: 'base',
    protocol: 'xyz',
    url: 'https://{a-d}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
    datum: 'WGS84',
    visible: false,
    opacity: 1,
    builtin: true,
    tileExt: 'png',
    attribution: '© OpenStreetMap © CARTO',
    avgTileKb: 16,
    maxZoom: 19,
  },
  {
    id: 'osm-standard',
    name: 'OSM 开放街道',
    role: 'base',
    protocol: 'xyz',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    datum: 'WGS84',
    visible: false,
    opacity: 1,
    builtin: true,
    tileExt: 'png',
    attribution: '© OpenStreetMap contributors',
    avgTileKb: 18,
    maxZoom: 19,
    downloadPolicy: 'restricted',
    policyNote: 'OSM 官方瓦片条款禁止批量抓取，离线限制 ≤ Z15 且单次 ≤ 400 张；请改用天地图或自定义 WMTS',
  },
  {
    id: 'tianditu-img-w',
    name: '天地图影像 (WMTS)',
    role: 'base',
    protocol: 'wmts',
    url: 'https://t{s}.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk={tk}',
    wmtsParams: {
      layer: 'img',
      style: 'default',
      tileMatrixSet: 'w',
      format: 'tiles',
      subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'],
    },
    datum: 'WGS84',
    visible: false,
    opacity: 1,
    builtin: true,
    tileExt: 'jpg',
    attribution: '© 天地图',
    requiresTiandituToken: true,
    avgTileKb: 24,
    maxZoom: 18,
    downloadPolicy: 'standard',
  },
  {
    id: 'tianditu-vec-w',
    name: '天地图矢量 (WMTS)',
    role: 'base',
    protocol: 'wmts',
    url: 'https://t{s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk={tk}',
    wmtsParams: {
      layer: 'vec',
      style: 'default',
      tileMatrixSet: 'w',
      format: 'tiles',
      subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'],
    },
    datum: 'WGS84',
    visible: false,
    opacity: 1,
    builtin: true,
    tileExt: 'png',
    attribution: '© 天地图',
    requiresTiandituToken: true,
    avgTileKb: 14,
    maxZoom: 18,
  },
  {
    id: 'esri-labels',
    name: 'Esri 地名注记',
    role: 'overlay',
    protocol: 'xyz',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    datum: 'WGS84',
    visible: true,
    opacity: 0.9,
    builtin: true,
    tileExt: 'png',
    attribution: 'Labels © Esri',
    avgTileKb: 7,
    maxZoom: 18,
    downloadPolicy: 'restricted',
    policyNote: 'Esri 注记为英文/拼音，建议在设置填入免费天地图 Token 解锁中文注记',
  },
  {
    id: 'tianditu-cia-w',
    name: '天地图影像注记 (中文)',
    role: 'overlay',
    protocol: 'wmts',
    url: 'https://t{s}.tianditu.gov.cn/cia_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cia&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk={tk}',
    wmtsParams: {
      layer: 'cia',
      style: 'default',
      tileMatrixSet: 'w',
      format: 'tiles',
      subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'],
    },
    datum: 'WGS84',
    visible: false,
    opacity: 1,
    builtin: true,
    tileExt: 'png',
    attribution: '© 天地图',
    requiresTiandituToken: true,
    avgTileKb: 8,
    maxZoom: 18,
  },
  {
    id: 'tianditu-cva-w',
    name: '天地图矢量注记 (中文)',
    role: 'overlay',
    protocol: 'wmts',
    url: 'https://t{s}.tianditu.gov.cn/cva_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cva&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk={tk}',
    wmtsParams: {
      layer: 'cva',
      style: 'default',
      tileMatrixSet: 'w',
      format: 'tiles',
      subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'],
    },
    datum: 'WGS84',
    visible: false,
    opacity: 1,
    builtin: true,
    tileExt: 'png',
    attribution: '© 天地图',
    requiresTiandituToken: true,
    avgTileKb: 7,
    maxZoom: 18,
  },
];

/**
 * 统一为 XYZ 或 WMTS 图层构造单个瓦片 URL（渲染与离线下载器共用）
 */
export function buildTileUrl(
  layer: LayerConfig,
  z: number,
  x: number,
  y: number,
  settings: Pick<AppSettings, 'tiandituToken'>
): string {
  let url = layer.url;

  // 处理 {a-d} 样式的子域
  url = url.replace(/\{([a-z])-([a-z])\}/i, (_m, start: string, end: string) => {
    const sCode = start.charCodeAt(0);
    const eCode = end.charCodeAt(0);
    const count = Math.max(1, eCode - sCode + 1);
    const idx = Math.abs(x + y) % count;
    return String.fromCharCode(sCode + idx);
  });

  // 处理 {s} 子域
  if (url.includes('{s}')) {
    const subs = layer.wmtsParams?.subdomains?.length
      ? layer.wmtsParams.subdomains
      : ['0', '1', '2', '3', '4', '5', '6', '7'];
    url = url.replace(/\{s\}/g, subs[Math.abs(x + y) % subs.length]);
  }

  // 处理天地图 token
  if (url.includes('{tk}')) {
    url = url.replace(/\{tk\}/g, encodeURIComponent(settings.tiandituToken.trim()));
  }

  // 替换瓦片行列号与缩放级别
  url = url
    .replace(/\{z\}/gi, String(z))
    .replace(/\{x\}/gi, String(x))
    .replace(/\{y\}/gi, String(y));

  return url;
}

export interface ParsedWmtsLayer {
  identifier: string;
  title: string;
  style: string;
  format: string;
  tileMatrixSet: string;
  kvpTemplateUrl: string;
  compatible3857: boolean;
}

const MERCATOR_MATRIX_RE = /3857|900913|googlemapscompatible|^w$|mercator/i;

/**
 * 拉取并解析 OGC WMTS GetCapabilities XML，返回可直接添加为图层的模板列表
 */
export async function parseWmtsCapabilities(
  capabilitiesUrl: string
): Promise<ParsedWmtsLayer[]> {
  const res = await fetch(capabilitiesUrl);
  if (!res.ok) {
    throw new Error(`获取 WMTS Capabilities 失败 (HTTP ${res.status})`);
  }
  const xmlText = await res.text();
  const parser = new WMTSCapabilities();
  const result = parser.read(xmlText) as {
    Contents?: {
      Layer?: Array<{
        Identifier?: string;
        Title?: string;
        Style?: Array<{ Identifier?: string; isDefault?: boolean }>;
        Format?: string[];
        TileMatrixSetLink?: Array<{ TileMatrixSet?: string }>;
        ResourceURL?: Array<{ resourceType?: string; format?: string; template?: string }>;
      }>;
    };
  };

  const layers = result?.Contents?.Layer ?? [];
  if (layers.length === 0) {
    throw new Error('Capabilities 中未找到可用 WMTS 图层');
  }

  const baseEndpoint = capabilitiesUrl.split('?')[0];

  return layers
    .filter((l) => Boolean(l.Identifier))
    .map((l) => {
      const id = l.Identifier!;
      const defaultStyle =
        l.Style?.find((s) => s.isDefault)?.Identifier ?? l.Style?.[0]?.Identifier ?? 'default';
      const format = l.Format?.[0] ?? 'image/png';
      const matrixLinks = (l.TileMatrixSetLink ?? [])
        .map((m) => m.TileMatrixSet)
        .filter((m): m is string => Boolean(m));
      const mercatorSet = matrixLinks.find((m) => MERCATOR_MATRIX_RE.test(m));
      const matrixSet = mercatorSet ?? matrixLinks[0] ?? 'EPSG:3857';
      const compatible3857 = Boolean(mercatorSet) || matrixLinks.length === 0;

      const tileResUrl = l.ResourceURL?.find((r) => r.resourceType === 'tile')?.template;
      let kvpTemplateUrl = '';
      if (tileResUrl) {
        kvpTemplateUrl = tileResUrl
          .replace('{Style}', encodeURIComponent(defaultStyle))
          .replace('{TileMatrixSet}', encodeURIComponent(matrixSet))
          .replace('{TileMatrix}', '{z}')
          .replace('{TileRow}', '{y}')
          .replace('{TileCol}', '{x}');
      } else {
        kvpTemplateUrl = `${baseEndpoint}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${encodeURIComponent(
          id
        )}&STYLE=${encodeURIComponent(defaultStyle)}&TILEMATRIXSET=${encodeURIComponent(
          matrixSet
        )}&FORMAT=${encodeURIComponent(format)}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
      }

      return {
        identifier: id,
        title: l.Title || id,
        style: defaultStyle,
        format,
        tileMatrixSet: matrixSet,
        kvpTemplateUrl,
        compatible3857,
      };
    });
}
