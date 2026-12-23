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
  /** 行程出发时间（如 "09:00"） */
  startTime?: string;
  createdAt: number;
}

/** POI 来源 */
export type PoiSource = 'amap_search' | 'manual_pin' | 'demo' | 'import';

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
  /** 高德扩展详情 */
  tel?: string;
  businessHours?: string;
  rating?: string;
  remotePhotos?: string[];
  /** 行程时间轴字段 */
  stayMinutes?: number;
  closeTime?: string;
  createdAt: number;
}

/** 路径规划模式 */
export type RouteMode = 'driving' | 'transit' | 'walking' | 'bicycling';

/** 单个转向指引步骤 */
export interface RouteStep {
  instruction: string;
  road: string;
  distanceM: number;
  durationS: number;
  action?: string;
  /** 该步骤终点坐标（WGS-84），用于导航时精确计算距下个转向点距离 */
  endCoordWgs84?: [number, number];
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
  /** 公交地铁摘要（仅 transit 模式） */
  transitSummary?: string;
}

/** 单点路径规划的多方案选项摘要 */
export interface RouteOptionSummary {
  id: string;
  label: string;
  distanceM: number;
  durationS: number;
  costYuan?: number;
  walkingDistanceM?: number;
  transitSummary?: string;
  segments: RouteSegment[];
}

/** 离线缓存的路径规划结果 */
export interface CachedRoute {
  id: string;
  tripId: string;
  mode: RouteMode;
  waypointPoiIds: string[];
  totalDistanceM: number;
  totalDurationS: number;
  segments: RouteSegment[];
  isSinglePoint?: boolean;
  transitSummary?: string;
  selectedOptionId?: string;
  alternatives?: RouteOptionSummary[];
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
  subdomains?: string[];
  capabilitiesUrl?: string;
}

/** 离线批量下载合规策略 */
export type DownloadPolicy = 'standard' | 'restricted';

/** 图层配置 */
export interface LayerConfig {
  id: string;
  name: string;
  role: 'base' | 'overlay';
  protocol: 'xyz' | 'wmts';
  url: string;
  wmtsParams?: WmtsLayerParams;
  datum: DatumType;
  visible: boolean;
  opacity: number;
  builtin: boolean;
  tileExt?: string;
  attribution?: string;
  requiresTiandituToken?: boolean;
  avgTileKb?: number;
  maxZoom?: number;
  downloadPolicy?: DownloadPolicy;
  policyNote?: string;
}

/** 文件存放位置模式 */
export type StorageLocationMode = 'app_data' | 'documents' | 'custom_dir';

/** 网络与缓存模式（v2 简化为自动 / 仅离线两档） */
export type NetworkMode = 'auto' | 'offline';

/** 应用全局设置 */
export interface AppSettings {
  amapWebKey: string;
  tiandituToken: string;
  networkMode: NetworkMode;
  autoCacheViewedTiles: boolean;
  storageLocationMode: StorageLocationMode;
  customStoragePath: string;
  exportIncludeRoutes: boolean;
  /** v2 新手引导完成标记 */
  onboardingCompleted: boolean;
  /** 永久保存 POI 在地图上完整高亮浮现的缩放级别阈值 */
  poiRevealZoom: number;
  /** 搜索历史（本地持久化） */
  searchHistory: string[];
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
  tel?: string;
  businessHours?: string;
  rating?: string;
  remotePhotos?: string[];
}

/** 高德输入联想候选项 */
export interface InputTipCandidate {
  id: string;
  name: string;
  district: string;
  address: string;
  location?: CoordinateWgs84;
  rawGcj02?: CoordinateGcj02;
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

/** 悬浮面板主标签页 */
export type ActiveTab = 'trip' | 'layers' | 'offline' | 'export' | 'settings';

/** 确认弹窗配置 */
export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

/** 单点“到这去”预览状态 */
export interface SingleRoutePreviewState {
  destPoiId: string;
  destName: string;
  destCoord: CoordinateWgs84;
  originCoord: CoordinateWgs84;
  mode: RouteMode;
  options: RouteOptionSummary[];
  selectedOptionId: string;
  loading: boolean;
  error?: string;
}

/** 纯应用内实时导航会话状态 */
export interface ActiveNavigationSession {
  route: CachedRoute;
  destPoiId?: string;
  destName: string;
  destCoord: CoordinateWgs84;
  followGps: boolean;
  simulating: boolean;
  startedAt: number;
}
