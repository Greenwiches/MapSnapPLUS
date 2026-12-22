/** 坐标系基准类型 */
export type DatumType = 'WGS84' | 'GCJ02';

/** WGS-84 经纬度（应用内部存储与 ArcGIS 导出的唯一基准） */
export interface CoordinateWgs84 {
  lon: number;
  lat: number;
}

/** GCJ-02 火星坐标（高德 API 交互边界使用） */
export interface CoordinateGcj02 {
  lon: number;
  lat: number;
}

/** 经纬度包围盒 [minLon, minLat, maxLon, maxLat] (WGS-84) */
export type BBoxWgs84 = [number, number, number, number];

/** 行程分组 */
export interface Trip {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

/** POI 来源 */
export type PoiSource = 'amap_search' | 'manual_pin' | 'demo';

/** 永久保存的目标点 */
export interface SavedPoi {
  id: string;
  name: string;
  category: string;
  address: string;
  lonWgs84: number;
  latWgs84: number;
  rawGcj02?: CoordinateGcj02;
  source: PoiSource;
  tripId: string;
  orderIndex: number;
  visited: boolean;
  visitedAt?: number;
  note: string;
  /** 存于 blobAdapter photos 目录的文件名（或 Web photoBlobs 的 key） */
  photoRefs: string[];
  createdAt: number;
}

/** 路径规划模式 */
export type RouteMode = 'driving' | 'walking' | 'bicycling';

/** 单个转向指引步骤 */
export interface RouteStep {
  instruction: string;
  road: string;
  distanceM: number;
  durationS: number;
  action?: string;
}

/** 两个相邻目标点之间的一段路网规划 */
export interface RouteSegment {
  fromPoiId: string;
  toPoiId: string;
  distanceM: number;
  durationS: number;
  /** WGS-84 折线坐标序列 [[lon, lat], ...] */
  polylineWgs84: [number, number][];
  steps: RouteStep[];
}

/** 离线缓存的多点路径规划结果 */
export interface CachedRoute {
  id: string;
  tripId: string;
  mode: RouteMode;
  waypointPoiIds: string[];
  totalDistanceM: number;
  totalDurationS: number;
  segments: RouteSegment[];
  updatedAt: number;
}

/** 离线下载任务状态 */
export type OfflineRegionStatus = 'downloading' | 'paused' | 'completed' | 'error';

/** 离线瓦片区域包 */
export interface OfflineRegion {
  id: string;
  name: string;
  layerIds: string[];
  bboxWgs84: BBoxWgs84;
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  downloadedCount: number;
  failedCount: number;
  sizeBytes: number;
  status: OfflineRegionStatus;
  createdAt: number;
  updatedAt: number;
}

/** WMTS 附加参数 */
export interface WmtsLayerParams {
  layer: string;
  style?: string;
  tileMatrixSet: string;
  format?: string;
  /** 可选的子域列表，如 ['0','1','2','3','4','5','6','7'] */
  subdomains?: string[];
  /** 可选 Capabilities 地址（仅用于展示/溯源） */
  capabilitiesUrl?: string;
}

/** 图层配置 */
export interface LayerConfig {
  id: string;
  name: string;
  role: 'base' | 'overlay';
  protocol: 'xyz' | 'wmts';
  /** URL 模板：XYZ 使用 {z}/{x}/{y}，WMTS 可使用 {z}/{x}/{y}/{tk}/{s} */
  url: string;
  wmtsParams?: WmtsLayerParams;
  datum: DatumType;
  visible: boolean;
  opacity: number;
  builtin: boolean;
  /** 瓦片文件扩展名（用于离线存储路径），如 png / jpg */
  tileExt?: string;
  attribution?: string;
  /** 是否依赖天地图 Token 才能访问 */
  requiresTiandituToken?: boolean;
  /** 单张瓦片估算平均大小 (KB) */
  avgTileKb?: number;
  maxZoom?: number;
}

/** 文件存放位置模式 */
export type StorageLocationMode = 'app_data' | 'documents' | 'custom_dir';

/** 网络与缓存模式 */
export type NetworkMode = 'hybrid' | 'offline' | 'online';

/** 应用全局设置 */
export interface AppSettings {
  amapWebKey: string;
  tiandituToken: string;
  networkMode: NetworkMode;
  autoCacheViewedTiles: boolean;
  storageLocationMode: StorageLocationMode;
  /** 自定义存储子目录或用户选定的文件夹名称 */
  customStoragePath: string;
  /** 导出时默认包含路线 */
  exportIncludeRoutes: boolean;
  /** 是否在地图上显示所有行程点（false 时仅显示当前行程） */
  showAllTripsOnMap: boolean;
}

/** 高德 POI 搜索候选项（已转 WGS-84） */
export interface SearchPoiCandidate {
  id: string;
  name: string;
  category: string;
  address: string;
  cityName: string;
  lonWgs84: number;
  latWgs84: number;
  rawGcj02: CoordinateGcj02;
}

/** 当前 GPS 定位信息 */
export interface GpsPosition {
  lonWgs84: number;
  latWgs84: number;
  accuracyM?: number;
  headingDeg?: number;
  timestamp: number;
}

/** 导出格式 */
export type ExportFormat = 'geojson' | 'shapefile' | 'kml' | 'csv';

/** 右侧/抽屉主标签页 */
export type ActiveTab = 'trip' | 'layers' | 'offline' | 'export' | 'settings';
