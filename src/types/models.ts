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
  /** 高德 POI 唯一 ID（用于搜索去重及查询关联门/AOI） */
  amapId?: string;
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
  /** 途经主要道路或换乘线路摘要（如「经 临江大道、阅江西路」） */
  viaSummary?: string;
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
  /** 本次下载中自动跳过的已下载瓦片数 */
  skippedCount?: number;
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
  /** 新手引导完成标记 */
  onboardingCompleted: boolean;
  /** 永久保存 POI 在地图上完整高亮浮现的缩放级别阈值 */
  poiRevealZoom: number;
  /** 搜索历史（本地持久化） */
  searchHistory: string[];
  /** 最近一次成功获取的真实位置（持久化，无需每次开启系统位置服务） */
  lastKnownLocation?: GpsPosition;
  /** 是否已向用户发起过位置权限授权请求 */
  locationPermissionPrompted?: boolean;
  /** 用户主动关闭了位置权限引导弹窗 */
  locationModalDismissed?: boolean;
  /** 用户选择忽略的更新版本号（如 '4.1.0'） */
  ignoredUpdateVersion?: string;
  /** 图层面板是否显示「注记叠加层」选项（默认关闭） */
  showOverlayLabelsInLayerPanel?: boolean;
  /** 地图本人位置小人头像图标主色 */
  userMarkerColor?: string;
}

/** 用户自定义导入的手绘地图 / 遥感影像 / COG GeoTIFF 叠加层 */
export type CustomOverlayKind = 'local_image' | 'remote_image' | 'cog_geotiff' | 'local_geotiff';

export interface CustomImageOverlay {
  id: string;
  name: string;
  kind: CustomOverlayKind;
  /** 网络 URL（远程图片 / COG GeoTIFF） */
  sourceUrl?: string;
  /** 本地存储在 overlayBlobs / Filesystem overlays 目录中的键 */
  blobKey?: string;
  /** 原始文件名（用于生成同名 .pgw/.jgw/.tfw/.prj） */
  fileName?: string;
  imgWidth?: number;
  imgHeight?: number;
  /** 配准后的空间变换参数（中心 WGS-84 + 投影宽高(米) + 顺时针旋转角度） */
  centerWgs84: CoordinateWgs84;
  widthMeters: number;
  heightMeters: number;
  rotationDeg: number;
  /** 标准 6 参数 World File 内容与导出文件名 */
  worldFileName?: string;
  worldFileText?: string;
  /** 若源 COG 自带地理参考边界 */
  geotiffBboxWgs84?: BBoxWgs84;
  /** 配准后的文件存储策略：copy_to_app=复制原图至软件目录；reference_only=仅在软件目录生成坐标文件 */
  storageMode?: 'copy_to_app' | 'reference_only';
  /** 原始文件扩展名（含点，如 .jpg / .png / .tif） */
  fileExt?: string;
  visible: boolean;
  opacity: number;
  createdAt: number;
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
  /** true 表示恢复自本地保存的上次位置，非当前实时定位 */
  isCached?: boolean;
}

/** POI 关联出入口 / 其他门 */
export interface PoiRelatedGate {
  id: string;
  name: string;
  shortLabel: string;
  lonWgs84: number;
  latWgs84: number;
  address?: string;
}

/** POI 主体 AOI 多边形边界（WGS-84） */
export interface PoiAoiGeometry {
  name: string;
  /** MultiPolygon 坐标：polygon -> ring -> [lon, lat] */
  polygonsWgs84: [number, number][][][];
  source: 'amap' | 'osm_nominatim' | 'osm_overpass';
}

/** POI 扩展空间信息（关联其他门 + 主体 AOI 边界），本地持久化缓存 */
export interface PoiEnrichmentData {
  cacheKey: string;
  subjectName: string;
  parentPoiId?: string;
  gates: PoiRelatedGate[];
  aoi?: PoiAoiGeometry;
  updatedAt: number;
}

/** 路线起终点端点定义 */
export type RouteEndpointKind =
  | 'gps'
  | 'last_known_gps'
  | 'previous_poi'
  | 'poi'
  | 'search'
  | 'map_center';

export interface RouteEndpoint {
  id: string;
  name: string;
  coord: CoordinateWgs84;
  kind: RouteEndpointKind;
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

/** 路线规划与路线详情预览状态 */
export interface SingleRoutePreviewState {
  /** custom = 自定义起终点/单点规划；trip_view = 查看当前行程已规划路线详情 */
  sourceKind: 'custom' | 'trip_view';
  /** 关闭「大图详情」后自动返回的面板标签页 */
  returnToTab?: ActiveTab;
  origin: RouteEndpoint;
  destination: RouteEndpoint;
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
  originName?: string;
  /** 融合大图详情：导航中保留多方案列表供随时切换 */
  options?: RouteOptionSummary[];
  selectedOptionId?: string;
  followGps: boolean;
  simulating: boolean;
  startedAt: number;
}
